/**
 * 用户认证路由
 * 
 * 功能说明：
 * - 用户注册
 * - 用户登录
 * - 获取当前用户信息
 * - 用户登出
 */

const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const db = require('../db');

const router = express.Router();

// JWT 密钥（生产环境应该从环境变量读取）
const JWT_SECRET = process.env.JWT_SECRET || 'music-auto-tag-secret-key-2024';
const JWT_EXPIRES_IN = '7d'; // Token 有效期 7 天

/**
 * 密码加密
 */
async function hashPassword(password) {
    const saltRounds = 10;
    return await bcrypt.hash(password, saltRounds);
}

/**
 * 密码验证
 */
async function verifyPassword(password, hash) {
    return await bcrypt.compare(password, hash);
}

/**
 * 生成 JWT Token
 */
function generateToken(user) {
    return jwt.sign(
        { id: user.id, username: user.username, email: user.email },
        JWT_SECRET,
        { expiresIn: JWT_EXPIRES_IN }
    );
}

/**
 * 验证 Token 中间件
 */
function authMiddleware(req, res, next) {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ 
            success: false, 
            message: '未登录或 Token 已过期' 
        });
    }

    const token = authHeader.substring(7);

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (error) {
        if (error.name === 'TokenExpiredError') {
            return res.status(401).json({ 
                success: false, 
                message: 'Token 已过期，请重新登录' 
            });
        }
        return res.status(401).json({ 
            success: false, 
            message: 'Token 无效' 
        });
    }
}

/**
 * POST /api/auth/register
 * 用户注册
 */
router.post('/register', async (req, res) => {
    try {
        const { username, email, password, nickname } = req.body;

        // 参数验证
        if (!username || !email || !password) {
            return res.status(400).json({
                success: false,
                message: '用户名、邮箱和密码不能为空'
            });
        }

        // 检查用户名是否已存在
        const existingUsername = await db.query(
            'SELECT id FROM users WHERE username = $1',
            [username]
        );
        if (existingUsername.rows.length > 0) {
            return res.status(400).json({
                success: false,
                message: '用户名已被使用'
            });
        }

        // 检查邮箱是否已存在
        const existingEmail = await db.query(
            'SELECT id FROM users WHERE email = $1',
            [email]
        );
        if (existingEmail.rows.length > 0) {
            return res.status(400).json({
                success: false,
                message: '邮箱已被使用'
            });
        }

        // 密码加密
        const passwordHash = await hashPassword(password);

        // 创建用户
        const result = await db.query(
            `INSERT INTO users (username, email, password_hash, nickname) 
             VALUES ($1, $2, $3, $4) 
             RETURNING id, username, email, nickname, avatar_url, created_at`,
            [username, email, passwordHash, nickname || username]
        );

        const newUser = result.rows[0];

        // 生成 Token
        const token = generateToken(newUser);

        res.status(201).json({
            success: true,
            message: '注册成功',
            user: {
                id: newUser.id,
                username: newUser.username,
                email: newUser.email,
                nickname: newUser.nickname,
                avatar_url: newUser.avatar_url
            },
            token
        });

    } catch (error) {
        console.error('注册失败:', error);
        res.status(500).json({
            success: false,
            message: '注册失败，请稍后重试'
        });
    }
});

/**
 * POST /api/auth/login
 * 用户登录
 */
router.post('/login', async (req, res) => {
    try {
        const { username, password } = req.body;

        // 参数验证
        if (!username || !password) {
            return res.status(400).json({
                success: false,
                message: '用户名和密码不能为空'
            });
        }

        // 查找用户（支持用户名或邮箱登录）
        const result = await db.query(
            `SELECT id, username, email, password_hash, nickname, avatar_url, created_at 
             FROM users WHERE username = $1 OR email = $1`,
            [username]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                success: false,
                message: '用户名或密码错误'
            });
        }

        const user = result.rows[0];

        // 验证密码
        const isValid = await verifyPassword(password, user.password_hash);
        if (!isValid) {
            return res.status(401).json({
                success: false,
                message: '用户名或密码错误'
            });
        }

        // 生成 Token
        const token = generateToken(user);

        res.json({
            success: true,
            message: '登录成功',
            user: {
                id: user.id,
                username: user.username,
                email: user.email,
                nickname: user.nickname,
                avatar_url: user.avatar_url
            },
            token
        });

    } catch (error) {
        console.error('登录失败:', error);
        res.status(500).json({
            success: false,
            message: '登录失败，请稍后重试'
        });
    }
});

/**
 * GET /api/auth/me
 * 获取当前用户信息
 */
router.get('/me', authMiddleware, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT id, username, email, nickname, avatar_url, created_at 
             FROM users WHERE id = $1`,
            [req.user.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: '用户不存在'
            });
        }

        res.json({
            success: true,
            user: result.rows[0]
        });

    } catch (error) {
        console.error('获取用户信息失败:', error);
        res.status(500).json({
            success: false,
            message: '获取用户信息失败'
        });
    }
});

/**
 * PUT /api/auth/profile
 * 更新用户信息
 */
router.put('/profile', authMiddleware, async (req, res) => {
    try {
        const { nickname, avatar_url } = req.body;
        const userId = req.user.id;

        const result = await db.query(
            `UPDATE users 
             SET nickname = COALESCE($1, nickname), 
                 avatar_url = COALESCE($2, avatar_url),
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = $3
             RETURNING id, username, email, nickname, avatar_url`,
            [nickname, avatar_url, userId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: '用户不存在'
            });
        }

        res.json({
            success: true,
            message: '更新成功',
            user: result.rows[0]
        });

    } catch (error) {
        console.error('更新用户信息失败:', error);
        res.status(500).json({
            success: false,
            message: '更新失败，请稍后重试'
        });
    }
});

/**
 * POST /api/auth/logout
 * 用户登出（前端清除 Token 即可）
 */
router.post('/logout', (req, res) => {
    res.json({
        success: true,
        message: '已退出登录'
    });
});

module.exports = router;
module.exports.authMiddleware = authMiddleware;
