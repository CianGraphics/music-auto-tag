# 音乐自动标签系统

基于AI技术的音乐类型自动识别系统，采用前后端分离架构。支持三层音乐分类：Level1（经典/非经典）、Level2（9种音乐类型）、Level3（11种细分类型）。

## 项目结构

```
music-auto-tag/
├── frontend/          # 前端 React 应用
│   ├── src/          # 源代码
│   │   ├── App.jsx   # 主应用组件
│   │   ├── api.jsx   # API请求封装
│   │   └── style.css # 样式文件
│   └── package.json  # 前端依赖
├── backend/          # 后端 Node.js 服务
│   ├── routes/       # 路由层
│   │   └── music.js  # 音乐相关路由
│   ├── services/     # 服务层
│   │   └── netease.js # 网易云音乐API服务
│   ├── utils/        # 工具函数
│   │   └── request.js # HTTP请求封装
│   └── server.js     # 服务器入口
├── ai-engine/        # AI分析引擎
│   ├── app.py        # FastAPI 服务入口
│   ├── infer.py      # 推理流程
│   ├── feature.py    # 特征提取
│   ├── model.py      # 模型加载
│   ├── train.py      # 模型训练脚本
│   └── final_model.pth # 训练好的模型
└── data/            # 数据目录
    ├── genres_original/ # GTZAN数据集音频
    ├── features_30_sec.csv # 预提取的特征
    └── cache/        # 缓存目录
```

## 功能特性

1. **网易云歌曲搜索** - 搜索并获取歌曲信息
2. **获取歌曲音频和封面** - 获取歌曲播放链接和封面图
3. **本地音频上传** - 上传本地音频文件进行分析
4. **AI音乐类型分析** - 基于深度学习模型进行音乐分类
5. **三层标签结果** - 返回完整的分层标签结果

### 音乐分类体系

- **Level 1**: Classic / Non_classic
- **Level 2**: Symphony, Opera, Solo, Chamber, Pop, Dance_and_house, Indie, Soul_or_RnB, Rock
- **Level 3**: Pop_vocal_ballad, Adult_contemporary, Teen_pop, Contemporary_dance_pop, Dance_pop, Classic_indie_pop, Chamber_cabaret_and_art_pop, Adult_alternative_rock, Uplifting_anthemic_rock, Soft_rock, Acoustic_pop

## 安装与运行

### 1. 安装后端依赖

```bash
cd backend
npm install
```

### 2. 启动后端服务

```bash
npm start
# 或开发模式
npm run dev
# 服务运行在 http://localhost:3000
```

### 3. 安装前端依赖

```bash
cd frontend
npm install
```

### 4. 启动前端服务

```bash
npm run dev
# 服务运行在 http://localhost:5173
```

### 5. 启动AI服务（推荐）

```bash
cd ai-engine

# 先安装Python依赖
pip install -r requirements.txt

# 启动服务
python app.py
# 服务运行在 http://localhost:8000
```

## API接口

| 接口 | 方法 | 描述 |
|------|------|------|
| `/api/music/search` | GET | 搜索歌曲 |
| `/api/music/detail` | GET | 获取歌曲详情 |
| `/api/music/upload` | POST | 上传音频文件 |
| `/api/music/analyze` | POST | AI分析音乐类型 |

### AI服务接口

| 接口 | 方法 | 描述 |
|------|------|------|
| `/health` | GET | 健康检查 |
| `/analyze/upload` | POST | 上传音频并分析 |
| `/analyze` | POST | 使用文件路径分析 |
| `/labels` | GET | 获取所有标签定义 |

## 技术栈

- **前端**: React 18 + Vite
- **后端**: Node.js + Express
- **AI引擎**: Python 3.8+ + FastAPI + PyTorch + Librosa
- **模型**: 分层多任务多模态深度学习模型
- **样式**: 仿网易云音乐风格（白 + 红）

## 数据说明

- 使用GTZAN数据集进行训练
- 预提取特征存储在 `data/features_30_sec.csv`
- 支持10种音乐类型：blues, classical, country, disco, hiphop, jazz, metal, pop, reggae, rock

## 注意事项

1. **网易云音乐API** - 可能存在跨域限制或接口变动
2. **AI服务** - 需要安装Python依赖才能正常运行
3. **模型加载** - 首次运行需要下载预训练权重
4. **音频格式** - 支持 mp3, wav, flac, m4a, ogg, aac 格式

## 许可证

MIT License
