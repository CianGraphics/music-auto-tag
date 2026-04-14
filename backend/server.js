/**
 * 服务器入口文件
 * 
 * 功能说明：
 * - 启动Express服务器
 * - 配置中间件
 * - 注册路由
 * - 启动服务器并监听端口
 */

const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const musicRouter = require('./routes/music');
const authRouter = require('./routes/auth');
const recommendRouter = require('./routes/recommend');
const playRouter = require('./routes/play');
const { connect: connectRedis, close: closeRedis } = require('./cache/redis');

// 创建Express应用实例
const app = express();

/**
 * 配置Multer中间件用于文件上传
 * - 设置上传目录
 * - 设置文件大小限制（50MB）
 * - 保留文件原始扩展名
 */
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        // 上传文件保存到data/cache目录
        cb(null, path.join(__dirname, 'data/cache'));
    },
    filename: function (req, file, cb) {
        // 生成唯一文件名
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});

// 创建multer上传实例（限制50MB）
const upload = multer({ 
    storage: storage,
    limits: { fileSize: 50 * 1024 * 1024 },
    defParamCharset: 'utf8'
});

/**
 * 配置静态文件服务
 * - 提供data目录下的文件访问
 */
app.use('/data', express.static(path.join(__dirname, 'data')));

/**
 * 配置CORS中间件
 * - 允许前端跨域访问
 */
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
    }
    next();
});

/**
 * 配置请求体解析中间件
 */
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

/**
 * 注册音乐相关路由
 */
app.use('/api/music', musicRouter);

/**
 * 注册用户认证路由
 */
app.use('/api/auth', authRouter);

/**
 * 注册个性化推荐路由
 */
app.use('/api/recommend', recommendRouter);

/**
 * 注册播放历史路由
 */
app.use('/api/play', playRouter);

/**
 * 健康检查接口
 * 用于测试服务器是否正常运行
 */
app.get('/health', (req, res) => {
    res.json({ status: 'ok', message: '服务器运行正常' });
});

/**
 * 根路径处理
 */
app.get('/', (req, res) => {
    res.json({
        message: '音乐自动标签系统 API',
        version: '1.0.0',
        endpoints: {
            search: 'GET /api/music/search?keywords=xxx',
            detail: 'GET /api/music/detail?id=xxx',
            upload: 'POST /api/music/upload',
            analyze: 'POST /api/music/analyze',
            local: 'GET /api/music/local'
        }
    });
});

/**
 * 启动服务器
 */
const PORT = process.env.PORT || 3000;

// 确保数据目录存在
const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
}

// 初始化 Redis 连接
async function startServer() {
    try {
        // 尝试连接 Redis，失败不影响服务器启动
        await connectRedis();
        console.log('[Redis] 初始化完成');
    } catch (error) {
        console.warn('[Redis] 连接失败，将以降级模式运行:', error.message);
    }

    // 启动服务器
    app.listen(PORT, () => {
        console.log(`服务器已启动，运行在 http://localhost:${PORT}`);
        console.log('可用接口：');
        console.log(`  - 搜索歌曲: GET http://localhost:${PORT}/api/music/search?keywords=关键词`);
        console.log(`  - 歌曲详情: GET http://localhost:${PORT}/api/music/detail?id=歌曲ID`);
        console.log(`  - 上传音频: POST http://localhost:${PORT}/api/music/upload`);
        console.log(`  - AI分析: POST http://localhost:${PORT}/api/music/analyze`);
        console.log(`  - 本地曲库: GET http://localhost:${PORT}/api/music/local`);
    });
}

// 优雅关闭
process.on('SIGTERM', async () => {
    console.log('[Server] 收到 SIGTERM 信号，正在关闭...');
    await closeRedis();
    process.exit(0);
});

process.on('SIGINT', async () => {
    console.log('[Server] 收到 SIGINT 信号，正在关闭...');
    await closeRedis();
    process.exit(0);
});

startServer();
