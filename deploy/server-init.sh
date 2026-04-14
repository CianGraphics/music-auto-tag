#!/bin/bash

# ===============================================
# 阿里云服务器初始化脚本
# 在新服务器上执行一次即可
# ===============================================

set -e

# 颜色输出
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}   服务器初始化脚本${NC}"
echo -e "${GREEN}========================================${NC}"

# 更新系统
echo -e "\n${YELLOW}[1/6] 更新系统...${NC}"
sudo apt update && sudo apt upgrade -y

# 安装Node.js
echo -e "\n${YELLOW}[2/6] 安装Node.js...${NC}"
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt install -y nodejs
node --version
npm --version

# 安装PM2
echo -e "\n${YELLOW}[3/6] 安装PM2进程管理器...${NC}"
sudo npm install -g pm2

# 安装Nginx
echo -e "\n${YELLOW}[4/6] 安装Nginx...${NC}"
sudo apt install -y nginx
sudo systemctl enable nginx
sudo systemctl start nginx

# 创建应用目录
echo -e "\n${YELLOW}[5/6] 创建应用目录...${NC}"
sudo mkdir -p /var/www/music-auto-tag
sudo chown -R $USER:$USER /var/www/music-auto-tag

# 配置防火墙
echo -e "\n${YELLOW}[6/6] 配置防火墙...${NC}"
sudo ufw allow 22/tcp
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw allow 3000/tcp
sudo ufw --force enable

echo -e "\n${GREEN}========================================${NC}"
echo -e "${GREEN}   初始化完成！${NC}"
echo -e "${GREEN}========================================${NC}"
echo -e "\n下一步操作:"
echo -e "1. 将项目部署到服务器"
echo -e "2. 配置 Nginx: sudo cp nginx.conf /etc/nginx/sites-available/music-auto-tag"
echo -e "3. 启用站点: sudo ln -s /etc/nginx/sites-available/music-auto-tag /etc/nginx/sites-enabled/"
echo -e "4. 重启Nginx: sudo systemctl restart nginx"