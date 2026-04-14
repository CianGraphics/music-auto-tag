/**
 * Redis 连接配置
 */

const redisConfig = {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: parseInt(process.env.REDIS_PORT, 10) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
    db: parseInt(process.env.REDIS_DB, 10) || 0,
    retryStrategy: (times) => {
        const delay = Math.min(times * 50, 2000);
        console.log(`[Redis] 连接重试，等待 ${delay}ms... (第 ${times} 次)`);
        return delay;
    },
    maxRetriesPerRequest: 3,
    enableReadyCheck: true,
    lazyConnect: true
};

module.exports = redisConfig;
