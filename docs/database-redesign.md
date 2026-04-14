# 数据库设计修改方案

## 一、设计概述

### 1.1 设计目标

- 共享音乐库：所有用户共享同一个歌曲库
- 用户收藏：用户从共享库中标记喜欢的歌曲
- 歌单功能：用户将喜欢的歌曲组成不同的歌单
- 智能筛选：通过标签自动筛选歌曲生成歌单

### 1.2 表结构设计

| 表名 | 说明 |
|------|------|
| `users` | 用户表 |
| `music_files` | 共享音乐库（全局歌曲表） |
| `user_likes` | 用户喜欢的歌曲关联表 |
| `playlists` | 用户歌单表 |
| `playlist_music` | 歌单与歌曲关联表 |
| `genre_predictions` | 歌曲流派预测结果 |
| `genre_probabilities` | 流派概率分布 |

---

## 二、表结构详情

### 2.1 users - 用户表（新增）

```sql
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
```

### 2.2 music_files - 共享音乐库（修改：去掉 user_id 相关字段）

```sql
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
    uploaded_by     INTEGER,                              -- 上传用户ID（可选，用于追踪）
    upload_count    INTEGER DEFAULT 0,                     -- 被收藏次数
    uploaded_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_netease_id UNIQUE (source, netease_id)
);
```

### 2.3 user_likes - 用户喜欢的歌曲表（新增）

记录用户喜欢的歌曲关系（替代原来的 user_favorites，但更精简）。

```sql
CREATE TABLE IF NOT EXISTS user_likes (
    id              SERIAL PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    music_file_id   INTEGER NOT NULL REFERENCES music_files(id) ON DELETE CASCADE,
    liked_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, music_file_id)
);
```

### 2.4 playlists - 歌单表（修改：属于用户）

```sql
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
```

### 2.5 playlist_music - 歌单歌曲关联表（保持）

```sql
CREATE TABLE IF NOT EXISTS playlist_music (
    id              SERIAL PRIMARY KEY,
    playlist_id     INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
    music_file_id   INTEGER NOT NULL REFERENCES music_files(id) ON DELETE CASCADE,
    position        INTEGER NOT NULL DEFAULT 0,
    added_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (playlist_id, music_file_id)
);
```

### 2.6 genre_predictions - 流派预测表（保持不变）

```sql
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
```

### 2.7 genre_probabilities - 概率分布表（保持不变）

```sql
CREATE TABLE IF NOT EXISTS genre_probabilities (
    id              SERIAL PRIMARY KEY,
    prediction_id   INTEGER NOT NULL REFERENCES genre_predictions(id) ON DELETE CASCADE,
    category        VARCHAR(10) NOT NULL CHECK (category IN ('genre', 'style')),
    label           VARCHAR(100) NOT NULL,
    probability     DECIMAL(6, 5) NOT NULL,
    UNIQUE (prediction_id, category, label)
);
```

---

## 三、完整建库脚本

```sql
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

-- 3. 用户喜欢的歌曲表（新增）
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

-- 6. 歌单表（修改）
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
```

---

## 四、ER 关系图

```
┌─────────────────────┐
│       users         │
├─────────────────────┤
│ id (PK)             │
│ username            │
│ email               │
│ password_hash       │
│ nickname            │
│ avatar_url          │
│ created_at          │
└─────────┬───────────┘
          │
          │ 1:N
          │
          ▼
┌─────────────────────┐         ┌─────────────────────┐
│    user_likes       │         │    music_files      │
├─────────────────────┤         ├─────────────────────┤
│ id (PK)             │    1:N  │ id (PK)             │
│ user_id (FK) ───────┼─────────│ filename            │
│ music_file_id (FK)  │         │ original_name       │
│ liked_at            │         │ file_path           │
└─────────────────────┘         │ format              │
                                │ file_hash           │
                                │ upload_count        │
                                │ uploaded_at         │
                                └─────────┬───────────┘
                                          │
          ┌───────────────────────────────┼───────────────────────────────┐
          │                               │                               │
          │ 1:1                           │ N:1                           │ N:M
          ▼                               ▼                               ▼
┌─────────────────────┐     ┌─────────────────────┐     ┌─────────────────────┐
│ genre_predictions   │     │     playlists       │     │  playlist_music     │
├─────────────────────┤     ├─────────────────────┤     ├─────────────────────┤
│ id (PK)             │     │ id (PK)             │     │ id (PK)             │
│ music_file_id (FK)  │     │ user_id (FK)        │     │ playlist_id (FK)    │
│ primary_genre       │     │ name                │     │ music_file_id (FK)  │
│ primary_style       │     │ description         │     │ position            │
│ ...                 │     │ is_public           │     │ added_at            │
└─────────────────────┘     │ created_at          │     └─────────────────────┘
                            └─────────────────────┘
```

---

## 五、常用操作示例

### 5.1 歌曲库操作

#### 上传歌曲到共享库
```sql
INSERT INTO music_files (filename, original_name, file_path, file_size, format, file_hash, uploaded_by)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING id;
```

#### 查询共享歌曲库
```sql
SELECT mf.*, gp.primary_genre, gp.primary_style
FROM music_files mf
LEFT JOIN genre_predictions gp ON mf.id = gp.music_file_id
ORDER BY mf.uploaded_at DESC;
```

#### 查询热门歌曲（按收藏次数）
```sql
SELECT mf.*, gp.primary_genre
FROM music_files mf
LEFT JOIN genre_predictions gp ON mf.id = gp.music_file_id
ORDER BY mf.upload_count DESC
LIMIT 50;
```

---

### 5.2 用户收藏操作

#### 收藏歌曲
```sql
-- 收藏歌曲
INSERT INTO user_likes (user_id, music_file_id)
VALUES ($1, $2)
ON CONFLICT (user_id, music_file_id) DO NOTHING;

-- 更新歌曲被收藏次数
UPDATE music_files SET upload_count = upload_count + 1 WHERE id = $1;
```

#### 取消收藏
```sql
DELETE FROM user_likes WHERE user_id = $1 AND music_file_id = $2;
UPDATE music_files SET upload_count = upload_count - 1 WHERE id = $2 AND upload_count > 0;
```

#### 查询用户收藏的歌曲
```sql
SELECT mf.*, ul.liked_at, gp.primary_genre, gp.primary_style
FROM user_likes ul
JOIN music_files mf ON ul.music_file_id = mf.id
LEFT JOIN genre_predictions gp ON mf.id = gp.music_file_id
WHERE ul.user_id = $1
ORDER BY ul.liked_at DESC;
```

#### 检查用户是否已收藏某歌曲
```sql
SELECT id FROM user_likes WHERE user_id = $1 AND music_file_id = $2;
```

---

### 5.3 歌单操作

#### 创建歌单
```sql
INSERT INTO playlists (user_id, name, description)
VALUES ($1, $2, $3)
RETURNING id;
```

#### 查询用户的所有歌单
```sql
SELECT p.*, 
       COUNT(pm.id) AS song_count
FROM playlists p
LEFT JOIN playlist_music pm ON p.id = pm.playlist_id
WHERE p.user_id = $1
GROUP BY p.id
ORDER BY p.updated_at DESC;
```

#### 向歌单添加歌曲
```sql
INSERT INTO playlist_music (playlist_id, music_file_id, position)
VALUES ($1, $2, $3)
ON CONFLICT (playlist_id, music_file_id) DO NOTHING;
```

#### 查询歌单中的歌曲
```sql
SELECT mf.*, pm.position, gp.primary_genre, gp.primary_style
FROM playlist_music pm
JOIN music_files mf ON pm.music_file_id = mf.id
LEFT JOIN genre_predictions gp ON mf.id = gp.music_file_id
WHERE pm.playlist_id = $1
ORDER BY pm.position;
```

---

### 5.4 智能筛选（按标签）

#### 根据流派筛选用户收藏的歌曲
```sql
SELECT mf.*, gp.primary_genre, gp.primary_style
FROM user_likes ul
JOIN music_files mf ON ul.music_file_id = mf.id
JOIN genre_predictions gp ON mf.id = gp.music_file_id
WHERE ul.user_id = $1 
  AND gp.primary_genre = $2
ORDER BY gp.primary_confidence DESC;
```

#### 根据流派筛选歌曲（从共享库）
```sql
SELECT mf.*, gp.primary_genre, gp.primary_confidence
FROM music_files mf
JOIN genre_predictions gp ON mf.id = gp.music_file_id
WHERE gp.primary_genre = $1
  AND gp.primary_confidence >= 0.5
ORDER BY gp.primary_confidence DESC;
```

#### 根据流派 + 置信度筛选歌曲
```sql
SELECT mf.*, gp.primary_genre, gp.primary_style, gp.primary_confidence
FROM music_files mf
JOIN genre_predictions gp ON mf.id = gp.music_file_id
WHERE gp.primary_genre = $1
  AND gp.primary_confidence >= $2
ORDER BY gp.primary_confidence DESC;
```

#### 自动生成歌单：根据多个条件筛选
```sql
-- 示例：根据流派和风格筛选
SELECT mf.*, gp.primary_genre, gp.primary_style, gp.primary_confidence
FROM music_files mf
JOIN genre_predictions gp ON mf.id = gp.music_file_id
WHERE gp.primary_genre = $1
  AND ($2::varchar IS NULL OR gp.primary_style = $2)
  AND gp.primary_confidence >= $3
ORDER BY mf.upload_count DESC
LIMIT $4;
```

---

## 六、数据迁移方案

### 6.1 从旧设计迁移

```sql
-- 1. 创建 users 表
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

-- 2. 添加 uploaded_by 和 upload_count 字段到 music_files
ALTER TABLE music_files ADD COLUMN uploaded_by INTEGER;
ALTER TABLE music_files ADD COLUMN upload_count INTEGER DEFAULT 0;

-- 3. 将原来的 user_favorites 迁移到 user_likes
CREATE TABLE user_likes AS
SELECT 
    id,
    music_file_id AS music_file_id,
    liked_at,
    -- 需要确定 user_id，这里假设所有数据属于默认用户
    -- 实际情况可能需要根据业务逻辑处理
FROM user_favorites;

-- 4. 给 user_likes 添加主键和 user_id
ALTER TABLE user_likes ADD COLUMN user_id INTEGER DEFAULT 1;
ALTER TABLE user_likes ADD PRIMARY KEY (id);
ALTER TABLE user_likes ADD UNIQUE (user_id, music_file_id);

-- 5. 给 playlists 添加 user_id
ALTER TABLE playlists ADD COLUMN user_id INTEGER DEFAULT 1;

-- 6. 删除旧表
DROP TABLE IF EXISTS user_favorites;
```

---

## 七、设计优势

1. **共享音乐库** - 所有用户共享歌曲，减少重复存储
2. **用户收藏独立** - `user_likes` 表独立记录每个用户的收藏
3. **歌单属于用户** - 用户可以自由创建和管理歌单
4. **智能筛选** - 通过 `genre_predictions` 表的标签实现自动筛选
5. **热度统计** - `upload_count` 字段记录歌曲热度
6. **扩展性强** - 便于后续添加更多标签和筛选条件
