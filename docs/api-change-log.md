# API服务变更记录

## 更新日期：2026-04-10

## 变更概述

将项目从原生网易云音乐 API 迁移到第三方 API 服务（wyy.jrenc.com），简化请求处理逻辑。

---

## 背景说明

### 原方案（原生网易云 API）

- 直接调用网易云音乐官方 API
- 需要处理复杂的加密逻辑（RSA、DES）
- 需要配置 Cookie 才能获取某些数据
- 请求头需要设置特定的 Referer 和 User-Agent
- 音频 URL 获取需要使用特殊的 POST 接口

### 新方案（第三方 API：wyy.jrenc.com）

- 基于 NeteaseCloudMusicApi 项目部署的公开实例
- API 已经处理了所有加密和请求头问题
- 请求方式简化为标准 REST API
- 无需配置 Cookie
- 音频 URL 通过标准 GET 接口获取

---

## API 文档

### 使用的第三方 API

**基础 URL**：`https://wyy.jrenc.com`

**接口列表**：

| 接口 | 方法 | 参数 | 说明 |
|------|------|------|------|
| `/cloudsearch` | GET | keywords, type, limit, offset | 搜索歌曲 |
| `/song/detail` | GET | ids | 获取歌曲详情（包含封面） |
| `/song/url` | GET | id | 获取歌曲音频 URL |
| `/playlist/detail` | GET | id, n | 获取歌单详情 |

### 调用示例

```javascript
// 搜索歌曲
GET https://wyy.jrenc.com/cloudsearch?keywords=周杰伦&type=1&limit=20&offset=0

// 获取歌曲详情
GET https://wyy.jrenc.com/song/detail?ids=195638

// 获取歌曲音频URL
GET https://wyy.jrenc.com/song/url?id=195638
```

### 返回格式

```javascript
// 搜索歌曲返回格式
{
  result: {
    songs: [
      {
        id: 12345,
        name: "歌曲名",
        artists: [{ name: "歌手" }],
        album: { name: "专辑名", picUrl: "..." },
        duration: 240000
      }
    ]
  }
}

// 歌曲详情返回格式
{
  songs: [
    {
      id: 12345,
      name: "歌曲名",
      ar: [{ name: "歌手" }],
      al: { name: "专辑名", picUrl: "..." }
    }
  ]
}

// 音频URL返回格式
{
  data: [
    {
      id: 12345,
      url: "https://...",
      br: 320000
    }
  ]
}
```

---

## 代码变更

### 1. `backend/utils/request.js`

**变更内容**：

- 移除了复杂的 Cookie 配置
- 移除了 `setNeteaseCookie` 函数
- 移除了网易云音乐加密相关的逻辑
- 更新 Referer 为 `https://y.music.163.com/`
- 简化 GET/POST ��数，自动拼接 API 基础 URL

**变更前**：
```javascript
// 需要配置 Cookie 和加密
let NETEASE_COOKIE = process.env.NETEASE_COOKIE || '...';
const httpClient = axios.create({
    headers: {
        'Referer': 'https://music.163.com/',
        'Cookie': NETEASE_COOKIE
    }
});
```

**变更后**：
```javascript
// 简化为标准 HTTP 请求
const API_BASE = 'https://wyy.jrenc.com';
const httpClient = axios.create({
    headers: {
        'Referer': 'https://y.music.163.com/',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)...'
    }
});
```

### 2. `backend/services/netease.js`

**变更内容**：

- 更新 API 地址为第三方 API
- 简化返回值处理逻辑
- 移除不再需要的加密函数

**主要变更**：

| 功能 | 旧 API | 新 API |
|------|--------|--------|
| 搜索 | `/api/search/get` | `/cloudsearch` |
| 歌曲详情 | `/api/song/detail/?ids=[id]` | `/song/detail?ids=id` |
| 歌单详情 | `/api/playlist/detail` | `/playlist/detail` |
| 音频URL | `/api/song/enhance/player/url/v2` (POST) | `/song/url` (GET) |

### 3. `backend/routes/music.js`

**变更内容**：

- 更新代理接口的 Referer 头为 `https://y.music.163.com/`

---

## 注意事项

### 1. 频率限制

第三方 API 有缓存机制（2分钟），相同的请求在两分钟内只会向网易服务器发一次请求。部分接口如登录接口不能调用太频繁，否则可能触发 503 错误或 IP 高频错误。

### 2. 安全建议

- 本项目仅供学习使用
- 请尊重版权，请勿利用此项目从事商业行为
- 不要轻易信任使用他人提供的公开服务

### 3. 可靠性

- 第三方 API 依赖于外部服务，可用性不受我们控制
- 如果需要更高的可靠性，建议自行部署 NeteaseCloudMusicApi

---

## 自托管部署（可选）

如需自行部署 API 服务：

```bash
# 克隆项目
git clone https://github.com/Binaryify/NeteaseCloudMusicApi.git
cd NeteaseCloudMusicApi
npm install

# 运行（默认端口 3000）
node app.js

# 或指定端口
PORT=4000 node app.js
```

部署后修改 `backend/utils/request.js` 中的 `API_BASE` 为你的自托管地址。

---

## 相关文档

- [NeteaseCloudMusicApi 官方文档](https://binaryify.github.io/NeteaseCloudMusicApi/)
- [GitHub 仓库](https://github.com/Binaryify/NeteaseCloudMusicApi)
