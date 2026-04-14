const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { spawn } = require('child_process');

// 开发模式标志
const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

// 存储窗口引用
let mainWindow = null;

// 根据环境确定API地址
function getApiBaseUrl() {
    if (isDev) {
        return 'http://localhost:3000';
    }
    // 客户端模式下使用本地后端服务
    return 'http://localhost:3000';
}

// 创建主窗口
function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1200,
        height: 800,
        minWidth: 900,
        minHeight: 600,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
            webSecurity: true
        },
        icon: path.join(__dirname, '../frontend/src/assets/icon-曲库.svg'),
        show: false
    });

    // 加载页面
    if (isDev) {
        mainWindow.loadURL('http://localhost:5173');
        mainWindow.webContents.openDevTools();
    } else {
        // 生产模式下加载构建后的前端文件
        const indexPath = path.join(__dirname, '../frontend/dist/index.html');
        mainWindow.loadFile(indexPath);
    }

    // 窗口准备好后显示
    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
    });

    // 处理窗口关闭
    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    // 向渲染进程传递API配置
    mainWindow.webContents.on('did-finish-load', () => {
        mainWindow.webContents.send('api-config', {
            baseUrl: getApiBaseUrl(),
            isDesktop: true
        });
    });
}

// 后端进程管理
let backendProcess = null;

function getBackendPath() {
    if (isDev) {
        return path.join(__dirname, '../backend/server.js');
    }
    // 打包后：backend 目录和 electron 目录平级，都在应用根目录
    // app.getAppPath() 返回应用根目录（如 electron-release/win-unpacked/resources/app）
    // backend 在 app.getAppPath() + '/backend/server.js'
    const appRoot = app.getAppPath();
    const backendPath = path.join(appRoot, 'backend', 'server.js');
    if (require('fs').existsSync(backendPath)) {
        return backendPath;
    }
    // 回退：asar 内 unpacked 目录
    const unpackedPath = path.join(process.resourcesPath, 'app.asar.unpacked', 'backend', 'server.js');
    if (require('fs').existsSync(unpackedPath)) {
        return unpackedPath;
    }
    console.error('[Electron] 无法找到后端服务路径');
    return null;
}

function startBackend() {
    const backendPath = getBackendPath();
    if (!backendPath) return;

    console.log('[Electron] 启动后端服务:', backendPath);

    backendProcess = spawn('node', [backendPath], {
        cwd: path.dirname(backendPath),
        env: { ...process.env, PORT: '3000' },
        stdio: 'inherit'
    });

    backendProcess.on('error', (err) => {
        console.error('[Electron] 后端启动失败:', err);
    });

    backendProcess.on('exit', (code) => {
        console.log(`[Electron] 后端进程退出，退出码: ${code}`);
    });
}

function stopBackend() {
    if (backendProcess) {
        backendProcess.kill();
        backendProcess = null;
    }
}

// 应用准备就绪
app.whenReady().then(() => {
    console.log('[Electron] 应用启动, isPackaged:', app.isPackaged);

    // 生产模式或开发模式都启动后端
    startBackend();

    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

// 所有窗口关闭
app.on('window-all-closed', () => {
    stopBackend();
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

// 应用退出前清理
app.on('before-quit', () => {
    stopBackend();
});

// IPC 通信处理
ipcMain.handle('get-api-url', () => {
    return getApiBaseUrl();
});

ipcMain.handle('get-app-info', () => {
    return {
        version: app.getVersion(),
        platform: process.platform,
        isDesktop: true
    };
});