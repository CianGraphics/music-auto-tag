/**
 * 个性推荐服务模块
 * 
 * 实现基于用户音乐偏好的个性化推荐
 * 使用余弦相似度和遗忘曲线算法
 * 集成 Redis 缓存提升性能
 */

const db = require('../db');
const cache = require('../cache');

// 算法参数配置
const CONFIG = {
    GENRE_WEIGHT: 0.6,        // 流派权重
    STYLE_WEIGHT: 0.4,        // 风格权重
    DIVERSITY_PENALTY: 0.9,   // 多样性惩罚系数
    MAX_SAME_GENRE: 3,        // 同一流派最多推荐数量
    FORGET_DAYS: 30,          // 遗忘曲线触发天数
    FORGET_BONUS: 0.15,       // 遗忘曲线加成
    MIN_LIKES_FOR_RECOMMEND: 1, // 最少收藏数才开始推荐
    TOP_N: 20,                // 默认推荐数量
};

/**
 * 推荐服务类
 */
class RecommendationService {
    /**
     * 计算两个向量的余弦相似度
     */
    cosineSimilarity(vecA, vecB) {
        const keysA = Object.keys(vecA);
        const keysB = Object.keys(vecB);
        const commonKeys = keysA.filter(k => keysB.includes(k));
        
        if (commonKeys.length === 0) return 0;
        
        let dotProduct = 0;
        let magnitudeA = 0;
        let magnitudeB = 0;
        
        for (const key of commonKeys) {
            dotProduct += vecA[key] * vecB[key];
        }
        
        for (const key of keysA) {
            magnitudeA += vecA[key] * vecA[key];
        }
        
        for (const key of keysB) {
            magnitudeB += vecB[key] * vecB[key];
        }
        
        magnitudeA = Math.sqrt(magnitudeA);
        magnitudeB = Math.sqrt(magnitudeB);
        
        if (magnitudeA === 0 || magnitudeB === 0) return 0;
        
        return dotProduct / (magnitudeA * magnitudeB);
    }
    
    /**
     * 向量归一化
     */
    normalizeVector(vec) {
        const values = Object.values(vec);
        const sum = values.reduce((a, b) => a + b, 0);
        if (sum === 0) return vec;
        
        const normalized = {};
        for (const [key, value] of Object.entries(vec)) {
            normalized[key] = value / sum;
        }
        return normalized;
    }
    
    /**
     * 构建用户偏好画像
     * 缓存时长：1小时
     */
    async buildUserProfile(userId) {
        // 尝试从缓存获取
        const cachedProfile = await cache.getUserSession(`profile:${userId}`);
        if (cachedProfile) {
            return cachedProfile;
        }

        const client = await db.getClient();
        try {
            // 查询用户收藏的歌曲及其标签
            const result = await client.query(`
                SELECT 
                    gp.primary_genre,
                    gp.primary_confidence,
                    gp.primary_style,
                    gp.style_confidence,
                    ul.liked_at
                FROM user_likes ul
                JOIN genre_predictions gp ON ul.music_file_id = gp.music_file_id
                WHERE ul.user_id = $1
                ORDER BY ul.liked_at DESC
            `, [userId]);
            
            if (result.rows.length === 0) {
                return {
                    genreWeights: {},
                    styleWeights: {},
                    likeCount: 0,
                    genreDistribution: {},
                    styleDistribution: {}
                };
            }
            
            // 统计流派和风格的加权分布
            const genreScores = {};
            const styleScores = {};
            const genreCount = {};
            const styleCount = {};
            
            let totalGenreConfidence = 0;
            let totalStyleConfidence = 0;
            
            for (const row of result.rows) {
                const genre = row.primary_genre;
                const style = row.primary_style;
                const genreConf = parseFloat(row.primary_confidence) || 0;
                const styleConf = parseFloat(row.style_confidence) || 0;
                
                // 加权累加
                genreScores[genre] = (genreScores[genre] || 0) + genreConf;
                styleScores[style] = (styleScores[style] || 0) + styleConf;
                
                // 计数
                genreCount[genre] = (genreCount[genre] || 0) + 1;
                styleCount[style] = (styleCount[style] || 0) + 1;
                
                totalGenreConfidence += genreConf;
                totalStyleConfidence += styleConf;
            }
            
            // 归一化为概率分布
            const genreWeights = {};
            const styleWeights = {};
            
            for (const [genre, score] of Object.entries(genreScores)) {
                genreWeights[genre] = totalGenreConfidence > 0 
                    ? score / totalGenreConfidence 
                    : 0;
            }
            
            for (const [style, score] of Object.entries(styleScores)) {
                styleWeights[style] = totalStyleConfidence > 0 
                    ? score / totalStyleConfidence 
                    : 0;
            }
            
            const profile = {
                genreWeights,
                styleWeights,
                likeCount: result.rows.length,
                genreDistribution: genreCount,
                styleDistribution: styleCount
            };

            // 缓存用户画像（1小时）
            await cache.setUserSession(`profile:${userId}`, profile);
            
            return profile;
        } finally {
            client.release();
        }
    }
    
    /**
     * 获取用户未收藏的歌曲列表
     */
    async getUnlikedSongs(userId) {
        const client = await db.getClient();
        try {
            const result = await client.query(`
                SELECT 
                    mf.id,
                    mf.filename,
                    mf.original_name,
                    mf.file_path,
                    mf.format,
                    gp.primary_genre,
                    gp.primary_confidence,
                    gp.primary_style,
                    gp.style_confidence,
                    ul.liked_at
                FROM music_files mf
                LEFT JOIN genre_predictions gp ON mf.id = gp.music_file_id
                LEFT JOIN user_likes ul ON mf.id = ul.music_file_id AND ul.user_id = $1
                WHERE ul.id IS NULL
                AND gp.primary_genre IS NOT NULL
                ORDER BY mf.uploaded_at DESC
            `, [userId]);
            
            return result.rows.map(row => ({
                id: row.id,
                filename: row.filename,
                originalName: row.original_name,
                filePath: row.file_path,
                format: row.format,
                genre: row.primary_genre,
                genreConfidence: parseFloat(row.primary_confidence) || 0,
                style: row.primary_style,
                styleConfidence: parseFloat(row.style_confidence) || 0,
                likedAt: row.liked_at
            }));
        } finally {
            client.release();
        }
    }
    
    /**
     * 计算遗忘曲线调整因子
     * 超过一定天数未听某类歌曲，适当提升推荐权重
     */
    calculateForgetBonus(songGenre, lastPlayedGenres) {
        const lastPlayed = lastPlayedGenres[songGenre];
        if (!lastPlayed) return 1 + CONFIG.FORGET_BONUS; // 从未听过该流派
        
        const daysSince = (Date.now() - new Date(lastPlayed).getTime()) / (1000 * 60 * 60 * 24);
        
        if (daysSince > CONFIG.FORGET_DAYS) {
            // 遗忘曲线：天数越多，加成越高（上限1.3）
            const bonus = 1 + Math.min(CONFIG.FORGET_BONUS * Math.floor(daysSince / CONFIG.FORGET_DAYS), 0.3);
            return bonus;
        }
        
        return 1.0;
    }
    
    /**
     * 计算多样性惩罚
     */
    calculateDiversityPenalty(songGenre, recommendedGenres) {
        const sameGenreCount = recommendedGenres.filter(g => g === songGenre).length;
        
        if (sameGenreCount >= CONFIG.MAX_SAME_GENRE) {
            return 0; // 该流派已达上限，不推荐
        }
        
        return Math.pow(CONFIG.DIVERSITY_PENALTY, sameGenreCount);
    }
    
    /**
     * 计算候选歌曲的推荐分数
     */
    calculateRecommendationScore(candidate, userProfile, recommendedGenres, lastPlayedGenres) {
        // 1. 余弦相似度匹配
        const genreSimilarity = this.cosineSimilarity(
            { [candidate.genre]: candidate.genreConfidence },
            userProfile.genreWeights
        );
        
        const styleSimilarity = this.cosineSimilarity(
            { [candidate.style]: candidate.styleConfidence },
            userProfile.styleWeights
        );
        
        // 加权匹配分
        const matchScore = genreSimilarity * CONFIG.GENRE_WEIGHT + 
                          styleSimilarity * CONFIG.STYLE_WEIGHT;
        
        // 2. 遗忘曲线调整
        const forgetBonus = this.calculateForgetBonus(candidate.genre, lastPlayedGenres);
        
        // 3. 多样性惩罚
        const diversityPenalty = this.calculateDiversityPenalty(candidate.genre, recommendedGenres);
        
        // 最终分数
        const finalScore = matchScore * forgetBonus * diversityPenalty;
        
        return {
            score: finalScore,
            matchScore,
            forgetBonus,
            diversityPenalty,
            matchReason: this.generateMatchReason(candidate, userProfile)
        };
    }
    
    /**
     * 生成推荐理由
     */
    generateMatchReason(candidate, userProfile) {
        const reasons = [];
        
        // 流派匹配
        const topGenre = Object.entries(userProfile.genreWeights)
            .sort((a, b) => b[1] - a[1])[0];
        if (topGenre && candidate.genre === topGenre[0]) {
            reasons.push(`你喜欢${candidate.genre}音乐`);
        }
        
        // 风格匹配
        if (userProfile.styleWeights[candidate.style]) {
            reasons.push(`类似${candidate.style}风格`);
        }
        
        return reasons.length > 0 ? reasons.join('，') : '发现新音乐';
    }
    
    /**
     * 获取用户各流派最后播放时间
     */
    buildLastPlayedMap(userId) {
        return {}; // 简化实现，实际可以从播放历史中获取
    }
    
    /**
     * 生成推荐结果
     */
    async generateRecommendations(userId, options = {}) {
        const limit = options.limit || CONFIG.TOP_N;
        
        // 1. 构建用户偏好画像
        const userProfile = await this.buildUserProfile(userId);
        
        // 检查是否满足推荐条件
        if (userProfile.likeCount < CONFIG.MIN_LIKES_FOR_RECOMMEND) {
            return {
                success: true,
                songs: [],
                userProfile,
                message: `收藏 ${CONFIG.MIN_LIKES_FOR_RECOMMEND} 首音乐后开启推荐`,
                totalCandidates: 0
            };
        }
        
        // 2. 获取候选歌曲
        const candidates = await this.getUnlikedSongs(userId);
        
        if (candidates.length === 0) {
            return {
                success: true,
                songs: [],
                userProfile,
                message: '没有可推荐的歌曲，请先上传更多音乐',
                totalCandidates: 0
            };
        }
        
        // 3. 获取遗忘曲线数据
        const lastPlayedGenres = this.buildLastPlayedMap(userId);
        
        // 4. 计算每首候选歌曲的推荐分数
        const recommendedGenres = [];
        const scoredCandidates = [];
        
        for (const candidate of candidates) {
            const { score, matchScore, forgetBonus, diversityPenalty, matchReason } = 
                this.calculateRecommendationScore(
                    candidate, 
                    userProfile, 
                    recommendedGenres, 
                    lastPlayedGenres
                );
            
            if (score > 0) { // 只推荐分数大于0的歌曲
                scoredCandidates.push({
                    ...candidate,
                    score,
                    matchScore,
                    forgetBonus,
                    diversityPenalty,
                    matchReason
                });
                recommendedGenres.push(candidate.genre);
            }
        }
        
        // 5. 按分数排序并返回Top N
        scoredCandidates.sort((a, b) => b.score - a.score);
        const topRecommendations = scoredCandidates.slice(0, limit);
        
        // 格式化返回结果
        const formattedSongs = topRecommendations.map((song, index) => ({
            rank: index + 1,
            id: song.id,
            filename: song.filename,
            originalName: song.originalName,
            filePath: song.filePath,
            audioUrl: `/data/cache/${encodeURIComponent(song.filename)}`,
            format: song.format,
            genre: song.genre,
            style: song.style,
            genreConfidence: song.genreConfidence,
            styleConfidence: song.styleConfidence,
            score: Math.round(song.score * 100) / 100,
            matchReason: song.matchReason
        }));
        
        return {
            success: true,
            songs: formattedSongs,
            userProfile: {
                genreWeights: userProfile.genreWeights,
                styleWeights: userProfile.styleWeights,
                likeCount: userProfile.likeCount,
                genreDistribution: userProfile.genreDistribution
            },
            totalCandidates: candidates.length,
            message: `为你推荐 ${formattedSongs.length} 首歌曲`
        };
    }
    
    /**
     * 获取推荐统计信息
     */
    async getRecommendationStats(userId) {
        const userProfile = await this.buildUserProfile(userId);
        const candidates = await this.getUnlikedSongs(userId);
        
        // 统计候选歌曲的流派分布
        const candidateGenreDist = {};
        for (const song of candidates) {
            candidateGenreDist[song.genre] = (candidateGenreDist[song.genre] || 0) + 1;
        }
        
        return {
            userLikes: userProfile.likeCount,
            userTopGenres: Object.entries(userProfile.genreWeights)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5)
                .map(([genre, weight]) => ({ genre, weight: Math.round(weight * 100) })),
            userTopStyles: Object.entries(userProfile.styleWeights)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5)
                .map(([style, weight]) => ({ style, weight: Math.round(weight * 100) })),
            candidateCount: candidates.length,
            candidateGenreDist
        };
    }
    
    /**
     * 刷新用户偏好画像（更新数据库缓存）
     */
    async refreshUserProfile(userId) {
        const profile = await this.buildUserProfile(userId);
        
        const client = await db.getClient();
        try {
            await client.query(`
                INSERT INTO user_profiles (user_id, genre_weights, style_weights, like_count, last_updated)
                VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
                ON CONFLICT (user_id) DO UPDATE
                SET genre_weights = $2,
                    style_weights = $3,
                    like_count = $4,
                    last_updated = CURRENT_TIMESTAMP
            `, [
                userId, 
                JSON.stringify(profile.genreWeights), 
                JSON.stringify(profile.styleWeights),
                profile.likeCount
            ]);
            
            return { success: true, profile };
        } finally {
            client.release();
        }
    }
}

// 导出单例
const recommendationService = new RecommendationService();

module.exports = recommendationService;
