#!/bin/bash

# ===============================================
# 音乐自动标签系统 - 阿里云部署脚本
# ===============================================

set -e

# 配置变量
PROJECT_NAME="music-auto-tag"
DEPLOY_USER="ubuntu"
DEPLOY_HOST="your-server-ip"  # 替换为你的服务器IP
DEPLOY_PATH="/var/www/music-auto-tag"
BACKEND_PORT=3000

# 颜色输出
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}   音乐自动标签系统 - 部署脚本${NC}"
echo -e "${GREEN}========================================${NC}"

# 检查必要工具
check_tools() {
    echo -e "\n${YELLOW}[1/5] 检查必要工具...${NC}"
    
    if ! command -v ssh &> /dev/null; then
        echo -e "${RED}错误: 需要安装 ssh 客户端${NC}"
        exit 1
    fi
    
    if ! command -v rsync &> /dev/null; then
        echo -e "${RED}错误: 需要安装 rsync${NC}"
        exit 1
    fi
    
    echo -e "${GREEN}✓ 工具检查完成${NC}"
}

# 构建前端
build_frontend() {
    echo -e "\n${YELLOW}[2/5] 构建前端...${NC}"
    
    cd frontend
    npm install
    npm run build
    
    cd ..
    
    echo -e "${GREEN}✓ 前端构建完成${NC}"
}

# 同步文件到服务器
sync_to_server() {
    echo -e "\n${YELLOW}[3/5] 同步文件到服务器...${NC}"
    
    # 创建临时打包目录
    mkdir -p dist-package
    
    # 复制前端构建文件
    cp -r frontend/dist dist-package/frontend
    
    # 复制后端代码
    cp -r backend dist-package/backend
    
    # 使用 rsync 同步到服务器
    rsync -avz --delete \
        --exclude 'node_modules' \
        --exclude '.git' \
        --exclude 'dist' \
        dist-package/ ${DEPLOY_USER}@${DEPLOY_HOST}:${DEPLOY_PATH}/
    
    # 清理临时目录
    rm -rf dist-package
    
    echo -e "${GREEN}✓ 文件同步完成${NC}"
}

# 安装服务器依赖
install_server_deps() {
    echo -e "\n${YELLOW}[4/5] 安装服务器依赖...${NC}"
    
    ssh ${DEPLOY_USER}@${DEPLOY_HOST} "
        cd ${DEPLOY_PATH}/backend
        npm install --production
    "
    
    echo -e "${GREEN}✓ 服务器依赖安装完成${NC}"
}

# 重启服务
restart_services() {
    echo -e "\n${YELLOW}[5/5] 重启服务...${NC}"
    
    # 重启后端服务（使用PM2）
    ssh ${DEPLOY_USER}@${DEPLOY_HOST} "
        cd ${DEPLOY_PATH}/backend
        
        # 停止旧进程
        pm2 stop music-auto-tag-backend || true
        
        # 启动新进程
        pm2 start server.js --name music-auto-tag-backend
        
        # 保存PM2进程列表
        pm2 save
        
        # 设置开机自启
        pm2 startup
    "
    
    echo -e "${GREEN}✓ 服务重启完成${NC}"
}

# 显示部署结果
show_result() {
    echo -e "\n${GREEN}========================================${NC}"
    echo -e "${GREEN}   部署完成！${NC}"
    echo -e "${GREEN}========================================${NC}"
    echo -e "\n访问地址: http://${DEPLOY_HOST}"
    echo -e "后端API:  http://${DEPLOY_HOST}:${BACKEND_PORT}/api"
    echo -e "\n部署路径: ${DEPLOY_PATH}"
    echo -e "\n常用命令:"
    echo -e "  查看日志: ssh ${DEPLOY_USER}@${DEPLOY_HOST} 'pm2 logs music-auto-tag-backend'"
    echo -e "  重启服务: ssh ${DEPLOY_USER}@${DEPLOY_HOST} 'pm2 restart music-auto-tag-backend'"
    echo -e "  查看状态: ssh ${DEPLOY_USER}@${DEPLOY_HOST} 'pm2 status'"
}

# 执行部署流程
check_tools
build_frontend
sync_to_server
install_server_deps
restart_services
show_result