# 数据库表结构文档

本文档描述音乐自动标签系统的数据库表结构。

## 目录

- [music_files](#music_files-本地音乐文件表)
- [user_favorites](#user_favorites-用户收藏表)

---

## music_files - 本地音乐文件表

存储所有上传的本地音乐文件信息。

### 建表语句

```sql
CREATE TABLE IF NOT EXISTS music_files (
    id              SERIAL PRIMARY KEY,              -- 自增主键
    filename        VARCHAR(255) NOT NULL,           -- 文件名（唯一标识）
    original_name   VARCHAR(255),                     -- 原始文件名
    file_path       VARCHAR(500),                     -- 文件存储路径
    file_size       BIGINT,                          -- 文件大小（字节）
    format          VARCHAR(50),                      -- 音频格式（mp3/wav/flac等）
    file_hash       VARCHAR(64),                      -- SHA-256 哈希值（用于去重）
    source          VARCHAR(50) DEFAULT 'local',       -- 来源标识
    uploaded_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,  -- 上传时间
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP   -- 创建时间
);
```

### 索引

```sql
-- 文件名唯一索引（防止重复上传）
CREATE UNIQUE INDEX IF NOT EXISTS idx_music_files_filename ON music_files(filename);

-- 哈希索引（用于快速查找和去重）
CREATE INDEX IF NOT EXISTS idx_music_files_hash ON music_files(file_hash);
```

### 字段说明

| 字段名 | 类型 | 约束 | 说明 |
|--------|------|------|------|
| id | SERIAL | PRIMARY KEY | 自增主键 |
| filename | VARCHAR(255) | NOT NULL | 唯一文件名（系统生成） |
| original_name | VARCHAR(255) | - | 用户上传时的原始文件名 |
| file_path | VARCHAR(500) | - | 文件存储路径 |
| file_size | BIGINT | - | 文件大小（字节） |
| format | VARCHAR(50) | - | 音频格式（mp3/wav/flac/m4a等） |
| file_hash | VARCHAR(64) | - | SHA-256 哈希值 |
| source | VARCHAR(50) | DEFAULT 'local' | 来源标识 |
| uploaded_at | TIMESTAMP | DEFAULT NOW() | 上传时间 |
| created_at | TIMESTAMP | DEFAULT NOW() | 创建时间 |

### 常用操作

#### 插入记录
```sql
INSERT INTO music_files
    (filename, original_name, file_path, file_size, format, file_hash, source)
VALUES ($1, $2, $3, $4, $5, $6, 'local')
RETURNING id;
```

#### 根据哈希查询（用于去重）
```sql
SELECT id FROM music_files WHERE file_hash = $1;
```

#### 根据文件名查询
```sql
SELECT id FROM music_files WHERE filename = $1;
```

#### 更新上传时间
```sql
UPDATE music_files
SET uploaded_at = CURRENT_TIMESTAMP
WHERE id = $1;
```

---

## user_favorites - 用户收藏表

存储用户收藏的歌曲信息，支持本地歌曲和外部歌曲（如网易云）。

### 建表语句

```sql
CREATE TABLE IF NOT EXISTS user_favorites (
    id              SERIAL PRIMARY KEY,              -- 自增主键
    music_file_id   INTEGER REFERENCES music_files(id),  -- 本地歌曲引用
    external_id     VARCHAR(255),                        -- 外部歌曲ID（如网易云歌曲ID）
    external_source VARCHAR(50) DEFAULT 'netease',       -- 外部来源（netease/local等）
    song_name       VARCHAR(255),                        -- 歌曲名称
    artist          VARCHAR(255),                        -- 歌手名称
    cover_url       TEXT,                               -- 封面图片URL
    audio_url       TEXT,                               -- 音频文件URL
    note            TEXT,                               -- 用户备注
    liked_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP, -- 收藏时间
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP  -- 创建时间
);
```

### 索引

```sql
-- 本地歌曲收藏索引
CREATE INDEX IF NOT EXISTS idx_favorites_music_id ON user_favorites(music_file_id);

-- 外部歌曲收藏索引（复合索引）
CREATE INDEX IF NOT EXISTS idx_favorites_external ON user_favorites(external_id, external_source);

-- 收藏时间索引（用于排序）
CREATE INDEX IF NOT EXISTS idx_favorites_liked_at ON user_favorites(liked_at DESC);
```

### 字段说明

| 字段名 | 类型 | 约束 | 说明 |
|--------|------|------|------|
| id | SERIAL | PRIMARY KEY | 自增主键 |
| music_file_id | INTEGER | REFERENCES music_files(id) | 本地歌曲ID引用 |
| external_id | VARCHAR(255) | - | 外部歌曲ID（如网易云ID） |
| external_source | VARCHAR(50) | DEFAULT 'netease' | 外部来源 |
| song_name | VARCHAR(255) | - | 歌曲名称 |
| artist | VARCHAR(255) | - | 歌手名称 |
| cover_url | TEXT | - | 封面图片URL |
| audio_url | TEXT | - | 音频文件URL |
| note | TEXT | - | 用户备注 |
| liked_at | TIMESTAMP | DEFAULT NOW() | 收藏时间 |
| created_at | TIMESTAMP | DEFAULT NOW() | 创建时间 |

### 外部歌曲ID格式

本地歌曲 ID 格式：`"local-文件名.mp3"`

例如：`"local-Here Comes A Big Black Cloud!! - The Fly Pt. II.mp3"`

> **注意**：查询本地歌曲收藏时，需要先从 `music_files` 表获取实际数据库 ID

### 常用操作

#### 查询收藏列表（含歌曲详情）
```sql
SELECT
    uf.id,
    uf.music_file_id,
    uf.external_id,
    uf.external_source,
    uf.song_name,
    uf.artist,
    uf.cover_url,
    uf.audio_url,
    uf.liked_at,
    uf.note,
    mf.filename,
    mf.original_name,
    mf.file_path,
    mf.file_size,
    mf.format,
    mf.source
FROM user_favorites uf
LEFT JOIN music_files mf ON uf.music_file_id = mf.id
ORDER BY uf.liked_at DESC;
```

#### 检查本地歌曲是否已收藏
```sql
-- 方式1：通过 music_files 表查询
SELECT id FROM music_files WHERE filename = $1;  -- 获取实际ID

SELECT id FROM user_favorites WHERE music_file_id = $1;
```

#### 检查外部歌曲是否已收藏
```sql
SELECT id FROM user_favorites WHERE external_id = $1 AND external_source = $2;
```

#### 添加收藏
```sql
INSERT INTO user_favorites
    (music_file_id, external_id, external_source, song_name, artist, cover_url, audio_url)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING id, music_file_id, external_id, liked_at;
```

#### 取消收藏
```sql
DELETE FROM user_favorites WHERE id = $1 RETURNING id;
```

#### 检查本地歌曲收藏（简化查询）
```sql
-- 检查指定文件名是否已收藏
SELECT uf.id
FROM user_favorites uf
JOIN music_files mf ON uf.music_file_id = mf.id
WHERE mf.filename = $1;
```

---

## 完整建库脚本

将以下内容保存为 `schema.sql`，可直接在 PostgreSQL 中执行：

```sql
-- =====================================================
-- 音乐自动标签系统 - 数据库建表脚本
-- 数据库: PostgreSQL
-- =====================================================

-- 创建 music_files 表
CREATE TABLE IF NOT EXISTS music_files (
    id              SERIAL PRIMARY KEY,
    filename        VARCHAR(255) NOT NULL,
    original_name   VARCHAR(255),
    file_path       VARCHAR(500),
    file_size       BIGINT,
    format          VARCHAR(50),
    file_hash       VARCHAR(64),
    source          VARCHAR(50) DEFAULT 'local',
    uploaded_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 创建 user_favorites 表
CREATE TABLE IF NOT EXISTS user_favorites (
    id              SERIAL PRIMARY KEY,
    music_file_id   INTEGER REFERENCES music_files(id),
    external_id     VARCHAR(255),
    external_source VARCHAR(50) DEFAULT 'netease',
    song_name       VARCHAR(255),
    artist          VARCHAR(255),
    cover_url       TEXT,
    audio_url       TEXT,
    note            TEXT,
    liked_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 创建索引
CREATE UNIQUE INDEX IF NOT EXISTS idx_music_files_filename ON music_files(filename);
CREATE INDEX IF NOT EXISTS idx_music_files_hash ON music_files(file_hash);
CREATE INDEX IF NOT EXISTS idx_favorites_music_id ON user_favorites(music_file_id);
CREATE INDEX IF NOT EXISTS idx_favorites_external ON user_favorites(external_id, external_source);
CREATE INDEX IF NOT EXISTS idx_favorites_liked_at ON user_favorites(liked_at DESC);
```

---

## ER 关系图

```
┌─────────────────────┐         ┌─────────────────────┐
│    music_files      │         │  user_favorites     │
├─────────────────────┤         ├─────────────────────┤
│ id (PK)             │◄────────│ music_file_id (FK)  │
│ filename            │         │ id (PK)             │
│ original_name       │         │ external_id         │
│ file_path           │         │ external_source     │
│ file_size           │         │ song_name           │
│ format              │         │ artist              │
│ file_hash           │         │ cover_url           │
│ source              │         │ audio_url           │
│ uploaded_at         │         │ note                │
│ created_at          │         │ liked_at            │
└─────────────────────┘         │ created_at          │
                                └─────────────────────┘
```

---

## 数据示例

### music_files 示例

| id | filename | original_name | file_path | format |
|----|----------|---------------|-----------|--------|
| 1 | 1234567890-1234567890.mp3 | Taylor Swift - Blank Space.mp3 | /data/cache/1234567890-1234567890.mp3 | mp3 |
| 2 | 0987654321-0987654321.flac | Queen - Bohemian Rhapsody.flac | /data/cache/0987654321-0987654321.flac | flac |

### user_favorites 示例

| id | music_file_id | external_id | external_source | song_name | artist |
|----|---------------|-------------|-----------------|-----------|--------|
| 1 | 1 | NULL | local | Taylor Swift - Blank Space.mp3 | - |
| 2 | NULL | 12345678 | netease | 晴天 | 周杰伦 |

---

## 注意事项

1. **本地歌曲收藏流程**：
   - 本地歌曲 ID 格式为 `local-文件名.mp3`
   - 查询时需先从 `music_files` 表获取实际 ID
   - 再用实际 ID 查询 `user_favorites` 表

2. **外部歌曲**：
   - `music_file_id` 为 NULL
   - 使用 `external_id` 和 `external_source` 组合标识

3. **哈希去重**：
   - 相同音频文件（相同哈希）只存储一条 `music_files` 记录
   - 多个用户可收藏同一歌曲，产生多条 `user_favorites` 记录
