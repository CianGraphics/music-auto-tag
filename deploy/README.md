# 音乐自动标签系统 - 部署指南

## 项目概述

本项目是一个基于AI的音乐自动标签系统，支持网页端和桌面客户端两种部署方式。

## 部署架构

```
┌─────────────────────────────────────────────────────────────┐
│                      阿里云服务器                             │
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────┐  │
│  │   Nginx      │    │   后端API     │    │  PostgreSQL  │  │
│  │   (80/443)   │◄──►│   (3000)     │◄──►│  (5432)      │  │
│  └──────────────┘    └──────────────┘    └──────────────┘  │
│         │                   ▲                          │
│         │                   │                          │
│  ┌──────▼──────┐    ┌──────┴──────┐                     │
│  │  静态前端    │    │   Redis    │                     │
│  │  (dist)     │    │  (缓存)     │                     │
│  └─────────────┘    └─────────────┘                     │
└─────────────────────────────────────────────────────────────┘
                            │
          ┌─────────────────┴─────────────────┐
          │                                   │
┌─────────▼─────────┐             ┌─────────▼─────────┐
│    网页端用户      │             │   桌面客户端      │
│   (浏览器访问)     │             │   (Electron)     │
└───────────────────┘             └─────────────────┘
```

## 部署方式

### 方式一：网页端部署（阿里云服务器）

#### 1. 服务器初始化
```bash
# SSH到服务器后执行
curl -O https://raw.githubusercontent.com/你的项目/deploy/server-init.sh
chmod +x server-init.sh
./server-init.sh
```

#### 2. 配置Nginx
```bash
sudo cp deploy/nginx.conf /etc/nginx/sites-available/music-auto-tag
sudo ln -s /etc/nginx/sites-available/music-auto-tag /etc/nginx/sites-enabled/
sudo nginx -t  # 测试配置
sudo systemctl restart nginx
```

#### 3. 部署应用
```bash
# 修改 deploy/deploy.sh 中的服务器配置
vim deploy/deploy.sh
# DEPLOY_HOST="你的服务器IP"

# 执行部署
chmod +x deploy/deploy.sh
./deploy/deploy.sh
```

#### 4. 配置域名（可选）
```bash
# 在阿里云DNS控制台添加域名解析
# 然后更新 nginx.conf 中的 server_name
sudo vim /etc/nginx/sites-available/music-auto-tag
sudo systemctl restart nginx
```

### 方式二：桌面客户端打包（Electron）

#### 1. 安装依赖
```bash
npm install
```

#### 2. 开发模式运行
```bash
npm run dev:electron
```

#### 3. 构建Windows安装包
```bash
npm run build:electron:win
```

构建完成后，安装包位于 `electron-release/` 目录。

#### 4. 构建Linux/macOS包
```bash
npm run build:electron:linux  # Linux
npm run build:electron:mac    # macOS
```

## 配置说明

### 环境变量

#### 前端环境变量
| 变量名 | 说明 | 默认值 |
|--------|------|--------|
| `VITE_SERVER_DOMAIN` | 服务器域名或IP | `localhost` |
| `VITE_SERVER_PORT` | 后端API端口 | `3000` |
| `VITE_APP_MODE` | 运行模式 | `development` |

#### 后端环境变量
| 变量名 | 说明 | 默认值 |
|--------|------|--------|
| `PORT` | 服务端口 | `3000` |
| `DATABASE_URL` | PostgreSQL连接字符串 | - |
| `REDIS_URL` | Redis连接字符串 | - |

### API配置位置
- 网页端：`frontend/.env.production`
- 客户端：`frontend/.env.desktop`

## 常用运维命令

### 服务器端
```bash
# 查看后端状态
pm2 status

# 查看日志
pm2 logs music-auto-tag-backend

# 重启服务
pm2 restart music-auto-tag-backend

# 查看Nginx状态
sudo systemctl status nginx

# 查看Nginx日志
sudo tail -f /var/log/nginx/music-auto-tag.access.log
```

### 客户端
```bash
# 查看Electron日志（开发模式）
# 日志输出在终端

# 清理构建缓存
rm -rf electron-release/
npm run build:electron
```

## HTTPS配置（推荐）

### 使用Let's Encrypt免费证书
```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d your-domain.com
```

## 数据备份

### 数据库备份
```bash
pg_dump -h localhost -U postgres music_autotag > backup_$(date +%Y%m%d).sql
```

### 文件备份
```bash
tar -czf music-auto-tag-backup_$(date +%Y%m%d).tar.gz /var/www/music-auto-tag
```

## 故障排查

### 网页端无法访问
1. 检查Nginx状态：`sudo systemctl status nginx`
2. 检查防火墙：`sudo ufw status`
3. 检查端口：`curl http://localhost/api/health`

### 桌面客户端无法连接
1. 确认后端服务已启动：`pm2 status`
2. 检查端口占用：`lsof -i :3000`
3. 查看Electron控制台日志

## 性能优化建议

1. **启用Gzip压缩**：Nginx已配置
2. **静态资源缓存**：已在Nginx配置中设置
3. **使用PM2集群**：可通过PM2利用多核
4. **CDN加速**：将静态资源部署到CDN

## 安全建议

1. 修改数据库默认密码
2. 配置防火墙只开放必要端口
3. 使用HTTPS加密传输
4. 定期更新系统和依赖
5. 配置Nginx防止DDoS攻击