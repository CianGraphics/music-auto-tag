/**
 * Redis 客户端封装
 * 
 * 功能说明：
 * - 提供 Redis 连接管理
 * - 自动重连机制
 * - 连接状态监控
 * - 降级处理（Redis 不可用时不影响主业务）
 */

const Redis = require('ioredis');
const redisConfig = require('./config');

let redisClient = null;
let isConnected = false;
let connectionPromise = null;

function getClient() {
    if (redisClient) {
        return redisClient;
    }

    if (!connectionPromise) {
        connectionPromise = createConnection();
    }

    return redisClient;
}

async function createConnection() {
    try {
        redisClient = new Redis(redisConfig);

        redisClient.on('connect', () => {
            console.log('[Redis] 已连接');
            isConnected = true;
        });

        redisClient.on('ready', () => {
            console.log('[Redis] 就绪');
            isConnected = true;
        });

        redisClient.on('error', (err) => {
            console.error('[Redis] 错误:', err.message);
            isConnected = false;
        });

        redisClient.on('close', () => {
            console.log('[Redis] 连接已关闭');
            isConnected = false;
        });

        redisClient.on('reconnecting', () => {
            console.log('[Redis] 正在重连...');
        });

        await redisClient.connect();
        connectionPromise = null;

        return redisClient;
    } catch (error) {
        console.error('[Redis] 连接失败:', error.message);
        connectionPromise = null;
        return null;
    }
}

function isAvailable() {
    return isConnected && redisClient && redisClient.status === 'ready';
}

async function connect() {
    const client = getClient();
    if (client) {
        await client.ping().catch(() => {});
    }
    return client;
}

async function close() {
    if (redisClient) {
        await redisClient.quit();
        redisClient = null;
        isConnected = false;
        connectionPromise = null;
        console.log('[Redis] 连接已关闭');
    }
}

module.exports = {
    getClient,
    connect,
    close,
    isAvailable
};
