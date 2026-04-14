-- ============================================
-- 播放历史与用户画像数据库表
-- music-auto-tag 推荐系统增强
--
-- 依赖已有表：
-- - users (id)
-- - music_files (id)
-- - user_likes (user_id, music_file_id)
-- - genre_predictions (music_file_id)
--
-- 说明：
-- - play_history: 记录用户播放行为，用于遗忘曲线计算
-- - play_genre_stats: 播放流派统计表，用于加速查询
-- ============================================

-- ============================================
-- 1. 播放历史表
-- ============================================
CREATE TABLE IF NOT EXISTS play_history (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    music_file_id   INTEGER REFERENCES music_files(id) ON DELETE SET NULL,
    -- 播放时的流派（冗余字段，方便快速查询）
    genre           VARCHAR(50) NOT NULL,
    -- 播放时间
    played_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    -- 播放时长（秒），用于判断是否完整播放
    play_duration   INTEGER DEFAULT 0,
    -- 创建时间
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 按用户和时间创建索引（用于查询用户最近播放）
CREATE INDEX IF NOT EXISTS idx_play_history_user_played
    ON play_history(user_id, played_at DESC);

-- 按用户和流派创建索引（用于统计用户各流派播放频率）
CREATE INDEX IF NOT EXISTS idx_play_history_user_genre
    ON play_history(user_id, genre, played_at DESC);

-- 按音乐文件创建索引（用于统计歌曲播放次数）
CREATE INDEX IF NOT EXISTS idx_play_history_music
    ON play_history(music_file_id, played_at DESC);

-- ============================================
-- 2. 播放流派统计表（聚合表，用于加速查询）
-- ============================================
CREATE TABLE IF NOT EXISTS play_genre_stats (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    genre           VARCHAR(50) NOT NULL,
    -- 播放次数
    play_count      INTEGER DEFAULT 0,
    -- 累计播放时长（秒）
    total_duration  INTEGER DEFAULT 0,
    -- 最后播放时间
    last_played_at  TIMESTAMP,
    -- 统计更新时间
    updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, genre)
);

CREATE INDEX IF NOT EXISTS idx_play_genre_stats_user
    ON play_genre_stats(user_id, last_played_at DESC);

-- ============================================
-- 3. 更新 play_genre_stats 的函数
-- ============================================
CREATE OR REPLACE FUNCTION update_play_genre_stats()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO play_genre_stats (user_id, genre, play_count, total_duration, last_played_at, updated_at)
    VALUES (NEW.user_id, NEW.genre, 1, COALESCE(NEW.play_duration, 0), NEW.played_at, CURRENT_TIMESTAMP)
    ON CONFLICT (user_id, genre)
    DO UPDATE SET
        play_count = play_genre_stats.play_count + 1,
        total_duration = play_genre_stats.total_duration + COALESCE(NEW.play_duration, 0),
        last_played_at = GREATEST(play_genre_stats.last_played_at, NEW.played_at),
        updated_at = CURRENT_TIMESTAMP;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 创建触发器：当插入播放历史时自动更新统计表
DROP TRIGGER IF EXISTS trigger_update_play_genre_stats ON play_history;
CREATE TRIGGER trigger_update_play_genre_stats
    AFTER INSERT ON play_history
    FOR EACH ROW
    EXECUTE FUNCTION update_play_genre_stats();

-- ============================================
-- 4. 初始化现有数据的统计表
-- （如果已有播放历史数据，运行以下语句填充统计表）
-- ============================================
-- INSERT INTO play_genre_stats (user_id, genre, play_count, total_duration, last_played_at, updated_at)
-- SELECT
--     user_id,
--     genre,
--     COUNT(*) as play_count,
--     SUM(COALESCE(play_duration, 0)) as total_duration,
--     MAX(played_at) as last_played_at,
--     CURRENT_TIMESTAMP as updated_at
-- FROM play_history
-- GROUP BY user_id, genre
-- ON CONFLICT (user_id, genre) DO NOTHING;

-- ============================================
-- 5. 常用查询示例
-- ============================================
--
-- 获取用户各流派最后播放时间（用于遗忘曲线）：
-- SELECT genre, MAX(played_at) as last_played
-- FROM play_history
-- WHERE user_id = 1
-- GROUP BY genre;
--
-- 获取用户播放次数最多的流派Top5：
-- SELECT genre, play_count, last_played_at
-- FROM play_genre_stats
-- WHERE user_id = 1
-- ORDER BY play_count DESC
-- LIMIT 5;
--
-- 获取用户最近播放的歌曲：
-- SELECT ph.*, mf.filename, gp.primary_genre
-- FROM play_history ph
-- LEFT JOIN music_files mf ON ph.music_file_id = mf.id
-- LEFT JOIN genre_predictions gp ON mf.id = gp.music_file_id
-- WHERE ph.user_id = 1
-- ORDER BY ph.played_at DESC
-- LIMIT 20;