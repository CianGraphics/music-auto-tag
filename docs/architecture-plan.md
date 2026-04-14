# 音乐流派分类项目 - 前端本地推理架构

## 任务概述

**目标**：将现有的后端AI推理架构改为**前端本地推理架构**

```
传统方案（当前）：
前端 ──► 后端 AI 引擎 ──► GPU服务器
        需要GPU，成本高

新方案：
前端 ──► 本地 AI 模型（TensorFlow.js）──► 后端API（仅存储元数据）
        无需GPU，用户隐私保护
```

---

## 核心参考：WuTools 的实现方案

### 技术栈

| 项目 | 技术 |
|------|------|
| 模型 | CNN（卷积神经网络） |
| 训练数据 | Discogs 音乐数据库（200万+ 歌曲） |
| 特征提取 | Mel-Spectrogram（梅尔频谱图） |
| 前端推理 | TensorFlow.js |
| 模型大小 | ~50MB |
| 模型缓存 | 本地浏览器（IndexedDB/localStorage） |
| 音频处理 | 只分析中间 60 秒 |

### 模型架构

```
输入：音频文件（MP3/WAV/FLAC...）
  ↓
1. 提取中间 60 秒（避免前奏/尾声干扰）
  ↓
2. 计算 Mel-Spectrogram（128 mel bins）
  ↓
3. CNN 处理（2D 卷积）
  ↓
4. 输出：14 个主要流派 + 400+ 细分风格（概率分布）
```

### 输出格式

```javascript
// 不是单一标签，而是概率分布
{
    "genre": "Electronic",
    "genre_confidence": 0.75,
    "styles": [
        { "name": "House", "confidence": 0.60 },
        { "name": "Deep House", "confidence": 0.45 },
        { "name": "Techno", "confidence": 0.20 }
    ]
}
```

---

## 需求清单

### 1. 模型导出（ai-engine）

**文件**：`ai-engine/export.py`（新建）

```python
# 需要实现的功能：

def export_model_for_tensorflowjs(model, output_path):
    """
    将 PyTorch/Keras 模型导出为 TensorFlow.js 格式
    - 输出 model.json 和权重分片文件
    - 放在 public/models/ 目录
    """
    pass

def export_coreml_model(model, output_path):
    """
    可选：导出 CoreML 格式（macOS 原生加速）
    """
    pass
```

### 2. 音频处理（前端）

**文件**：`frontend/src/utils/AudioProcessor.js`（新建）

```javascript
// 需要实现的功能：

class AudioProcessor {
    
    // 1. 读取音频文件
    async loadAudioFile(file) {
        // 支持 MP3, WAV, FLAC, OGG, AAC, M4A
        // 返回 AudioBuffer
    }
    
    // 2. 提取中间 60 秒
    extractMiddleSegment(audioBuffer, duration = 60) {
        // 返回中间片段
    }
    
    // 3. 提取 Mel-Spectrogram
    extractMelSpectrogram(audioBuffer) {
        // 128 mel bins
        // 返回 Float32Array 或 ImageData
        // 用于 CNN 输入
    }
}
```

### 3. AI 推理（前端）

**文件**：`frontend/src/utils/GenreClassifier.js`（新建）

```javascript
// 需要实现的功能：

class GenreClassifier {
    
    // 1. 加载模型
    async load() {
        // 检查本地缓存
        // 如无，下载模型（约 50MB）
        // 显示下载进度
        // 加载到 TensorFlow.js
    }
    
    // 2. 版本检查
    async checkForUpdates() {
        // 调用后端 API 获取最新版本号
        // 比较本地版本，决定是否更新
    }
    
    // 3. 推理
    async classify(audioBuffer) {
        // Mel-Spectrogram 提取
        // 转换为模型输入格式
        // TensorFlow.js 推理
        // 解析输出（概率分布）
        // 返回 { genre, styles[] }
    }
    
    // 4. 批量推理
    async batchClassify(fileList) {
        // 遍历处理多个文件
        // 支持进度回调
    }
}
```

### 4. 模型下载管理（前端）

**文件**：`frontend/src/utils/ModelManager.js`（新建）

```javascript
// 需要实现的功能：

class ModelManager {
    
    // 1. 获取模型信息
    async getModelInfo() {
        // GET /api/model/info
        // 返回 { version, url, size, hash }
    }
    
    // 2. 下载模型
    async downloadModel(onProgress) {
        // 显示进度条
        // 下载 ZIP
        // 校验 hash
        // 解压到本地存储
    }
    
    // 3. 模型缓存位置
    getStorageLocation() {
        // IndexedDB 或 localStorage
        // Electron: 使用 app.getPath('userData')
    }
}
```

### 5. 后端 API（简化）

**文件**：`backend/routes/api.js`（修改）

```javascript
// 新增接口：

// 获取模型信息
router.get('/model/info', (req, res) => {
    res.json({
        version: '1.0.0',
        url: 'https://your-cdn.com/models/genre_classifier_v1.zip',
        size: 52428800,  // 50MB
        hash: 'sha256:abc123...'
    });
});

// 已有接口保留：
// POST /results    - 保存分类结果
// GET  /library    - 获取用户曲库
```

### 6. 模型训练（可选优化）

**文件**：`ai-engine/train.py`（修改）

```python
# 添加 Mel-Spectrogram 特征分支

def extract_mel_spectrogram(audio, sr=22050):
    """提取 Mel-Spectrogram（WuTools 同款）"""
    # n_mels=128
    # 返回 dB 刻度
    # 截取中间 60 秒
    pass

# 修改模型架构支持 Mel-Spectrogram
class SpectrogramCNN(nn.Module):
    """CNN 处理 Mel-Spectrogram 图像"""
    pass
```

---

## 文件结构

```
music-auto-tag/
│
├── ai-engine/                          # 模型训练（本地）
│   ├── train.py                        # [已有] 训练脚本
│   ├── export.py                       # [新建] 导出 TensorFlow.js 模型
│   └── web_model/                      # [输出] 导出的模型
│       ├── model.json
│       └── group1-shard*.bin
│
├── backend/                            # 后端（仅 API）
│   ├── routes/
│   │   └── api.js                      # [修改] 添加 /model/info
│   └── services/
│       └── netease.js                  # [已有] 网易云 API
│
└── frontend/                           # Electron/Tauri 应用
    ├── src/
    │   ├── utils/
    │   │   ├── AudioProcessor.js       # [新建] 音频处理
    │   │   ├── GenreClassifier.js      # [新建] AI 推理
    │   │   └── ModelManager.js         # [新建] 模型下载
    │   ├── pages/
    │   │   ├── HomePage.jsx           # [已有] 主页
    │   │   └── AnalysisPage.jsx        # [已有] 分析页
    │   └── api.jsx                     # [已有] API 调用
    └── public/
        └── models/                      # 模型下载目录
```

---

## 关键约束

### 必须

- 模型约 50MB，首次使用时下载
- 音频处理在本地，保护用户隐私
- 后端不进行任何 AI 推理
- 支持主流音频格式（MP3, WAV, FLAC, OGG, AAC, M4A）
- 中间 60 秒音频用于分析

### 推荐

- 概率分布输出（非单一标签）
- Top-3 推荐
- 下载进度显示
- 模型版本管理
- 离线缓存

---

## 实现顺序建议

```
Phase 1: 模型导出
├─ 1.1 修改 train.py 添加 Mel-Spectrogram 支持
├─ 1.2 创建 export.py 导出 TensorFlow.js 模型
└─ 1.3 测试模型效果

Phase 2: 前端推理
├─ 2.1 创建 AudioProcessor.js（音频处理）
├─ 2.2 创建 GenreClassifier.js（模型加载+推理）
├─ 2.3 创建 ModelManager.js（下载管理）
└─ 2.4 集成到现有页面

Phase 3: 后端适配
├─ 3.1 添加 /api/model/info 接口
└─ 3.2 简化后端（移除 AI 推理依赖）

Phase 4: 打包发布
├─ 4.1 Electron/Tauri 集成
└─ 4.2 模型 CDN 部署
```

---

## 参考资料

- WuTools: https://wutools.com/audio/music-genre-classifier
- TensorFlow.js: https://www.tensorflow.org/js
- Mel-Spectrogram: librosa 文档
- GTZAN 数据集: https://www.kaggle.com/datasets/andradaolteanu/gtzan-dataset-music-genre-classification

---

## 详细技术实现参考

### Mel-Spectrogram 提取（Python）

```python
import librosa
import numpy as np

def extract_mel_spectrogram(audio, sr=22050, duration=60):
    """
    WuTools 同款特征提取
    """
    # 截取中间片段
    total_duration = len(audio) / sr
    if total_duration > duration:
        start_time = (total_duration - duration) / 2
        start_sample = int(start_time * sr)
        end_sample = start_sample + int(duration * sr)
        audio = audio[start_sample:end_sample]
    
    # 梅尔频谱图
    mel_spec = librosa.feature.melspectrogram(
        y=audio,
        sr=sr,
        n_mels=128,        # 128 个梅尔带
        hop_length=512,   # 帧移
        n_fft=2048         # FFT 点数
    )
    
    # 转为 dB 刻度
    mel_spec_db = librosa.power_to_db(mel_spec, ref=np.max)
    
    return mel_spec_db  # (128, T)
```

### CNN 模型架构（参考）

```python
import torch
import torch.nn as nn

class SpectrogramCNN(nn.Module):
    """
    CNN 处理 Mel-Spectrogram
    将 2D 频谱图转为特征向量
    """
    
    def __init__(self, num_classes):
        super().__init__()
        
        # 卷积层
        self.conv_layers = nn.Sequential(
            # Conv1: (128, T) -> (64, T/2)
            nn.Conv2d(1, 32, kernel_size=3, padding=1),
            nn.BatchNorm2d(32),
            nn.ReLU(),
            nn.MaxPool2d(2),
            
            # Conv2: (64, T/2) -> (32, T/4)
            nn.Conv2d(32, 64, kernel_size=3, padding=1),
            nn.BatchNorm2d(64),
            nn.ReLU(),
            nn.MaxPool2d(2),
            
            # Conv3: (32, T/4) -> (16, T/8)
            nn.Conv2d(64, 128, kernel_size=3, padding=1),
            nn.BatchNorm2d(128),
            nn.ReLU(),
            nn.MaxPool2d(2),
            
            # Conv4: (16, T/8) -> (8, T/16)
            nn.Conv2d(128, 256, kernel_size=3, padding=1),
            nn.BatchNorm2d(256),
            nn.ReLU(),
            nn.AdaptiveAvgPool2d((1, 1)),  # 任意长度 -> 1
        )
        
        # 全连接层
        self.fc = nn.Linear(256, 512)
        
        # 分类头
        self.classifier = nn.Linear(512, num_classes)
    
    def forward(self, mel_spec):
        """
        mel_spec: (batch, 1, 128, T)  梅尔频谱图
        """
        x = self.conv_layers(mel_spec)  # (batch, 256, 1, 1)
        x = x.view(x.size(0), -1)       # (batch, 256)
        x = self.fc(x)                 # (batch, 512)
        x = self.classifier(x)          # (batch, num_classes)
        return x
```

### TensorFlow.js 模型导出

```python
# 使用 Keras 导出
import tensorflow as tf

# 1. 训练完成后保存为 Keras 格式
model.save('genre_classifier.h5')

# 2. 终端执行转换命令
# tensorflowjs_converter --input_format=keras genre_classifier.h5 ./web_model/

# 3. 输出目录结构
# web_model/
#   ├── model.json          # 模型结构
#   ├── group1-shard1of5.bin # 权重分片
#   ├── group1-shard2of5.bin
#   └── group1-shard3of5.bin
```

### 前端 Mel-Spectrogram 提取

```javascript
// 使用 Web Audio API + 自定义计算
class AudioProcessor {
    
    async extractMelSpectrogram(audioBuffer, numMelBins = 128) {
        const audioContext = new AudioContext();
        const audioData = audioBuffer.getChannelData(0);
        
        // 提取中间 60 秒
        const sampleRate = audioBuffer.sampleRate;
        const middle60 = this.extractMiddleSegment(audioData, sampleRate, 60);
        
        // 计算 Mel-Spectrogram（简化版）
        // 完整实现建议使用 audiowaveform 或 Tone.js
        
        // 返回用于 CNN 输入的格式
        return melSpectrogram;  // shape: [1, 128, T]
    }
    
    extractMiddleSegment(audioData, sampleRate, duration) {
        const totalSamples = audioData.length;
        const durationSamples = duration * sampleRate;
        
        if (totalSamples <= durationSamples) {
            return audioData;
        }
        
        const start = Math.floor((totalSamples - durationSamples) / 2);
        const end = start + durationSamples;
        
        return audioData.slice(start, end);
    }
}
```

### 模型下载管理

```javascript
class ModelManager {
    static MODEL_VERSION = '1.0.0';
    static MODEL_URL = 'https://your-cdn.com/models/genre_classifier_v1.zip';
    
    async checkAndDownload(onProgress) {
        const storedVersion = localStorage.getItem('model_version');
        
        if (storedVersion !== ModelManager.MODEL_VERSION) {
            console.log('📥 下载新版本 AI 模型...');
            await this.downloadModel(onProgress);
            localStorage.setItem('model_version', ModelManager.MODEL_VERSION);
        }
    }
    
    async downloadModel(onProgress) {
        const response = await fetch(ModelManager.MODEL_URL, {
            onDownloadProgress: (e) => {
                const percent = (e.loaded / e.total * 100).toFixed(0);
                onProgress && onProgress(percent);
            }
        });
        
        const blob = await response.blob();
        await this.extractAndStore(blob);
    }
    
    async extractAndStore(blob) {
        // 解压 ZIP 并存储到 IndexedDB
        // 使用 jszip 库
    }
}
```

### GenreClassifier 完整示例

```javascript
import * as tf from '@tensorflow/tfjs';
import { AudioProcessor } from './AudioProcessor';
import { ModelManager } from './ModelManager';

class GenreClassifier {
    constructor() {
        this.model = null;
        this.modelUrl = '/models/genre_classifier';
        this.loaded = false;
        this.audioProcessor = new AudioProcessor();
        this.modelManager = new ModelManager();
    }

    async initialize(onProgress) {
        // 1. 检查并下载模型
        await this.modelManager.checkAndDownload(onProgress);
        
        // 2. 加载模型
        await this.load();
    }

    async load() {
        if (this.loaded) return;
        
        this.model = await tf.loadLayersModel(this.modelUrl + '/model.json');
        
        // 预热
        const dummyInput = tf.zeros([1, 1, 128, 258]);
        this.model.predict(dummyInput);
        dummyInput.dispose();
        
        this.loaded = true;
        console.log('✅ AI 模型加载完成');
    }

    async classify(audioBuffer) {
        if (!this.loaded) {
            throw new Error('模型未加载');
        }
        
        // 1. 提取 Mel-Spectrogram
        const melSpec = await this.audioProcessor.extractMelSpectrogram(audioBuffer);
        
        // 2. 转为 tensor
        const input = tf.tensor4d(melSpec, [1, 1, 128, melSpec.length / 128]);
        
        // 3. 推理
        const predictions = this.model.predict(input);
        
        // 4. 解析结果
        const results = this.parseResults(await predictions.array());
        
        // 清理
        input.dispose();
        predictions.dispose();
        
        return results;
    }

    parseResults(probabilities) {
        // 返回概率最高的几个流派
        const genres = ['Blues', 'Classical', 'Electronic', 'Folk', 'Hip Hop', 
                       'Jazz', 'Latin', 'Pop', 'R&B', 'Reggae', 'Rock'];
        
        const withProb = probabilities[0].map((p, i) => ({ 
            genre: genres[i], 
            confidence: p 
        }));
        
        withProb.sort((a, b) => b.confidence - a.confidence);
        
        return {
            primary: withProb[0],
            top3: withProb.slice(0, 3),
            all: withProb
        };
    }
}

export const classifier = new GenreClassifier();
```

---

## 歌单分析功能 (2026-04-10)

### 功能概述

新增**网易云歌单分析**功能，支持通过歌单ID获取歌曲列表并分析每首歌曲的曲风信息。

### 核心特性

1. **歌单加载**：通过网易云歌单ID获取歌单内所有歌曲
2. **批量分析**：逐一对每首歌调用曲风分析API
3. **实时进度**：显示分析进度条和已分析歌曲数量
4. **多维筛选**：支持曲风、业务标签、语种、BPM范围等多条件筛选
5. **即时反馈**：每首歌分析完成后立即更新界面显示

### 数据来源

- 歌单歌曲列表：`https://wyy.jrenc.com/playlist/track/all?id={歌单ID}`
- 歌曲曲风信息：`https://wyy.jrenc.com/song/wiki/summary?id={歌曲ID}`

### 返回数据字段

| 字段 | 说明 | 示例 |
|------|------|------|
| songTag | 曲风标签 | ["流行", "摇滚"] |
| songBizTag | 业务标签 | ["治愈", "安静"] |
| language | 语种 | ["华语", "日语"] |
| bpm | 节奏数值 | 120 |

### 文件变更

| 文件路径 | 变更类型 | 说明 |
|----------|----------|------|
| `frontend/src/context/SongsContext.jsx` | 新增 | 全局状态管理 |
| `frontend/src/pages/PlaylistAnalysisPage.jsx` | 新增 | 歌单分析页面组件 |
| `frontend/src/api.jsx` | 修改 | 添加歌单相关API函数 |
| `backend/routes/music.js` | 修改 | 添加歌单路由端点 |
| `backend/services/netease.js` | 修改 | 添加歌单服务方法 |
| `frontend/src/App.jsx` | 修改 | 添加导航栏入口 |
| `frontend/src/style.css` | 修改 | 添加页面样式 |
| `frontend/src/assets/歌单分析.svg` | 新增 | 导航栏图标 |

### API接口

#### 获取歌单歌曲
```
GET /api/music/playlist?action=tracks&id={歌单ID}
```

#### 获取歌曲曲风
```
GET /api/music/playlist?action=genre&id={歌曲ID}
```

### 页面布局

```
┌─────────────────────────────────────────────────────────┐
│  网易云歌单分析                                          │
├─────────────────────────┬───────────────────────────────┤
│  输入歌单ID              │  筛选条件                      │
│  [____________] [加载]   │  曲风: [流行] [摇滚] [电子]    │
├─────────────────────────┤  标签: [治愈] [安静] [动感]    │
│  歌单信息卡片             │  语种: [华语] [日语] [英语]    │
│  封面 | 歌单名            │  BPM: [60 ──── 180]          │
│  创建者 | 歌曲数           ├───────────────────────────────┤
├─────────────────────────┤  歌曲详情                      │
│  歌曲列表                │  ┌─────┬───────────────┐     │
│  封面 | 名称 | 标签       │  │封面 │ 歌曲名称       │     │
│  [▶] 歌曲1 | 艺术家 | ..  │  │     │ 艺术家         │     │
│  [▶] 歌曲2 | 艺术家 | ..  │  └─────┴───────────────┘     │
│  [▶] 歌曲3 | 艺术家 | ..  │  曲风: [流行] [摇滚]          │
│  ...                     │  标签: [治愈] [安静]          │
│                         │  语种: [华语]                 │
│  [分析曲风]              │  BPM: 120                    │
└─────────────────────────┴───────────────────────────────┘
```

### 使用说明

1. 在左侧导航栏点击"歌单分析"
2. 输入网易云歌单ID（可从歌单URL中获取，如 `https://music.163.com/#/playlist?id=123456` 中的 `123456`）
3. 点击"加载歌单"获取歌曲列表
4. 点击"分析曲风"开始批量分析
5. 等待分析完成后，可通过筛选条件筛选歌曲
6. 点击歌曲可查看详细信息
