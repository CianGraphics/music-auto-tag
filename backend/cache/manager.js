/**
 * 缓存管理工具
 * 
 * 提供手动清除缓存的接口
 */

const cache = require('./index');

/**
 * 清除所有缓存
 */
async function clearAllCache() {
    const results = {
        success: true,
        cleared: []
    };

    try {
        // 清除各类缓存
        const prefixes = [
            cache.CACHE_KEYS.SEARCH,
            cache.CACHE_KEYS.SONG_DETAIL,
            cache.CACHE_KEYS.PLAYLIST,
            cache.CACHE_KEYS.GENRE,
            cache.CACHE_KEYS.HOT_CHART,
            cache.CACHE_KEYS.USER_SESSION,
            cache.CACHE_KEYS.TOKEN
        ];

        for (const prefix of prefixes) {
            const key = prefix.replace(':', '_');
            const deleted = await cache.delByPrefix(prefix);
            if (deleted) {
                results.cleared.push(prefix);
            }
        }

        results.message = `已清除 ${results.cleared.length} 类缓存`;
    } catch (error) {
        results.success = false;
        results.message = `清除缓存失败: ${error.message}`;
    }

    return results;
}

/**
 * 清除搜索缓存
 */
async function clearSearchCache() {
    const deleted = await cache.delByPrefix(cache.CACHE_KEYS.SEARCH);
    return { success: deleted, message: deleted ? '搜索缓存已清除' : '清除失败' };
}

/**
 * 清除歌曲详情缓存
 */
async function clearSongCache() {
    const deleted = await cache.delByPrefix(cache.CACHE_KEYS.SONG_DETAIL);
    return { success: deleted, message: deleted ? '歌曲详情缓存已清除' : '清除失败' };
}

/**
 * 清除歌单缓存
 */
async function clearPlaylistCache() {
    const deleted = await cache.delByPrefix(cache.CACHE_KEYS.PLAYLIST);
    return { success: deleted, message: deleted ? '歌单缓存已清除' : '清除失败' };
}

/**
 * 清除热歌榜缓存
 */
async function clearHotChartCache() {
    const deleted = await cache.del(cache.CACHE_KEYS.HOT_CHART + 'default');
    return { success: deleted, message: deleted ? '热歌榜缓存已清除' : '清除失败' };
}

/**
 * 获取缓存统计信息（模拟）
 */
async function getCacheStats() {
    return {
        success: true,
        stats: {
            redisAvailable: require('./redis').isAvailable(),
            defaultTTL: cache.DEFAULT_TTL,
            cacheKeys: cache.CACHE_KEYS
        }
    };
}

module.exports = {
    clearAllCache,
    clearSearchCache,
    clearSongCache,
    clearPlaylistCache,
    clearHotChartCache,
    getCacheStats
};
