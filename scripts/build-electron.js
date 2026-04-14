/**
 * Electron 打包脚本
 * 流程：安装后端依赖 → 构建前端 → 打包 Electron 应用 → 复制后端到输出目录
 */

const { execSync, exec: execAsync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'electron-release');
const platform = os.platform();

function log(msg) {
    console.log(`\n[electron-packager] ${msg}`);
}

function run(cmd, options = {}) {
    const opts = { cwd: rootDir, stdio: 'inherit', ...options };
    console.log(`\n> ${cmd}`);
    execSync(cmd, opts);
}

function copyDir(src, dest) {
    if (!fs.existsSync(dest)) {
        fs.mkdirSync(dest, { recursive: true });
    }
    const entries = fs.readdirSync(src, { withFileTypes: true });
    for (const entry of entries) {
        const srcPath = path.join(src, entry.name);
        const destPath = path.join(dest, entry.name);
        if (entry.isDirectory()) {
            copyDir(srcPath, destPath);
        } else {
            fs.copyFileSync(srcPath, destPath);
        }
    }
}

function removeDir(dir) {
    if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

async function installBackendDeps() {
    log('安装后端依赖...');
    const backendPkg = path.join(rootDir, 'backend', 'package.json');
    if (fs.existsSync(backendPkg)) {
        // 只安装不含 devDependencies 的生产依赖
        run('npm install --omit=dev', { cwd: path.join(rootDir, 'backend') });
    }
}

function buildFrontend() {
    log('构建前端...');
    const distDir = path.join(rootDir, 'frontend', 'dist');
    if (!fs.existsSync(distDir)) {
        fs.mkdirSync(distDir, { recursive: true });
    }
    // 使用 desktop 模式构建，加载 .env.desktop
    run('npm run build:desktop', { cwd: path.join(rootDir, 'frontend') });
}

function getPackagerArgs() {
    const packagerBin = path.join(rootDir, 'node_modules', 'electron-packager', 'bin', 'electron-packager.js');
    const args = [
        'node', packagerBin,
        rootDir,
        '音乐自动标签系统',
        `--platform=${platform}`,
        '--arch=x64',
        `--out=${outDir}`,
        '--overwrite',
        '--ignore=^/electron-release',
        '--ignore=^/\\.cursor',
        '--ignore=^/\\.vscode',
        '--ignore=^/\\.idea',
        '--ignore=^/ai-engine',
        '--ignore=^/models',
        '--ignore=^/deploy',
        '--ignore=^/docs',
        '--ignore=^/data',
        '--ignore=^/scripts',
        '--ignore=^/node_modules/electron$',
        '--ignore=^/node_modules/\\.package-lock\\.json$',
        '--ignore=^/node_modules/electron-builder',
        '--ignore=^/frontend/node_modules',
        '--ignore=^/backend/node_modules/\\.bin',
        '--ignore=\\.git',
        '--prune=true',
    ];
    return args;
}

function getAppDir() {
    const arch = 'x64';
    let plat = platform;
    if (plat === 'win32') plat = 'win32';
    return path.join(outDir, '音乐自动标签系统', `win32-${arch}`);
}

async function main() {
    console.log('========================================');
    console.log('  Electron 打包脚本');
    console.log(`  平台: ${platform}`);
    console.log('========================================');

    // 步骤1：安装后端依赖
    await installBackendDeps();

    // 步骤2：构建前端
    buildFrontend();

    // 步骤3：打包 Electron
    log('执行 electron-packager...');
    const args = getPackagerArgs();
    const cmd = args.join(' ');
    run(cmd);

    // 步骤4：复制后端到输出目录
    const appDir = getAppDir();
    if (!fs.existsSync(appDir)) {
        console.error('打包失败：未找到输出目录', appDir);
        process.exit(1);
    }

    log(`复制后端到 ${appDir}/backend...`);
    const backendSrc = path.join(rootDir, 'backend');
    const backendDest = path.join(appDir, 'backend');
    removeDir(backendDest);
    copyDir(backendSrc, backendDest);

    // 步骤5：复制 frontend/dist
    log(`复制前端构建文件...`);
    const feSrc = path.join(rootDir, 'frontend', 'dist');
    const feDest = path.join(appDir, 'frontend', 'dist');
    if (fs.existsSync(feSrc)) {
        removeDir(path.join(appDir, 'frontend'));
        fs.mkdirSync(path.join(appDir, 'frontend'), { recursive: true });
        copyDir(feSrc, feDest);
    }

    // 步骤6：复制 electron 目录（确保 main.js / preload.js 覆盖）
    log('同步 electron 源码...');
    const electronSrc = path.join(rootDir, 'electron');
    const electronDest = path.join(appDir, 'electron');
    copyDir(electronSrc, electronDest);

    const outExe = platform === 'win32'
        ? path.join(appDir, '音乐自动标签系统.exe')
        : platform === 'darwin'
        ? path.join(appDir, '音乐自动标签系统.app', 'Contents', 'MacOS', '音乐自动标签系统')
        : path.join(appDir, '音乐自动标签系统');

    if (fs.existsSync(outExe)) {
        log(`打包完成！`);
        log(`可执行文件: ${outExe}`);
        log(`直接双击运行即可，无需手动安装。`);
    } else {
        log(`警告：未找到可执行文件，输出目录: ${appDir}`);
        const files = fs.readdirSync(appDir);
        console.log('目录内容:', files);
    }
}

main().catch((err) => {
    console.error('打包失败:', err);
    process.exit(1);
});
