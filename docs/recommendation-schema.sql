-- ============================================
-- 个性推荐功能数据库表（简化版）
-- music-auto-tag 推荐系统
-- 
-- 说明：
-- - 推荐算法直接从 user_likes + genre_predictions 实时计算
-- - 无需额外的用户画像表
-- - 只需新建 song_features 表用于缓存歌曲特征向量（可选）
-- ============================================

-- 歌曲特征向量表（可选，用于加速推荐计算）
-- 当曲库歌曲较多时，可以预计算并缓存特征向量
CREATE TABLE IF NOT EXISTS song_features (
    id              SERIAL PRIMARY KEY,
    music_file_id   INTEGER NOT NULL UNIQUE REFERENCES music_files(id) ON DELETE CASCADE,
    -- 歌曲的流派向量（基于 genre_probabilities）
    genre_vector    JSONB DEFAULT '{}',
    -- 歌曲的风格向量
    style_vector    JSONB DEFAULT '{}',
    -- 主流派（冗余字段，方便查询）
    primary_genre   VARCHAR(50),
    -- 主风格
    primary_style   VARCHAR(100),
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 创建索引
CREATE INDEX IF NOT EXISTS idx_song_features_music_id ON song_features(music_file_id);
CREATE INDEX IF NOT EXISTS idx_song_features_genre ON song_features(primary_genre);

-- ============================================
-- 如果需要将 genre_predictions 的数据同步到 song_features，运行：
-- 
-- INSERT INTO song_features (music_file_id, primary_genre, primary_style)
-- SELECT id, primary_genre, primary_style FROM genre_predictions
-- ON CONFLICT (music_file_id) DO UPDATE
-- SET primary_genre = EXCLUDED.primary_genre,
--     primary_style = EXCLUDED.primary_style;
-- ============================================
