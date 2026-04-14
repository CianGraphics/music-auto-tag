/**
 * 播放历史路由模块
 * 
 * 功能说明：
 * - 记录用户播放行为
 * - 查询播放历史
 * - 获取播放统计
 */

const express = require('express');
const router = express.Router();
const { authMiddleware } = require('./auth');
const db = require('../db');

/**
 * 记录播放
 * POST /api/play/record
 * 
 * 参数：
 *   - musicFileId: 音乐文件ID (必填)
 *   - genre: 流派 (必填)
 *   - playDuration: 播放时长(秒)
 * 
 * 返回：播放记录ID
 */
router.post('/record', authMiddleware, async (req, res) => {
    const client = await db.getClient();
    try {
        const { musicFileId, genre, playDuration } = req.body;
        const userId = req.user.id;

        // 参数验证
        if (!musicFileId || !genre) {
            return res.status(400).json({
                success: false,
                message: '缺少必要参数 musicFileId 和 genre'
            });
        }

        // 解析 musicFileId (支持 "local-文件名" 格式)
        let resolvedMusicFileId = null;
        const musicFileIdStr = String(musicFileId || '');
        
        if (musicFileIdStr.startsWith('local-')) {
            const filename = musicFileIdStr.slice(6);
            const fileResult = await client.query(
                'SELECT id FROM music_files WHERE filename = $1',
                [filename]
            );
            if (fileResult.rows.length > 0) {
                resolvedMusicFileId = fileResult.rows[0].id;
            }
        } else if (musicFileId) {
            resolvedMusicFileId = parseInt(musicFileId, 10);
        }

        // 插入播放记录
        const result = await client.query(`
            INSERT INTO play_history (user_id, music_file_id, genre, play_duration, played_at)
            VALUES ($1, $2, $3, $4, CURRENT_TIMESTAMP)
            RETURNING id, played_at
        `, [userId, resolvedMusicFileId, genre, playDuration || 0]);

        res.json({
            success: true,
            message: '播放记录已保存',
            record: {
                id: result.rows[0].id,
                playedAt: result.rows[0].played_at
            }
        });
    } catch (error) {
        console.error('记录播放失败:', error);
        res.status(500).json({
            success: false,
            message: '记录播放失败: ' + error.message
        });
    } finally {
        client.release();
    }
});

/**
 * 获取播放历史
 * GET /api/play/history
 * 
 * 参数：
 *   - limit: 返回数量 (默认20, 最大100)
 *   - offset: 偏移量 (默认0)
 * 
 * 返回：播放历史列表
 */
router.get('/history', authMiddleware, async (req, res) => {
    const client = await db.getClient();
    try {
        const userId = req.user.id;
        const limit = Math.min(parseInt(req.query.limit, 10) || 20, 100);
        const offset = parseInt(req.query.offset, 10) || 0;

        const result = await client.query(`
            SELECT 
                ph.id,
                ph.music_file_id,
                ph.genre,
                ph.play_duration,
                ph.played_at,
                mf.filename,
                mf.original_name,
                mf.file_path,
                mf.format,
                gp.primary_genre,
                gp.primary_style,
                gp.primary_confidence
            FROM play_history ph
            LEFT JOIN music_files mf ON ph.music_file_id = mf.id
            LEFT JOIN genre_predictions gp ON mf.id = gp.music_file_id
            WHERE ph.user_id = $1
            ORDER BY ph.played_at DESC
            LIMIT $2 OFFSET $3
        `, [userId, limit, offset]);

        // 获取总数
        const countResult = await client.query(
            'SELECT COUNT(*) as total FROM play_history WHERE user_id = $1',
            [userId]
        );

        const history = result.rows.map(row => ({
            id: row.id,
            musicFileId: row.music_file_id,
            filename: row.filename,
            originalName: row.original_name,
            filePath: row.file_path,
            audioUrl: row.filename 
                ? `/data/cache/${encodeURIComponent(row.filename)}`
                : null,
            format: row.format,
            genre: row.genre,
            predictedGenre: row.primary_genre,
            predictedStyle: row.primary_style,
            confidence: parseFloat(row.primary_confidence) || 0,
            playDuration: row.play_duration,
            playedAt: row.played_at
        }));

        res.json({
            success: true,
            history,
            pagination: {
                total: parseInt(countResult.rows[0].total, 10),
                limit,
                offset,
                hasMore: offset + history.length < parseInt(countResult.rows[0].total, 10)
            }
        });
    } catch (error) {
        console.error('获取播放历史失败:', error);
        res.status(500).json({
            success: false,
            message: '获取播放历史失败: ' + error.message
        });
    } finally {
        client.release();
    }
});

/**
 * 获取播放统计
 * GET /api/play/stats
 * 
 * 返回：播放统计数据
 */
router.get('/stats', authMiddleware, async (req, res) => {
    const client = await db.getClient();
    try {
        const userId = req.user.id;

        // 从 play_genre_stats 获取流派统计（由触发器自动维护）
        const statsResult = await client.query(`
            SELECT 
                genre,
                play_count,
                total_duration,
                last_played_at
            FROM play_genre_stats
            WHERE user_id = $1
            ORDER BY play_count DESC
        `, [userId]);

        // 获取总播放次数和总时长
        const summaryResult = await client.query(`
            SELECT 
                COUNT(*) as total_plays,
                SUM(play_duration) as total_duration,
                COUNT(DISTINCT music_file_id) as unique_songs
            FROM play_history
            WHERE user_id = $1
        `, [userId]);

        // 获取最近播放的不同流派
        const recentGenresResult = await client.query(`
            SELECT DISTINCT ON (genre) 
                genre,
                played_at
            FROM play_history
            WHERE user_id = $1
            ORDER BY genre, played_at DESC
            LIMIT 10
        `, [userId]);

        const stats = {
            genreStats: statsResult.rows.map(row => ({
                genre: row.genre,
                playCount: row.play_count,
                totalDuration: row.total_duration,
                lastPlayedAt: row.last_played_at
            })),
            summary: {
                totalPlays: parseInt(summaryResult.rows[0].total_plays, 10) || 0,
                totalDuration: parseInt(summaryResult.rows[0].total_duration, 10) || 0,
                uniqueSongs: parseInt(summaryResult.rows[0].unique_songs, 10) || 0
            },
            recentGenres: recentGenresResult.rows.map(row => ({
                genre: row.genre,
                lastPlayedAt: row.played_at
            }))
        };

        res.json({
            success: true,
            ...stats
        });
    } catch (error) {
        console.error('获取播放统计失败:', error);
        res.status(500).json({
            success: false,
            message: '获取播放统计失败: ' + error.message
        });
    } finally {
        client.release();
    }
});

/**
 * 获取各流派最后播放时间（用于遗忘曲线计算）
 * GET /api/play/last-played
 * 
 * 返回：{ genre: lastPlayedAt } 格式的Map
 */
router.get('/last-played', authMiddleware, async (req, res) => {
    const client = await db.getClient();
    try {
        const userId = req.user.id;

        const result = await client.query(`
            SELECT 
                genre,
                MAX(played_at) as last_played
            FROM play_history
            WHERE user_id = $1
            GROUP BY genre
        `, [userId]);

        // 转换为 { genre: lastPlayedAt } 格式
        const lastPlayedMap = {};
        for (const row of result.rows) {
            lastPlayedMap[row.genre] = row.last_played;
        }

        res.json({
            success: true,
            lastPlayed: lastPlayedMap
        });
    } catch (error) {
        console.error('获取最后播放时间失败:', error);
        res.status(500).json({
            success: false,
            message: '获取最后播放时间失败: ' + error.message
        });
    } finally {
        client.release();
    }
});

/**
 * 删除播放历史记录
 * DELETE /api/play/history/:id
 * 
 * 参数：id - 播放记录ID
 */
router.delete('/history/:id', authMiddleware, async (req, res) => {
    const client = await db.getClient();
    try {
        const { id } = req.params;
        const userId = req.user.id;

        const result = await client.query(
            'DELETE FROM play_history WHERE id = $1 AND user_id = $2 RETURNING id',
            [id, userId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: '播放记录不存在或无权删除'
            });
        }

        res.json({
            success: true,
            message: '删除成功'
        });
    } catch (error) {
        console.error('删除播放记录失败:', error);
        res.status(500).json({
            success: false,
            message: '删除播放记录失败: ' + error.message
        });
    } finally {
        client.release();
    }
});

/**
 * 清空播放历史
 * DELETE /api/play/history
 */
router.delete('/history', authMiddleware, async (req, res) => {
    const client = await db.getClient();
    try {
        const userId = req.user.id;

        await client.query(
            'DELETE FROM play_history WHERE user_id = $1',
            [userId]
        );

        res.json({
            success: true,
            message: '播放历史已清空'
        });
    } catch (error) {
        console.error('清空播放历史失败:', error);
        res.status(500).json({
            success: false,
            message: '清空播放历史失败: ' + error.message
        });
    } finally {
        client.release();
    }
});

module.exports = router;
