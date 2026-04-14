/**
 * 数据库配置
 * 
 * 支持环境变量配置，方便在不同环境下部署：
 * - DATABASE_URL: 完整的连接字符串（优先使用）
 * - PGHOST, PGPORT, PGDATABASE, PGUSER, PGPASSWORD: 分别配置各参数
 * 
 * 默认值适配本地开发环境
 */

const config = {
    host: process.env.PGHOST || 'localhost',
    port: parseInt(process.env.PGPORT, 10) || 5432,
    database: process.env.PGDATABASE || 'music_auto_tag',
    user: process.env.PGUSER || 'postgres',
    password: process.env.PGPASSWORD || '13350409658',
    max: 20,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
    // 确保数据库连接使用 UTF-8 编码
    client_encoding: 'UTF8',
};

module.exports = config;
