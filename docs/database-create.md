-- ============================================
-- music-auto-tag 数据库初始化脚本
-- 共享音乐库 + 用户收藏 + 歌单功能
-- ============================================

-- 1. 用户表（新增）
CREATE TABLE IF NOT EXISTS users (
    id              SERIAL PRIMARY KEY,
    username        VARCHAR(50) NOT NULL UNIQUE,
    email           VARCHAR(255) NOT NULL UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    nickname        VARCHAR(100),
    avatar_url      VARCHAR(500),
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. 共享音乐文件表（修改）
CREATE TABLE IF NOT EXISTS music_files (
    id              SERIAL PRIMARY KEY,
    filename        VARCHAR(255) NOT NULL UNIQUE,
    original_name   VARCHAR(255) NOT NULL,
    file_path       VARCHAR(500) NOT NULL,
    file_size       BIGINT,
    duration        INTEGER,
    format          VARCHAR(10),
    file_hash       VARCHAR(64) UNIQUE,
    source          VARCHAR(20) DEFAULT 'local',
    netease_id      VARCHAR(50),
    uploaded_by     INTEGER,
    upload_count    INTEGER DEFAULT 0,
    uploaded_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_netease_id UNIQUE (source, netease_id)
);

-- 3. 用户喜欢的歌曲表（新增，替代原来的 user_favorites）
CREATE TABLE IF NOT EXISTS user_likes (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    music_file_id   INTEGER NOT NULL REFERENCES music_files(id) ON DELETE CASCADE,
    liked_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, music_file_id)
);

-- 4. 流派预测结果表
CREATE TABLE IF NOT EXISTS genre_predictions (
    id                  SERIAL PRIMARY KEY,
    music_file_id       INTEGER NOT NULL REFERENCES music_files(id) ON DELETE CASCADE,
    primary_genre       VARCHAR(50),
    primary_confidence  DECIMAL(6, 5),
    primary_style       VARCHAR(100),
    style_confidence    DECIMAL(6, 5),
    analysis_duration   INTEGER,
    analyzed_at         TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (music_file_id)
);

-- 5. 完整概率分布表
CREATE TABLE IF NOT EXISTS genre_probabilities (
    id              SERIAL PRIMARY KEY,
    prediction_id   INTEGER NOT NULL REFERENCES genre_predictions(id) ON DELETE CASCADE,
    category        VARCHAR(10) NOT NULL CHECK (category IN ('genre', 'style')),
    label           VARCHAR(100) NOT NULL,
    probability     DECIMAL(6, 5) NOT NULL,
    UNIQUE (prediction_id, category, label)
);

-- 6. 歌单表（修改：增加 user_id）
CREATE TABLE IF NOT EXISTS playlists (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name            VARCHAR(100) NOT NULL,
    description     TEXT,
    cover_url       VARCHAR(500),
    is_public       BOOLEAN DEFAULT FALSE,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 7. 歌单歌曲关联表
CREATE TABLE IF NOT EXISTS playlist_music (
    id              SERIAL PRIMARY KEY,
    playlist_id     INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    music_file_id   INTEGER NOT NULL REFERENCES music_files(id) ON DELETE CASCADE,
    position        INTEGER NOT NULL DEFAULT 0,
    added_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (playlist_id, music_file_id)
);

-- ============================================
-- 创建索引
-- ============================================
-- users 索引
CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);

-- music_files 索引
CREATE INDEX IF NOT EXISTS idx_music_files_hash ON music_files(file_hash);
CREATE INDEX IF NOT EXISTS idx_music_files_source ON music_files(source);
CREATE INDEX IF NOT EXISTS idx_music_files_uploaded_by ON music_files(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_music_files_upload_count ON music_files(upload_count DESC);

-- user_likes 索引
CREATE INDEX IF NOT EXISTS idx_user_likes_user_id ON user_likes(user_id);
CREATE INDEX IF NOT EXISTS idx_user_likes_music_id ON user_likes(music_file_id);
CREATE INDEX IF NOT EXISTS idx_user_likes_liked_at ON user_likes(user_id, liked_at DESC);

-- genre_predictions 索引
CREATE INDEX IF NOT EXISTS idx_predictions_music ON genre_predictions(music_file_id);

-- genre_probabilities 索引
CREATE INDEX IF NOT EXISTS idx_probabilities_prediction ON genre_probabilities(prediction_id);
CREATE INDEX IF NOT EXISTS idx_probabilities_category ON genre_probabilities(category);

-- playlists 索引
CREATE INDEX IF NOT EXISTS idx_playlists_user_id ON playlists(user_id);

-- playlist_music 索引
CREATE INDEX IF NOT EXISTS idx_playlist_music_playlist ON playlist_music(playlist_id);
CREATE INDEX IF NOT EXISTS idx_playlist_music_music ON playlist_music(music_file_id);

-- ============================================
-- 数据迁移脚本（仅在新设计替换旧设计时使用）
-- ============================================
-- 1. 创建 users 表
-- CREATE TABLE IF NOT EXISTS users (
--     id              SERIAL PRIMARY KEY,
--     username        VARCHAR(50) NOT NULL UNIQUE,
--     email           VARCHAR(255) NOT NULL UNIQUE,
--     password_hash   VARCHAR(255) NOT NULL,
--     nickname        VARCHAR(100),
--     avatar_url      VARCHAR(500),
--     created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
--     updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
-- );

-- 2. 添加 uploaded_by 和 upload_count 字段到 music_files
-- ALTER TABLE music_files ADD COLUMN uploaded_by INTEGER;
-- ALTER TABLE music_files ADD COLUMN upload_count INTEGER DEFAULT 0;

-- 3. 将原来的 user_favorites 迁移到 user_likes
-- CREATE TABLE user_likes AS
-- SELECT id, music_file_id, liked_at FROM user_favorites;
-- ALTER TABLE user_likes ADD COLUMN user_id INTEGER DEFAULT 1;
-- ALTER TABLE user_likes ADD PRIMARY KEY (id);
-- ALTER TABLE user_likes ADD UNIQUE (user_id, music_file_id);

-- 4. 给 playlists 添加 user_id
-- ALTER TABLE playlists ADD COLUMN user_id INTEGER DEFAULT 1;

-- 5. 删除旧表
-- DROP TABLE IF EXISTS user_favorites;
