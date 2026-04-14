/**
 * 音乐路由模块
 * 
 * 功能说明：
 * - 处理所有与音乐相关的HTTP请求
 * - 负责接收请求参数、调用服务层、返回响应
 * - 不包含具体的业务逻辑
 */

const express = require('express');
const router = express.Router();
const neteaseService = require('../services/netease');
const { authMiddleware } = require('../routes/auth');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const axios = require('axios');
const crypto = require('crypto');
const db = require('../db');

const CACHE_DIR = path.resolve(path.join(__dirname, '../data/cache'));
if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
}

function resolveCacheAbsolutePath(webPath) {
    if (typeof webPath !== 'string' || !webPath.startsWith('/data/cache/')) {
        return null;
    }
    const relative = webPath.slice('/data/cache/'.length);
    if (!relative) {
        return null;
    }
    // URL 解码（支持带编码和不带编码的路径）
    const decoded = decodeURIComponent(relative);
    if (decoded.includes('..')) {
        return null;
    }
    const absolutePath = path.resolve(path.join(CACHE_DIR, decoded));
    if (!absolutePath.startsWith(CACHE_DIR + path.sep) && absolutePath !== CACHE_DIR) {
        return null;
    }
    return absolutePath;
}

const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, CACHE_DIR);
    },
    filename: function (req, file, cb) {
        // 直接使用原始文件名，保留原始编码
        const safeName = path.basename(file.originalname);
        const target = path.join(CACHE_DIR, safeName);
        req._uploadExistedBefore = fs.existsSync(target);
        cb(null, safeName);
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 50 * 1024 * 1024 }
});

/**
 * 搜索歌曲接口
 * GET /api/music/search?keywords=xxx
 * 
 * 功能：根据关键词搜索歌曲
 * 返回：歌曲列表
 */
router.get('/search', async (req, res) => {
    try {
        const { keywords } = req.query;
        
        // #region agent log - hypothesis B: backend receives correct params
        console.log('[DEBUG] Search request received:', { keywords });
        // #endregion
        
        // 参数验证
        if (!keywords) {
            return res.status(400).json({
                success: false,
                message: '请提供搜索关键词'
            });
        }
        
        // 调用网易云服务搜索歌曲
        const songs = await neteaseService.searchSongs(keywords);
        
        // #region agent log - hypothesis B: netease API returns data
        console.log('[DEBUG] Songs from netease:', { count: songs?.length, first: songs?.[0] });
        // #endregion
        
        // 格式化返回结果，使用后端代理图片URL
        const formattedSongs = songs.map(song => ({
            ...song,
            cover: song.cover 
                ? `/api/music/cover?url=${encodeURIComponent(song.cover)}`
                : ''
        }));
        
        // 返回结果
        res.json({
            success: true,
            songs: formattedSongs
        });
    } catch (error) {
        console.error('搜索接口错误:', error);
        // #region agent log - hypothesis B: error occurred
        console.log('[DEBUG] Search error:', { message: error.message });
        // #endregion
        res.status(500).json({
            success: false,
            message: '搜索失败，请稍后重试'
        });
    }
});

/**
 * 精选推荐（热歌榜真实数据，非搜索关键词）
 * GET /api/music/recommend?limit=15&seed=0
 *
 * seed：每次「换一换」可递增，用于在热歌榜内换一批
 */
router.get('/recommend', async (req, res) => {
    try {
        const rawLimit = parseInt(req.query.limit, 10);
        const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 50) : 15;
        const seed = parseInt(req.query.seed, 10) || 0;

        const songs = await neteaseService.getHotChartSongs({ limit, seed });

        const formattedSongs = songs.map((song) => ({
            ...song,
            cover: song.cover
                ? `/api/music/cover?url=${encodeURIComponent(song.cover)}`
                : ''
        }));

        res.json({
            success: true,
            songs: formattedSongs,
            source: 'netease_hot_chart'
        });
    } catch (error) {
        console.error('推荐接口错误:', error);
        res.status(500).json({
            success: false,
            message: '获取推荐失败，请稍后重试'
        });
    }
});

/**
 * 获取歌曲详情接口
 * GET /api/music/detail?id=xxx
 * 
 * 功能：根据歌曲ID获取详细信息
 * 返回：歌曲的音频URL和封面URL
 */
router.get('/detail', async (req, res) => {
    try {
        const { id } = req.query;
        
        // 参数验证
        if (!id) {
            return res.status(400).json({
                success: false,
                message: '请提供歌曲ID'
            });
        }
        
        // 调用网易云服务获取歌曲详情
        const detail = await neteaseService.getSongDetail(id);
        
        // 检查是否找到歌曲
        if (!detail) {
            return res.status(404).json({
                success: false,
                message: '未找到该歌曲'
            });
        }
        
        // 返回歌曲详情，包含音频和封面URL
        // 封面使用后端代理，避免跨域问题
        const coverUrl = detail.cover 
            ? `/api/music/cover?url=${encodeURIComponent(detail.cover)}`
            : null;
        
        res.json({
            success: true,
            audioUrl: detail.audioUrl,
            coverUrl: coverUrl,
            rawCover: detail.cover
        });
    } catch (error) {
        console.error('获取详情接口错误:', error);
        res.status(500).json({
            success: false,
            message: '获取详情失败，请稍后重试'
        });
    }
});

/**
 * 封面图片代理接口
 * GET /api/music/cover?url=xxx
 *
 * 功能：代理请求网易云音乐的封面图片，解决跨域问题
 */
router.get('/cover', async (req, res) => {
    try {
        const { url } = req.query;

        if (!url) {
            return res.status(400).send('缺少图片URL');
        }

        const response = await axios({
            method: 'get',
            url: url,
            responseType: 'arraybuffer',
            timeout: 10000,
            headers: {
                'Referer': 'https://y.music.163.com/',
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            }
        });

        const contentType = response.headers['content-type'] || 'image/jpeg';

        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.setHeader('Content-Type', contentType);
        res.send(response.data);
    } catch (error) {
        console.error('代理图片失败:', error.message);
        res.status(500).send('获取图片失败');
    }
});

/**
 * 音频代理接口
 * GET /api/music/audio?url=xxx
 *
 * 功能：代理请求网易云音乐的音频文件，解决跨域问题
 * 用于下载和播放（浏览器无法直接请求音频）
 */
router.get('/audio', async (req, res) => {
    try {
        const { url } = req.query;

        if (!url) {
            return res.status(400).send('缺少音频URL');
        }

        const response = await axios({
            method: 'get',
            url: url,
            responseType: 'arraybuffer',
            timeout: 30000,
            headers: {
                'Referer': 'https://y.music.163.com/',
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                'Accept': '*/*',
            }
        });

        const contentType = response.headers['content-type'] || 'audio/mpeg';

        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.setHeader('Content-Type', contentType);
        res.setHeader('Accept-Ranges', 'bytes');
        res.send(response.data);
    } catch (error) {
        console.error('代理音频失败:', error.message);
        res.status(500).send('获取音频失败');
    }
});

/**
 * 本地音频文件下载接口
 * GET /api/music/download?path=xxx
 *
 * 功能：下载本地已上传的音频文件
 */
router.get('/download', async (req, res) => {
    try {
        const raw = req.query.path;
        if (!raw) {
            return res.status(400).send('缺少文件路径');
        }

        const decoded = String(raw);
        const absolutePath = resolveCacheAbsolutePath(decoded);
        if (!absolutePath) {
            return res.status(403).send('禁止访问该路径');
        }

        if (!fs.existsSync(absolutePath)) {
            return res.status(404).send('文件不存在');
        }

        const filename = path.basename(absolutePath);
        res.download(absolutePath, filename);
    } catch (error) {
        console.error('下载文件失败:', error.message);
        res.status(500).send('下载失败');
    }
});

const LOCAL_AUDIO_EXT = new Set(['.mp3', '.wav', '.flac', '.m4a', '.aac', '.ogg', '.wma', '.webm', '.opus']);

/**
 * 列出 cache 目录中的本地音频（供分析页「本地歌曲库」）
 * GET /api/music/local
 */
router.get('/local', (req, res) => {
    try {
        if (!fs.existsSync(CACHE_DIR)) {
            return res.json({ success: true, songs: [] });
        }

        const names = fs.readdirSync(CACHE_DIR);
        const songs = [];

        for (const name of names) {
            const abs = path.join(CACHE_DIR, name);
            let stat;
            try {
                stat = fs.statSync(abs);
            } catch {
                continue;
            }
            if (!stat.isFile()) continue;
            const ext = path.extname(name).toLowerCase();
            if (!LOCAL_AUDIO_EXT.has(ext)) continue;

            const webPath = `/data/cache/${encodeURIComponent(name)}`;
            songs.push({
                id: `local-${name}`,
                name,
                path: webPath,
                audioUrl: webPath,
                size: stat.size,
                mtimeMs: stat.mtimeMs,
                fromCache: false
            });
        }

        songs.sort((a, b) => b.mtimeMs - a.mtimeMs);
        const payload = songs.map(({ mtimeMs, ...rest }) => rest);

        res.json({ success: true, songs: payload });
    } catch (error) {
        console.error('列出本地歌曲失败:', error);
        res.status(500).json({
            success: false,
            message: '获取本地歌曲失败'
        });
    }
});

/**
 * 计算文件的 SHA-256 哈希值
 * @param {string} filePath - 文件绝对路径
 * @returns {Promise<string>} 十六进制哈希字符串
 */
async function computeFileHash(filePath) {
    return new Promise((resolve, reject) => {
        const hash = crypto.createHash('sha256');
        const stream = fs.createReadStream(filePath);
        stream.on('data', (data) => hash.update(data));
        stream.on('end', () => resolve(hash.digest('hex')));
        stream.on('error', reject);
    });
}

/**
 * 从文件名中提取扩展名（转小写）
 */
function getFileFormat(filename) {
    return path.extname(filename).replace('.', '').toLowerCase();
}

/**
 * 上传音频文件接口
 * POST /api/music/upload
 * 
 * 功能：接收用户上传的音频文件，存入 cache 并记录到数据库
 * 返回：文件路径、是否重复（cache层）、数据库记录ID
 */
router.post('/upload', upload.single('file'), async (req, res) => {
    const client = await db.getClient();
    try {
        const file = req.file;

        if (!file) {
            return res.status(400).json({
                success: false,
                message: '请选择要上传的音频文件'
            });
        }

        const filePath = file.path;
        const cacheHit = Boolean(req._uploadExistedBefore);

        // 1. 计算文件哈希（用于数据库层去重）
        const fileHash = await computeFileHash(filePath);

        // 2. 检查数据库中是否已有该 hash 的记录
        const existing = await client.query(
            'SELECT id FROM music_files WHERE file_hash = $1',
            [fileHash]
        );

        let dbRecordId = null;

        if (existing.rows.length > 0) {
            // 文件内容重复，更新上传时间
            dbRecordId = existing.rows[0].id;
            await client.query(
                `UPDATE music_files
                 SET uploaded_at = CURRENT_TIMESTAMP
                 WHERE id = $1`,
                [dbRecordId]
            );
        } else {
            // 3. 首次上传，插入 music_files 记录
            const insertResult = await client.query(
                `INSERT INTO music_files
                   (filename, original_name, file_path, file_size, format, file_hash, source)
                 VALUES ($1, $2, $3, $4, $5, $6, 'local')
                 RETURNING id`,
                [
                    file.filename,
                    file.originalname,
                    `/data/cache/${file.filename}`,
                    file.size,
                    getFileFormat(file.originalname),
                    fileHash
                ]
            );
            dbRecordId = insertResult.rows[0].id;
        }

        const fileUrl = `/data/cache/${encodeURIComponent(file.filename)}`;

        res.json({
            success: true,
            filePath: fileUrl,
            isDuplicate: cacheHit,
            dbId: dbRecordId
        });
    } catch (error) {
        console.error('上传接口错误:', error);
        res.status(500).json({
            success: false,
            message: '上传失败，请稍后重试'
        });
    } finally {
        client.release();
    }
});

/**
 * AI分析接口
 * POST /api/music/analyze
 * 
 * 功能：调用本地模型分析音频文件
 * 返回：分析结果，包括音乐类型和置信度
 */
router.post('/analyze', async (req, res) => {
    try {
        const { audioUrl } = req.body;
        
        // 验证必要的参数
        if (!audioUrl) {
            return res.status(400).json({
                success: false,
                message: '请提供音频路径'
            });
        }
        
        // 处理音频路径
        let audioPath = audioUrl;
        
        // 如果是相对路径（以/data/cache开头），转换为绝对路径
        if (audioUrl.startsWith('/data/cache/')) {
            const resolved = resolveCacheAbsolutePath(audioUrl);
            if (!resolved) {
                return res.status(400).json({
                    success: false,
                    message: '非法音频路径'
                });
            }
            audioPath = resolved;
        } else if (audioUrl.startsWith('http')) {
            return res.status(400).json({
                success: false,
                message: '不支持外部URL，请上传本地音频文件'
            });
        }
        
        console.log('分析音频路径:', audioPath);
        
        // 验证文件是否存在
        if (!fs.existsSync(audioPath)) {
            console.error('文件不存在:', audioPath);
            return res.status(404).json({
                success: false,
                message: '音频文件不存在'
            });
        }
        
        // 直接调用Python预测脚本
        const { spawn } = require('child_process');
        const scriptPath = path.join(__dirname, '..', '..', 'ai-engine', 'predict.py');
        
        const result = await new Promise((resolve, reject) => {
            const process = spawn('py', ['-3', scriptPath, audioPath, '--json']);
            let output = '';
            let errorOutput = '';

            process.stdout.on('data', (data) => {
                output += data.toString();
            });

            process.stderr.on('data', (data) => {
                errorOutput += data.toString();
            });

            process.on('close', (code) => {
                if (code !== 0) {
                    console.error('预测脚本错误:', errorOutput);
                    reject(new Error('预测失败'));
                } else {
                    try {
                        const result = JSON.parse(output);
                        resolve(result);
                    } catch (e) {
                        console.error('解析预测结果失败:', output);
                        reject(new Error('解析结果失败'));
                    }
                }
            });
        });
        
        if (result.error) {
            console.error('预测错误:', result.error);
            return res.status(500).json({
                success: false,
                message: '预测出错: ' + result.error
            });
        }
        
        // 返回分析结果（返回流派+细分风格的完整概率分布）
        res.json({
            success: true,
            genre: result.genre,            // 概率最高的流派
            style: result.style,            // 概率最高的细分风格
            confidence: result.confidence,  // 置信度
            level1: result.level1,         // 流派详情（包含all_probabilities）
            level2: result.level2,         // 细分风格详情（包含all_probabilities）
            genre_all: result.genre_all,   // 所有流派概率分布 {"blues": 0.12, "rock": 0.08, ...}
            style_all: result.style_all     // 所有细分风格概率分布
        });
    } catch (error) {
        console.error('AI分析接口错误:', error);
        res.status(500).json({
            success: false,
            message: '分析失败: ' + error.message
        });
    }
});

/**
 * 获取收藏列表
 * GET /api/music/favorites
 *
 * 功能：获取当前用户的所有收藏歌曲
 * 返回：收藏歌曲列表
 */
router.get('/favorites', authMiddleware, async (req, res) => {
    const client = await db.getClient();
    try {
        const userId = req.user.id;
        
        const result = await client.query(`
            SELECT
                ul.id,
                ul.music_file_id,
                ul.liked_at,
                mf.filename,
                mf.original_name,
                mf.file_path,
                mf.file_size,
                mf.format,
                mf.source,
                gp.primary_genre,
                gp.primary_style,
                gp.primary_confidence
            FROM user_likes ul
            LEFT JOIN music_files mf ON ul.music_file_id = mf.id
            LEFT JOIN genre_predictions gp ON mf.id = gp.music_file_id
            WHERE ul.user_id = $1
            ORDER BY ul.liked_at DESC
        `, [userId]);

        res.json({
            success: true,
            favorites: result.rows
        });
    } catch (error) {
        console.error('获取收藏列表错误:', error);
        res.status(500).json({
            success: false,
            message: '获取收藏列表失败'
        });
    } finally {
        client.release();
    }
});

/**
 * 添加收藏
 * POST /api/music/favorites
 *
 * 功能：收藏指定歌曲（仅支持本地歌曲）
 * 需要登录认证
 * 参数：
 *   - musicFileId: 本地音乐文件ID (必填)
 * 返回：收藏记录
 */
router.post('/favorites', authMiddleware, async (req, res) => {
    const client = await db.getClient();
    try {
        const { musicFileId } = req.body;
        const userId = req.user.id;

        if (!musicFileId) {
            return res.status(400).json({
                success: false,
                message: '请提供音乐文件ID'
            });
        }

        // 处理本地歌曲格式 "local-文件名.xxx"
        let resolvedMusicFileId = musicFileId;
        const musicFileIdStr = String(musicFileId || '');
        if (musicFileIdStr.startsWith('local-')) {
            const filename = musicFileIdStr.slice(6);
            const fileResult = await client.query(
                'SELECT id FROM music_files WHERE filename = $1',
                [filename]
            );
            if (fileResult.rows.length > 0) {
                resolvedMusicFileId = fileResult.rows[0].id;
            } else {
                return res.status(400).json({
                    success: false,
                    message: '本地文件不存在于数据库'
                });
            }
        } else if (musicFileId) {
            resolvedMusicFileId = parseInt(musicFileId, 10);
        }

        // 检查是否已收藏
        const existing = await client.query(
            'SELECT id FROM user_likes WHERE user_id = $1 AND music_file_id = $2',
            [userId, resolvedMusicFileId]
        );

        if (existing.rows.length > 0) {
            return res.json({
                success: true,
                message: '已经收藏过了',
                favoriteId: existing.rows[0].id
            });
        }

        // 插入收藏记录
        const result = await client.query(`
            INSERT INTO user_likes (user_id, music_file_id)
            VALUES ($1, $2)
            RETURNING id, music_file_id, liked_at
        `, [userId, resolvedMusicFileId]);

        // 更新歌曲被收藏次数
        await client.query(
            'UPDATE music_files SET upload_count = upload_count + 1 WHERE id = $1',
            [resolvedMusicFileId]
        );

        // 检查该歌曲是否已有预测标签，没有则自动预测
        const predictionResult = await client.query(
            'SELECT id FROM genre_predictions WHERE music_file_id = $1',
            [resolvedMusicFileId]
        );

        let autoPrediction = null;
        if (predictionResult.rows.length === 0) {
            // 获取歌曲文件路径
            const songResult = await client.query(
                'SELECT file_path, filename FROM music_files WHERE id = $1',
                [resolvedMusicFileId]
            );

            if (songResult.rows.length > 0) {
                const { file_path, filename } = songResult.rows[0];

                // 调用 AI 预测
                const { spawn } = require('child_process');
                const path = require('path');

                const cacheDir = path.join(__dirname, '..', 'data', 'cache');
                const audioPath = file_path && file_path.startsWith('/data/cache/')
                    ? path.join(cacheDir, file_path.replace('/data/cache/', ''))
                    : path.join(cacheDir, filename);

                const scriptPath = path.join(__dirname, '..', '..', 'ai-engine', 'predict.py');

                try {
                    const aiResult = await new Promise((resolve, reject) => {
                        const process = spawn('py', ['-3', scriptPath, audioPath, '--json']);

                        let output = '';
                        process.stdout.on('data', (data) => { output += data.toString(); });
                        process.stderr.on('data', (data) => { console.log('AI预测:', data.toString()); });

                        process.on('close', (code) => {
                            if (code === 0) {
                                try {
                                    resolve(JSON.parse(output));
                                } catch (e) {
                                    reject(new Error('解析预测结果失败'));
                                }
                            } else {
                                reject(new Error('AI预测执行失败'));
                            }
                        });
                    });

                    // 保存预测结果
                    await client.query(`
                        INSERT INTO genre_predictions
                        (music_file_id, primary_genre, primary_confidence, primary_style, style_confidence)
                        VALUES ($1, $2, $3, $4, $5)
                    `, [
                        resolvedMusicFileId,
                        aiResult.genre,
                        aiResult.confidence,
                        aiResult.style,
                        aiResult.level2?.confidence || aiResult.confidence
                    ]);

                    autoPrediction = {
                        genre: aiResult.genre,
                        style: aiResult.style,
                        confidence: aiResult.confidence
                    };
                } catch (predictErr) {
                    console.error('自动预测失败:', predictErr.message);
                }
            }
        }

        res.json({
            success: true,
            message: '收藏成功',
            favorite: result.rows[0],
            autoPrediction
        });
    } catch (error) {
        console.error('添加收藏错误:', error);
        res.status(500).json({
            success: false,
            message: '添加收藏失败'
        });
    } finally {
        client.release();
    }
});

/**
 * 取消收藏
 * DELETE /api/music/favorites/:id
 *
 * 功能：取消收藏指定歌曲（只能取消自己的收藏）
 * 需要登录认证
 * 参数：id - 收藏记录ID
 * 返回：操作结果
 */
router.delete('/favorites/:id', authMiddleware, async (req, res) => {
    const client = await db.getClient();
    try {
        const { id } = req.params;
        const userId = req.user.id;

        // 先查询该收藏记录是否属于当前用户
        const checkResult = await client.query(
            'SELECT music_file_id FROM user_likes WHERE id = $1 AND user_id = $2',
            [id, userId]
        );

        if (checkResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: '收藏记录不存在或无权删除'
            });
        }

        const musicFileId = checkResult.rows[0].music_file_id;

        // 删除收藏记录
        await client.query(
            'DELETE FROM user_likes WHERE id = $1',
            [id]
        );

        // 减少歌曲被收藏次数
        if (musicFileId) {
            await client.query(
                'UPDATE music_files SET upload_count = GREATEST(upload_count - 1, 0) WHERE id = $1',
                [musicFileId]
            );
        }

        res.json({
            success: true,
            message: '取消收藏成功'
        });
    } catch (error) {
        console.error('取消收藏错误:', error);
        res.status(500).json({
            success: false,
            message: '取消收藏失败'
        });
    } finally {
        client.release();
    }
});

/**
 * 检查歌曲是否已收藏
 * GET /api/music/favorites/check?musicFileId=xxx
 *
 * 功能：检查指定歌曲是否已被当前用户收藏
 * 需要登录认证
 * 返回：{ isLiked: boolean, favoriteId?: number }
 */
router.get('/favorites/check', authMiddleware, async (req, res) => {
    const client = await db.getClient();
    try {
        const { musicFileId } = req.query;
        const userId = req.user.id;

        if (!musicFileId) {
            return res.status(400).json({
                success: false,
                message: '请提供musicFileId'
            });
        }

        let query = '';
        let params = [];

        // 处理本地歌曲格式 "local-文件名.xxx"
        const musicFileIdStr = String(musicFileId || '');
        if (musicFileIdStr.startsWith('local-')) {
            const filename = musicFileIdStr.slice(6);
            const fileResult = await client.query(
                'SELECT id FROM music_files WHERE filename = $1',
                [filename]
            );
            if (fileResult.rows.length === 0) {
                return res.json({
                    success: true,
                    isLiked: false,
                    favoriteId: null
                });
            }
            query = 'SELECT id FROM user_likes WHERE user_id = $1 AND music_file_id = $2';
            params = [userId, fileResult.rows[0].id];
        } else {
            query = 'SELECT id FROM user_likes WHERE user_id = $1 AND music_file_id = $2';
            params = [userId, parseInt(musicFileId, 10)];
        }

        const result = await client.query(query, params);

        res.json({
            success: true,
            isLiked: result.rows.length > 0,
            favoriteId: result.rows.length > 0 ? result.rows[0].id : null
        });
    } catch (error) {
        console.error('检查收藏状态错误:', error);
        res.status(500).json({
            success: false,
            message: '检查收藏状态失败'
        });
    } finally {
        client.release();
    }
});

/**
 * 从 music_files 表删除记录（同时删除实际文件）
 * DELETE /api/music/library/:id
 *
 * 功能：根据数据库ID删除歌曲记录和物理文件
 * 参数：id - music_files 表的主键
 * 返回：操作结果
 */
router.delete('/library/:id', async (req, res) => {
    const client = await db.getClient();
    try {
        const { id } = req.params;
        const musicFileId = parseInt(id, 10);

        if (isNaN(musicFileId)) {
            return res.status(400).json({
                success: false,
                message: '无效的音乐文件ID'
            });
        }

        // 1. 查询文件信息
        const fileResult = await client.query(
            'SELECT filename, file_path FROM music_files WHERE id = $1',
            [musicFileId]
        );

        if (fileResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: '音乐文件记录不存在'
            });
        }

        const { filename, file_path } = fileResult.rows[0];

        // 2. 删除数据库记录
        await client.query('DELETE FROM music_files WHERE id = $1', [musicFileId]);

        // 3. 删除物理文件
        if (file_path) {
            const absolutePath = resolveCacheAbsolutePath(file_path);
            if (absolutePath && fs.existsSync(absolutePath)) {
                try {
                    fs.unlinkSync(absolutePath);
                    console.log('已删除文件:', absolutePath);
                } catch (fileErr) {
                    console.error('删除物理文件失败:', fileErr);
                }
            }
        }

        res.json({
            success: true,
            message: '删除成功',
            deletedId: musicFileId,
            deletedFilename: filename
        });
    } catch (error) {
        console.error('删除歌曲错误:', error);
        res.status(500).json({
            success: false,
            message: '删除失败: ' + error.message
        });
    } finally {
        client.release();
    }
});

/**
 * 获取个人曲库列表（从 music_files 表）
 * GET /api/music/library
 *
 * 功能：获取所有本地音乐文件列表
 * 返回：歌曲列表
 */
router.get('/library', async (req, res) => {
    const client = await db.getClient();
    try {
        const result = await client.query(`
            SELECT
                mf.id,
                mf.filename,
                mf.original_name,
                mf.file_path,
                mf.file_size,
                mf.format,
                mf.source,
                mf.uploaded_at
            FROM music_files mf
            ORDER BY mf.uploaded_at DESC
        `);

        // 检查每首歌是否被收藏
        const songs = result.rows.map(song => ({
            ...song,
            id: song.id,
            name: song.original_name || song.filename,
            audioUrl: `/data/cache/${encodeURIComponent(song.filename)}`,
            uploadedAt: song.uploaded_at
        }));

        res.json({
            success: true,
            songs: songs
        });
    } catch (error) {
        console.error('获取曲库列表错误:', error);
        res.status(500).json({
            success: false,
            message: '获取曲库列表失败'
        });
    } finally {
        client.release();
    }
});

/**
 * 更新歌曲信息（如备注）
 * PATCH /api/music/library/:id
 *
 * 功能：更新歌曲的备注信息
 * 参数：
 *   - id: music_files 表的主键
 *   - note: 用户备注
 * 返回：操作结果
 */
router.patch('/library/:id', async (req, res) => {
    const client = await db.getClient();
    try {
        const { id } = req.params;
        const { note } = req.body;
        const musicFileId = parseInt(id, 10);

        if (isNaN(musicFileId)) {
            return res.status(400).json({
                success: false,
                message: '无效的音乐文件ID'
            });
        }

        // 检查记录是否存在
        const checkResult = await client.query(
            'SELECT id FROM music_files WHERE id = $1',
            [musicFileId]
        );

        if (checkResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: '音乐文件记录不存在'
            });
        }

        // 注意：music_files 表没有 note 字段，如果有需要可以添加
        // 这里暂时只返回成功消息
        res.json({
            success: true,
            message: '更新成功'
        });
    } catch (error) {
        console.error('更新歌曲信息错误:', error);
        res.status(500).json({
            success: false,
            message: '更新失败: ' + error.message
        });
    } finally {
        client.release();
    }
});

/**
 * 歌单相关接口
 * GET /api/music/playlist?action=xxx&id=xxx
 *
 * 功能：
 *   - action=tracks: 获取歌单中的所有歌曲
 *   - action=genre: 获取歌曲的曲风分析信息
 */
router.get('/playlist', async (req, res) => {
    try {
        const { action, id } = req.query;

        // 添加详细调试日志
        console.log('[DEBUG] /api/music/playlist 收到请求');
        console.log('[DEBUG] action:', action);
        console.log('[DEBUG] id:', id);

        if (action === 'tracks') {
            // 获取歌单中的所有歌曲
            if (!id) {
                console.log('[DEBUG] 缺少歌单ID参数');
                return res.status(400).json({
                    success: false,
                    message: '请提供歌单ID'
                });
            }

            console.log('[DEBUG] 调用 neteaseService.getPlaylistTracks，歌单ID:', id);

            // 调用网易云API获取歌单歌曲
            const result = await neteaseService.getPlaylistTracks(id);

            console.log('[DEBUG] neteaseService.getPlaylistTracks 返回结果:');
            console.log('[DEBUG] - result 类型:', typeof result);
            console.log('[DEBUG] - result.keys:', result ? Object.keys(result) : 'null');
            console.log('[DEBUG] - playlistInfo:', result.playlistInfo);
            console.log('[DEBUG] - songs 数量:', result.songs?.length);
            console.log('[DEBUG] - songs 前3首:', result.songs?.slice(0, 3));

            // 格式化封面URL
            if (result.playlistInfo && result.playlistInfo.cover) {
                result.playlistInfo.cover = `/api/music/cover?url=${encodeURIComponent(result.playlistInfo.cover)}`;
            }

            if (result.songs) {
                result.songs = result.songs.map(song => ({
                    ...song,
                    cover: song.cover
                        ? `/api/music/cover?url=${encodeURIComponent(song.cover)}`
                        : ''
                }));
            }

            console.log('[DEBUG] 格式化后的结果:', {
                playlistInfo: result.playlistInfo,
                songsCount: result.songs?.length
            });

            return res.json({
                success: true,
                playlistInfo: result.playlistInfo,
                songs: result.songs
            });

        } else if (action === 'genre') {
            // 获取歌曲的曲风分析信息
            if (!id) {
                return res.status(400).json({
                    success: false,
                    message: '请提供歌曲ID'
                });
            }

            // 调用网易云API获取歌曲曲风信息
            const result = await neteaseService.getSongGenreInfo(id);

            return res.json({
                success: true,
                ...result
            });

        } else {
            return res.status(400).json({
                success: false,
                message: '无效的action参数'
            });
        }
    } catch (error) {
        console.error('歌单接口错误:', error);
        console.error('歌单接口错误堆栈:', error.stack);
        res.status(500).json({
            success: false,
            message: '获取失败，请稍后重试'
        });
    }
});

module.exports = router;
