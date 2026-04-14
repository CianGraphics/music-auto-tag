/**
 * 数据库连接模块
 * 
 * 提供 PostgreSQL 连接池和常用的数据库操作方法
 */

const { Pool } = require('pg');
const dbConfig = require('./config');

let pool = null;

function getPool() {
    if (!pool) {
        pool = new Pool(dbConfig);
        pool.on('error', (err) => {
            console.error('[DB] Unexpected client error:', err);
        });
    }
    return pool;
}

async function query(text, params) {
    const client = await getPool().connect();
    try {
        const result = await client.query(text, params);
        return result;
    } finally {
        client.release();
    }
}

async function getClient() {
    return getPool().connect();
}

async function close() {
    if (pool) {
        await pool.end();
        pool = null;
    }
}

module.exports = {
    query,
    getClient,
    close,
    getPool
};
