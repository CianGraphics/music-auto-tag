/**
 * 缓存服务层
 * 
 * 功能说明：
 * - 提供统一的缓存操作接口
 * - 支持多种数据类型（字符串、JSON、列表）
 * - 内置 TTL 管理
 * - 自动降级（Redis 不可用时返回 null）
 */

const { getClient, isAvailable } = require('./redis');

/**
 * 默认缓存 TTL（秒）
 */
const DEFAULT_TTL = {
    SEARCH: 300,        // 搜索结果 5 分钟
    SONG_DETAIL: 600,   // 歌曲详情 10 分钟
    PLAYLIST: 900,      // 歌单 15 分钟
    GENRE: 1800,        // 曲风分析 30 分钟
    HOT_CHART: 180,     // 热歌榜 3 分钟
    USER_SESSION: 86400 // 用户会话 1 天
};

/**
 * 缓存键前缀
 */
const CACHE_KEYS = {
    SEARCH: 'cache:search:',
    SONG_DETAIL: 'cache:song:',
    PLAYLIST: 'cache:playlist:',
    GENRE: 'cache:genre:',
    HOT_CHART: 'cache:hotchart:',
    USER_SESSION: 'session:',
    TOKEN: 'token:'
};

/**
 * 将值序列化为字符串
 */
function serialize(value) {
    return JSON.stringify(value);
}

/**
 * 反序列化字符串为值
 */
function deserialize(value) {
    if (value === null || value === undefined) {
        return null;
    }
    try {
        return JSON.parse(value);
    } catch {
        return value;
    }
}

/**
 * 通用获取缓存
 */
async function get(key) {
    try {
        if (!isAvailable()) {
            return null;
        }
        const client = getClient();
        const value = await client.get(key);
        return deserialize(value);
    } catch (error) {
        console.error('[Cache] GET 失败:', error.message);
        return null;
    }
}

/**
 * 通用设置缓存
 */
async function set(key, value, ttlSeconds = 300) {
    try {
        if (!isAvailable()) {
            return false;
        }
        const client = getClient();
        const serialized = serialize(value);
        await client.setex(key, ttlSeconds, serialized);
        return true;
    } catch (error) {
        console.error('[Cache] SET 失败:', error.message);
        return false;
    }
}

/**
 * 删除缓存
 */
async function del(key) {
    try {
        if (!isAvailable()) {
            return false;
        }
        const client = getClient();
        await client.del(key);
        return true;
    } catch (error) {
        console.error('[Cache] DEL 失败:', error.message);
        return false;
    }
}

/**
 * 删除匹配前缀的所有键
 */
async function delByPrefix(prefix) {
    try {
        if (!isAvailable()) {
            return false;
        }
        const client = getClient();
        const pattern = `${prefix}*`;
        let cursor = '0';
        
        do {
            const [nextCursor, keys] = await client.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
            cursor = nextCursor;
            
            if (keys.length > 0) {
                await client.del(...keys);
            }
        } while (cursor !== '0');
        
        return true;
    } catch (error) {
        console.error('[Cache] DEL by prefix 失败:', error.message);
        return false;
    }
}

/**
 * 获取或设置缓存（如果不存在则调用回调函数获取）
 */
async function getOrSet(key, fetchFn, ttlSeconds = 300) {
    try {
        const cached = await get(key);
        if (cached !== null) {
            return cached;
        }
    } catch (error) {
        console.error('[Cache] GET 失败:', error.message);
    }

    try {
        const value = await fetchFn();
        if (value !== null && value !== undefined) {
            await set(key, value, ttlSeconds);
        }
        return value;
    } catch (error) {
        console.error('[Cache] fetchFn 失败:', error.message);
        return null;
    }
}

// ==================== 业务缓存方法 ====================

/**
 * 缓存歌曲搜索结果
 */
async function getSearchResult(keywords) {
    const key = `${CACHE_KEYS.SEARCH}${keywords}`;
    return get(key);
}

async function setSearchResult(keywords, result) {
    const key = `${CACHE_KEYS.SEARCH}${keywords}`;
    return set(key, result, DEFAULT_TTL.SEARCH);
}

/**
 * 缓存歌曲详情
 */
async function getSongDetail(songId) {
    const key = `${CACHE_KEYS.SONG_DETAIL}${songId}`;
    return get(key);
}

async function setSongDetail(songId, detail) {
    const key = `${CACHE_KEYS.SONG_DETAIL}${songId}`;
    return set(key, detail, DEFAULT_TTL.SONG_DETAIL);
}

/**
 * 缓存歌单信息
 */
async function getPlaylist(playlistId) {
    const key = `${CACHE_KEYS.PLAYLIST}${playlistId}`;
    return get(key);
}

async function setPlaylist(playlistId, playlistData) {
    const key = `${CACHE_KEYS.PLAYLIST}${playlistId}`;
    return set(key, playlistData, DEFAULT_TTL.PLAYLIST);
}

/**
 * 缓存曲风分析结果
 */
async function getGenreInfo(songId) {
    const key = `${CACHE_KEYS.GENRE}${songId}`;
    return get(key);
}

async function setGenreInfo(songId, genreInfo) {
    const key = `${CACHE_KEYS.GENRE}${songId}`;
    return set(key, genreInfo, DEFAULT_TTL.GENRE);
}

/**
 * 缓存热歌榜
 */
async function getHotChart() {
    const key = `${CACHE_KEYS.HOT_CHART}default`;
    return get(key);
}

async function setHotChart(songs) {
    const key = `${CACHE_KEYS.HOT_CHART}default`;
    return set(key, songs, DEFAULT_TTL.HOT_CHART);
}

/**
 * 缓存用户会话
 */
async function getUserSession(userId) {
    const key = `${CACHE_KEYS.USER_SESSION}${userId}`;
    return get(key);
}

async function setUserSession(userId, sessionData) {
    const key = `${CACHE_KEYS.USER_SESSION}${userId}`;
    return set(key, sessionData, DEFAULT_TTL.USER_SESSION);
}

/**
 * 删除用户会话
 */
async function deleteUserSession(userId) {
    const key = `${CACHE_KEYS.USER_SESSION}${userId}`;
    return del(key);
}

/**
 * 缓存认证 Token
 */
async function getToken(token) {
    const key = `${CACHE_KEYS.TOKEN}${token}`;
    return get(key);
}

async function setToken(token, userData, ttlSeconds = 86400) {
    const key = `${CACHE_KEYS.TOKEN}${token}`;
    return set(key, userData, ttlSeconds);
}

async function deleteToken(token) {
    const key = `${CACHE_KEYS.TOKEN}${token}`;
    return del(key);
}

module.exports = {
    // 常量
    DEFAULT_TTL,
    CACHE_KEYS,
    
    // 基础操作
    get,
    set,
    del,
    delByPrefix,
    getOrSet,
    
    // 业务缓存
    getSearchResult,
    setSearchResult,
    getSongDetail,
    setSongDetail,
    getPlaylist,
    setPlaylist,
    getGenreInfo,
    setGenreInfo,
    getHotChart,
    setHotChart,
    getUserSession,
    setUserSession,
    deleteUserSession,
    getToken,
    setToken,
    deleteToken
};
