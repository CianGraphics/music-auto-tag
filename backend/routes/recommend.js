/**
 * 推荐路由模块
 * 
 * 功能说明：
 * - 处理个性化推荐相关的HTTP请求
 */

const express = require('express');
const router = express.Router();
const recommendationService = require('../services/recommendation');
const { authMiddleware } = require('./auth');
const db = require('../db');

/**
 * 获取个性化推荐
 * GET /api/recommend
 */
router.get('/', authMiddleware, async (req, res) => {
    try {
        const userId = req.user.id;
        const limit = parseInt(req.query.limit, 10) || 20;
        
        const result = await recommendationService.generateRecommendations(userId, { limit });
        
        res.json(result);
    } catch (error) {
        console.error('获取推荐失败:', error);
        res.status(500).json({
            success: false,
            message: '获取推荐失败: ' + error.message
        });
    }
});

/**
 * 获取用户偏好画像
 * GET /api/recommend/profile
 */
router.get('/profile', authMiddleware, async (req, res) => {
    try {
        const userId = req.user.id;
        const stats = await recommendationService.getRecommendationStats(userId);
        res.json({ success: true, ...stats });
    } catch (error) {
        console.error('获取用户画像失败:', error);
        res.status(500).json({
            success: false,
            message: '获取用户画像失败: ' + error.message
        });
    }
});

/**
 * 刷新用户偏好画像
 * POST /api/recommend/refresh
 */
router.post('/refresh', authMiddleware, async (req, res) => {
    try {
        const userId = req.user.id;
        const result = await recommendationService.refreshUserProfile(userId);
        res.json({
            success: true,
            message: '用户画像已更新',
            profile: result.profile
        });
    } catch (error) {
        console.error('刷新用户画像失败:', error);
        res.status(500).json({
            success: false,
            message: '刷新用户画像失败: ' + error.message
        });
    }
});

/**
 * 获取未预测歌曲数量
 * GET /api/recommend/unpredicted-count
 */
router.get('/unpredicted-count', authMiddleware, async (req, res) => {
    try {
        const client = await db.getClient();
        try {
            const result = await client.query(`
                SELECT COUNT(*) as count
                FROM music_files mf
                LEFT JOIN genre_predictions gp ON mf.id = gp.music_file_id
                WHERE gp.id IS NULL
                AND mf.file_path IS NOT NULL
            `);
            res.json({
                success: true,
                count: parseInt(result.rows[0].count, 10)
            });
        } finally {
            client.release();
        }
    } catch (error) {
        console.error('获取未预测数量失败:', error);
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

/**
 * 预测单首歌曲（收藏时自动调用）
 * POST /api/recommend/predict-one
 * 
 * 当用户收藏一首没有预测标签的歌曲时，自动调用此接口
 */
router.post('/predict-one', authMiddleware, async (req, res) => {
    const client = await db.getClient();
    try {
        const { musicFileId } = req.body;
        
        if (!musicFileId) {
            return res.status(400).json({
                success: false,
                message: '缺少 musicFileId 参数'
            });
        }
        
        // 检查是否已有预测结果
        const existing = await client.query(
            'SELECT id FROM genre_predictions WHERE music_file_id = $1',
            [musicFileId]
        );
        
        if (existing.rows.length > 0) {
            return res.json({
                success: true,
                message: '该歌曲已有预测结果',
                alreadyPredicted: true
            });
        }
        
        // 获取歌曲文件路径
        const songResult = await client.query(
            'SELECT file_path, filename FROM music_files WHERE id = $1',
            [musicFileId]
        );
        
        if (songResult.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: '歌曲不存在'
            });
        }
        
        const { file_path, filename } = songResult.rows[0];
        
        // 调用 AI 预测
        const { spawn } = require('child_process');
        const path = require('path');
        
        const cacheDir = path.join(__dirname, '..', 'data', 'cache');
        const audioPath = file_path && file_path.startsWith('/data/cache/')
            ? path.join(cacheDir, file_path.replace('/data/cache/', ''))
            : path.join(cacheDir, filename);
        
        const scriptPath = path.join(__dirname, '..', '..', 'ai-engine', 'predict.py');
        
        const result = await new Promise((resolve, reject) => {
            const process = spawn('py', ['-3', scriptPath, audioPath, '--json']);
            
            let output = '';
            process.stdout.on('data', (data) => { output += data.toString(); });
            process.stderr.on('data', (data) => { console.error('AI预测:', data.toString()); });
            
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
            musicFileId,
            result.genre,
            result.confidence,
            result.style,
            result.level2?.confidence || result.confidence
        ]);
        
        res.json({
            success: true,
            message: '预测完成',
            prediction: {
                genre: result.genre,
                confidence: result.confidence,
                style: result.style
            }
        });
    } catch (error) {
        console.error('预测歌曲失败:', error);
        res.status(500).json({
            success: false,
            message: '预测失败: ' + error.message
        });
    } finally {
        client.release();
    }
});

/**
 * 获取推荐统计（用于显示未预测数量）
 * GET /api/recommend/stats
 */
router.get('/stats', authMiddleware, async (req, res) => {
    try {
        const userId = req.user.id;
        const client = await db.getClient();
        
        try {
            // 获取用户收藏数量
            const likesResult = await client.query(
                'SELECT COUNT(*) as count FROM user_likes WHERE user_id = $1',
                [userId]
            );
            
            // 获取用户收藏中已预测的数量
            const predictedResult = await client.query(`
                SELECT COUNT(*) as count 
                FROM user_likes ul
                JOIN genre_predictions gp ON ul.music_file_id = gp.music_file_id
                WHERE ul.user_id = $1
            `, [userId]);
            
            // 获取用户收藏中未预测的数量
            const unpredictedResult = await client.query(`
                SELECT COUNT(*) as count 
                FROM user_likes ul
                LEFT JOIN genre_predictions gp ON ul.music_file_id = gp.music_file_id
                WHERE ul.user_id = $1 AND gp.id IS NULL
            `, [userId]);
            
            // 获取未收藏歌曲中已预测的数量（候选池）
            const candidateResult = await client.query(`
                SELECT COUNT(*) as count
                FROM music_files mf
                JOIN genre_predictions gp ON mf.id = gp.music_file_id
                LEFT JOIN user_likes ul ON mf.id = ul.music_file_id AND ul.user_id = $1
                WHERE ul.id IS NULL
            `, [userId]);
            
            res.json({
                success: true,
                stats: {
                    likedCount: parseInt(likesResult.rows[0].count, 10),
                    likedPredictedCount: parseInt(predictedResult.rows[0].count, 10),
                    likedUnpredictedCount: parseInt(unpredictedResult.rows[0].count, 10),
                    candidateCount: parseInt(candidateResult.rows[0].count, 10)
                }
            });
        } finally {
            client.release();
        }
    } catch (error) {
        console.error('获取统计失败:', error);
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
});

module.exports = router;