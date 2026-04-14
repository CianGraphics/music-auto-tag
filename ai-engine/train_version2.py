"""
音乐自动标签系统 - 分层多任务多模态模型

功能说明：
- 两层标签体系（Level1=流派 / Level2=细分风格）
- 三头输出（multi-head classification，但只用L1/L2）
- 门控融合（Gated Fusion）
- 图像影响因子可调（image influence control）
- 模态Dropout增强鲁棒性

架构设计：
1. 音频统计专家：CSV预提取特征处理
2. 视觉分支：ResNet50封面特征（弱化分支）
3. 门控融合：音频主导 + 图像加权
4. 二头分类器：Level1(流派) / Level2(细分风格)
"""

import os
import numpy as np
import pandas as pd
import torch
import torch.nn as nn
import torch.nn.functional as F
from torch.utils.data import Dataset, DataLoader
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from torchvision import models, transforms
from PIL import Image
from tqdm import tqdm
import random

# =============================================
# 【NEW】一、两层标签体系定义（从CSV动态构建）
# =============================================

# 【NEW】Level 1: 流派（10个Genre）
LEVEL1 = ["blues", "classical", "country", "disco", "hiphop", "jazz", "metal", "pop", "reggae", "rock"]

# 【NEW】Level 2: 细分风格（每个流派3个，共30个）
# 顺序与LEVEL1对应：[blues的3个, classical的3个, ...]
LEVEL2 = [
    # blues
    "Electric Blues", "Country Blues", "Delta Blues",
    # classical
    "Romantic", "Modern", "Contemporary",
    # country
    "Folk", "Country", "Honky Tonk",
    # disco
    "Funk Disco", "Electronic Disco", "Soul Disco",
    # hiphop
    "Electro Hip Hop", "Rap", "Jazz Hip Hop",
    # jazz
    "Contemporary Jazz", "Avant-garde Jazz", "Bop Jazz",
    # metal
    "Heavy Metal", "Death Metal", "Punk Metal",
    # pop
    "Electronic Pop", "Pop Rap", "Pop Rock",
    # reggae
    "Roots Reggae", "Reggae-Pop", "Reggae",
    # rock
    "Psychedelic Rock", "Blues Rock", "Hard Rock"
]

# 标签到索引映射
L1_TO_IDX = {name: i for i, name in enumerate(LEVEL1)}
L2_TO_IDX = {name: i for i, name in enumerate(LEVEL2)}

# 索引到标签（反向映射）
IDX_TO_L1 = {i: name for name, i in L1_TO_IDX.items()}
IDX_TO_L2 = {i: name for name, i in L2_TO_IDX.items()}

NUM_L1 = len(LEVEL1)   # 10
NUM_L2 = len(LEVEL2)  # 30

# 【NEW】构建 style → (l1_idx, l2_idx) 的映射（从LEVEL2顺序推导）
STYLE_TO_LABELS = {}
for l2_idx, style_name in enumerate(LEVEL2):
    l1_idx = l2_idx // 3  # 每3个style对应一个genre
    STYLE_TO_LABELS[style_name] = (l1_idx, l2_idx)

print(f"\n{'='*50}")
print(f"标签体系加载完成（从CSV的style列去重）")
print(f"Level1 (流派): {NUM_L1} 类")
print(f"Level2 (细分): {NUM_L2} 类")
print(f"{'='*50}\n")

# =============================================
# 【NEW】二、层级标签映射函数（从CSV的style列读取）
# =============================================

def map_style_to_labels(style_label):
    """
    从CSV的style列映射到层级标签

    输入：style标签字符串（如 "Electric Bules", "Country Blues", ...）
    输出：(l1_idx, l2_idx) 元组
          - l1_idx: Level1（流派）索引
          - l2_idx: Level2（细分风格）索引
    """
    style_stripped = style_label.strip()
    result = STYLE_TO_LABELS.get(style_stripped)

    if result is None:
        # 兜底：如果style不在LEVEL2里（理论上不会发生），按文件名推断genre
        print(f"[WARNING] 未知的style: '{style_stripped}'，使用默认标签")
        return (0, 0)  # 默认为第一个

    return result


# =============================================
# 配置参数
# =============================================

class Config:
    """训练配置类"""
    # 路径配置
    data_dir = "data"
    audio_dir = os.path.join(data_dir, "genres_original")
    features_csv = os.path.join(data_dir, "features_30_sec.csv")
    image_dir = os.path.join(data_dir, "images")  # 封面图目录（可选）
    save_dir = "checkpoints"

    # 模型参数
    stat_embed_dim = 512        # 统计特征嵌入维度
    image_feature_dim = 128     # 图像特征维度（降维后）
    fusion_dim = 512            # 融合特征维度

    # 【NEW】两层分类数量（10流派 + 30细分风格）
    num_l1 = NUM_L1  # 10
    num_l2 = NUM_L2  # 30

    # 训练参数
    batch_size = 32
    num_epochs = 50
    learning_rate = 1e-4
    weight_decay = 1e-5

    # 【NEW】图像影响因子（默认0.5，较弱）
    image_influence = 0.0

    # 【NEW】模态Dropout概率
    modality_dropout_prob = 0.3

    # 随机种子
    seed = 42

    # 设备配置
    force_cuda = False
    device = torch.device("cuda" if (force_cuda or torch.cuda.is_available()) else "cpu")


def set_seed(seed):
    """设置随机种子"""
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed(seed)
        torch.cuda.manual_seed_all(seed)


# =============================================
# 【NEW】Dataset类（三层标签）
# =============================================

class MusicFeaturesDataset(Dataset):
    """
    音乐特征数据集（基于预提取的CSV特征）

    【NEW】返回两层标签（从CSV的style列读取）：
    - l1: Level1标签索引（流派）
    - l2: Level2标签索引（细分风格）
    """

    def __init__(self, features_df, scaler=None, image_dir=None):
        """
        初始化数据集

        参数：
        - features_df: 特征DataFrame（必须包含 label 和 style 列）
        - scaler: 特征标准化器（可选）
        - image_dir: 封面图目录（可选）
        """
        self.features_df = features_df
        self.image_dir = image_dir

        # 提取特征列（排除filename, length, label, style）
        self.feature_cols = [col for col in features_df.columns
                            if col not in ['filename', 'length', 'label', 'style']]

        # 保存文件名（用于加载封面图像）
        self.filenames = features_df['filename'].values

        # 【NEW】从CSV的style列读取标签
        self.raw_styles = features_df['style'].values

        # 解析两层标签索引
        self.labels_l1 = []
        self.labels_l2 = []
        for style in self.raw_styles:
            l1, l2 = map_style_to_labels(style)
            self.labels_l1.append(l1)
            self.labels_l2.append(l2)

        # 特征标准化
        if scaler is None:
            self.scaler = StandardScaler()
            self.features = self.scaler.fit_transform(
                features_df[self.feature_cols].values.astype(np.float32)
            )
        else:
            self.scaler = scaler
            self.features = self.scaler.transform(
                features_df[self.feature_cols].values.astype(np.float32)
            )

        # 图像预处理
        self.image_transform = transforms.Compose([
            transforms.Resize(256),
            transforms.CenterCrop(224),
            transforms.ToTensor(),
            transforms.Normalize(mean=[0.485, 0.456, 0.406],
                               std=[0.229, 0.224, 0.225])
        ])

        # 统计特征维度
        self.stat_dim = len(self.feature_cols)

    def __len__(self):
        return len(self.features)

    def _load_image(self, filename):
        """
        加载图像：优先真实图片，fallback占位图
        """
        base_name = os.path.splitext(filename)[0]

        if self.image_dir and os.path.exists(self.image_dir):
            for ext in ['.jpg', '.jpeg', '.png', '.JPG', '.PNG']:
                img_path = os.path.join(self.image_dir, base_name + ext)
                if os.path.exists(img_path):
                    try:
                        return Image.open(img_path).convert('RGB')
                    except:
                        pass

        # 【Fallback】生成占位图像
        return self._generate_placeholder_image(filename)

    def _generate_placeholder_image(self, filename):
        """生成占位图像（基于文件名hash）"""
        hash_val = hash(filename)
        r = (hash_val % 256)
        g = ((hash_val // 256) % 256)
        b = ((hash_val // 65536) % 256)
        img = Image.new('RGB', (256, 256), color=(r, g, b))
        return img

    def __getitem__(self, idx):
        """
        获取单个样本，返回字典格式

        返回：
        {
            "stat": stat_features,
            "image": image,
            "l1": l1_label,      # LongTensor (流派)
            "l2": l2_label       # LongTensor (细分风格)
        }
        """
        # 特征
        stat_features = torch.FloatTensor(self.features[idx])

        # 两层标签（使用LongTensor）
        l1_label = torch.tensor(self.labels_l1[idx], dtype=torch.long)
        l2_label = torch.tensor(self.labels_l2[idx], dtype=torch.long)

        # 加载图像
        image = self._load_image(self.filenames[idx])
        image = self.image_transform(image)

        return {
            "stat": stat_features,
            "image": image,
            "l1": l1_label,
            "l2": l2_label
        }


# =============================================
# 模型定义
# =============================================

class AudioStatExpert(nn.Module):
    """
    音频统计专家模型

    功能：从预提取的统计特征中学习音乐类型
    """

    def __init__(self, input_dim, hidden_dim=512, output_dim=512):
        super().__init__()

        self.network = nn.Sequential(
            nn.Linear(input_dim, hidden_dim),
            nn.BatchNorm1d(hidden_dim),
            nn.ReLU(),
            nn.Dropout(0.3),

            nn.Linear(hidden_dim, hidden_dim),
            nn.BatchNorm1d(hidden_dim),
            nn.ReLU(),
            nn.Dropout(0.3),

            nn.Linear(hidden_dim, output_dim)
        )

    def forward(self, x):
        return self.network(x)


class ImageBranch(nn.Module):
    """
    视觉分支（弱化分支）

    功能：使用ResNet50提取专辑封面图像特征
    """

    def __init__(self, pretrained=True, output_dim=128):
        super().__init__()

        resnet = models.resnet50(pretrained=pretrained)

        # 冻结大部分层
        for param in list(resnet.parameters())[:-20]:
            param.requires_grad = False

        self.features = nn.Sequential(*list(resnet.children())[:-1])

        self.fc = nn.Sequential(
            nn.Linear(2048, 512),
            nn.ReLU(),
            nn.Dropout(0.3),
            nn.Linear(512, output_dim)
        )

    def forward(self, x):
        x = self.features(x)
        x = x.view(x.size(0), -1)
        x = self.fc(x)
        return x


# =============================================
# 【NEW】门控融合模块
# =============================================

class MultimodalFusion(nn.Module):
    """
    【NEW】门控融合模块（Gated Fusion）

    功能：
    1. 门控机制：学习图像特征的重要性权重
    2. 可控影响因子：通过set_image_influence()调节图像强度
    3. 不对称融合：音频主导，图像辅助

    公式：fused = audio_feat + gate * image_feat * scale
    """

    def __init__(self, audio_dim=512, image_dim=128, fusion_dim=512):
        super().__init__()

        self.audio_dim = audio_dim
        self.image_dim = image_dim

        # 【NEW】门控网络
        self.gate = nn.Sequential(
            nn.Linear(audio_dim + image_dim, image_dim),
            nn.Sigmoid()  # 输出0-1之间的权重
        )

        # 【NEW】融合层
        concat_dim = audio_dim + image_dim
        self.fusion_layer = nn.Sequential(
            nn.Linear(concat_dim, fusion_dim),
            nn.BatchNorm1d(fusion_dim),
            nn.ReLU(),
            nn.Dropout(0.3)
        )

        # 【NEW】图像影响因子（可动态调整）
        self.image_scale = 1.0

    def set_image_influence(self, scale):
        """
        【NEW】设置图像影响因子

        参数：
        - scale: 影响强度
          * 0.0 = 完全关闭图像模态
          * 1.0 = 正常影响
          * >1.0 = 强化图像影响
        """
        self.image_scale = scale
        print(f"图像影响因子已设置为: {scale}")

    def forward(self, audio_feat, image_feat):
        """
        门控融合前向传播
        """
        # 拼接用于门控计算
        concat = torch.cat([audio_feat, image_feat], dim=1)

        # 【NEW】计算门控权重
        gate = self.gate(concat)  # (batch, image_dim)

        # 【NEW】应用影响因子
        gated_image = gate * image_feat * self.image_scale

        # 【NEW】不对称融合：音频主导 + 加权图像
        fused_concat = torch.cat([audio_feat, gated_image], dim=1)
        fused = self.fusion_layer(fused_concat)

        return fused


# =============================================
# 【NEW】二头分类器
# =============================================

class MultiHeadClassifier(nn.Module):
    """
    【NEW】多任务二头分类器

    功能：共享特征 → 两个独立分类头
    - L1: 流派分类（10类）
    - L2: 细分风格分类（30类）
    """

    def __init__(self, input_dim=512, num_l1=10, num_l2=30):
        super().__init__()

        # Level 1 分类头（流派）
        self.head_l1 = nn.Linear(input_dim, num_l1)

        # Level 2 分类头（细分风格）
        self.head_l2 = nn.Linear(input_dim, num_l2)

    def forward(self, x):
        """
        返回：
        {
            "l1": logits_l1,   # 流派
            "l2": logits_l2    # 细分风格
        }
        """
        return {
            "l1": self.head_l1(x),
            "l2": self.head_l2(x)
        }


class MusicTaggingModel(nn.Module):
    """
    【NEW】分层多任务多模态音乐标签模型

    功能：整合所有模块进行端到端训练
    架构：
    - 音频统计专家（主模态）
    - 图像分支（弱化）
    - 门控融合 + 可控图像影响
    - 二头分类器（Level1流派 / Level2细分风格）
    - 模态Dropout
    """

    def __init__(self, config, stat_dim):
        super().__init__()

        self.config = config

        # 音频统计专家分支（主模态）
        self.audio_stat = AudioStatExpert(
            input_dim=stat_dim,
            hidden_dim=config.stat_embed_dim,
            output_dim=config.stat_embed_dim
        )

        # 图像分支（弱化）
        self.image_branch = ImageBranch(
            pretrained=True,
            output_dim=config.image_feature_dim
        )

        # 【NEW】门控融合
        self.multimodal_fusion = MultimodalFusion(
            audio_dim=config.stat_embed_dim,
            image_dim=config.image_feature_dim,
            fusion_dim=config.fusion_dim
        )

        # 初始化图像影响因子
        self.multimodal_fusion.set_image_influence(config.image_influence)

        # 【NEW】二头分类器
        self.classifier = MultiHeadClassifier(
            input_dim=config.fusion_dim,
            num_l1=config.num_l1,
            num_l2=config.num_l2
        )

    def set_image_influence(self, scale):
        """设置图像影响因子"""
        self.multimodal_fusion.set_image_influence(scale)

    def forward(self, stat_features, image):
        """
        完整前向传播，返回字典格式

        返回：
        {
            "l1": logits_l1,   # 流派
            "l2": logits_l2    # 细分风格
        }
        """
        # 音频统计专家（主模态）
        audio_feat = self.audio_stat(stat_features)

        # 图像分支
        image_feat = self.image_branch(image)

        # 【NEW】模态Dropout：训练时随机丢弃图像模态
        if self.training and random.random() < self.config.modality_dropout_prob:
            image_feat = torch.zeros_like(image_feat)

        # 【NEW】门控融合
        fused = self.multimodal_fusion(audio_feat, image_feat)

        # 【NEW】二头分类
        outputs = self.classifier(fused)

        return outputs


# =============================================
# 【NEW】评估函数（分层指标）
# =============================================

def compute_hierarchy_accuracy(outputs, targets_l1, targets_l2):
    """
    计算两层分类准确率

    参数：
    - outputs: 模型输出字典 {"l1": ..., "l2": ...}
    - targets_l1: Level1标签
    - targets_l2: Level2标签

    返回：(acc_l1, acc_l2)
    """
    # Level 1 准确率（流派）
    _, pred_l1 = torch.max(outputs["l1"], dim=1)
    acc_l1 = (pred_l1 == targets_l1).float().mean().item()

    # Level 2 准确率（细分风格）
    _, pred_l2 = torch.max(outputs["l2"], dim=1)
    acc_l2 = (pred_l2 == targets_l2).float().mean().item()

    return acc_l1, acc_l2


# =============================================
# 【NEW】训练函数（多任务）
# =============================================

def train_epoch(model, dataloader, criteria, optimizer, device):
    """
    训练一个epoch（双任务）

    损失函数：
    - loss_l1 = CrossEntropyLoss() (流派)
    - loss_l2 = CrossEntropyLoss() (细分风格)
    - loss = loss_l1 + loss_l2
    """
    model.train()
    total_loss = 0

    criterion_l1, criterion_l2 = criteria

    all_acc_l1, all_acc_l2 = [], []

    for batch in tqdm(dataloader, desc="Training"):
        stat_features = batch["stat"].to(device)
        images = batch["image"].to(device)
        labels_l1 = batch["l1"].to(device)
        labels_l2 = batch["l2"].to(device)

        optimizer.zero_grad()

        # 前向传播（返回字典）
        outputs = model(stat_features, images)

        # 多任务损失
        loss_l1 = criterion_l1(outputs["l1"], labels_l1)
        loss_l2 = criterion_l2(outputs["l2"], labels_l2)
        loss = loss_l1 + loss_l2

        # 反向传播
        loss.backward()
        optimizer.step()

        # 统计
        total_loss += loss.item()

        acc_l1, acc_l2 = compute_hierarchy_accuracy(outputs, labels_l1, labels_l2)
        all_acc_l1.append(acc_l1)
        all_acc_l2.append(acc_l2)

    avg_loss = total_loss / len(dataloader)
    avg_acc_l1 = np.mean(all_acc_l1)
    avg_acc_l2 = np.mean(all_acc_l2)

    return avg_loss, avg_acc_l1, avg_acc_l2


def validate(model, dataloader, criteria, device):
    """
    验证模型（双任务）
    """
    model.eval()
    total_loss = 0

    criterion_l1, criterion_l2 = criteria

    all_acc_l1, all_acc_l2 = [], []

    with torch.no_grad():
        for batch in tqdm(dataloader, desc="Validating"):
            stat_features = batch["stat"].to(device)
            images = batch["image"].to(device)
            labels_l1 = batch["l1"].to(device)
            labels_l2 = batch["l2"].to(device)

            # 前向传播
            outputs = model(stat_features, images)

            # 双任务损失
            loss_l1 = criterion_l1(outputs["l1"], labels_l1)
            loss_l2 = criterion_l2(outputs["l2"], labels_l2)
            loss = loss_l1 + loss_l2

            total_loss += loss.item()

            acc_l1, acc_l2 = compute_hierarchy_accuracy(outputs, labels_l1, labels_l2)
            all_acc_l1.append(acc_l1)
            all_acc_l2.append(acc_l2)

    avg_loss = total_loss / len(dataloader)
    avg_acc_l1 = np.mean(all_acc_l1)
    avg_acc_l2 = np.mean(all_acc_l2)

    return avg_loss, avg_acc_l1, avg_acc_l2


def save_checkpoint(model, optimizer, epoch, metrics, path):
    """保存模型检查点"""
    checkpoint = {
        'epoch': epoch,
        'model_state_dict': model.state_dict(),
        'optimizer_state_dict': optimizer.state_dict(),
        'metrics': metrics,
        'image_scale': model.multimodal_fusion.image_scale
    }
    torch.save(checkpoint, path)
    print(f"检查点已保存: {path}")


# =============================================
# 主训练流程
# =============================================

def main():
    """主训练函数"""

    # 设置随机种子
    set_seed(Config.seed)

    # 初始化配置
    config = Config()
    print(f"使用设备: {config.device}")
    print(f"\n{'='*50}")
    print("分层多任务多模态模型")
    print(f"{'='*50}")
    print(f"Level1: {NUM_L1} 类 - {LEVEL1}")
    print(f"Level2: {NUM_L2} 类 - {LEVEL2}")
    print(f"Level3: {NUM_L3} 类 - {LEVEL3}")
    print(f"图像影响因子: {config.image_influence}")
    print(f"模态Dropout概率: {config.modality_dropout_prob}")

    # 创建保存目录
    os.makedirs(config.save_dir, exist_ok=True)

    # 加载数据集
    print("\n加载数据集...")
    features_df = pd.read_csv(config.features_csv)
    print(f"数据集大小: {len(features_df)}")

    # 打印原始标签分布
    print(f"\n原始标签分布:")
    print(features_df['label'].value_counts())

    # 划分训练集和验证集
    train_df, val_df = train_test_split(
        features_df,
        test_size=0.2,
        random_state=config.seed,
        stratify=features_df['label']
    )
    print(f"\n训练集: {len(train_df)}, 验证集: {len(val_df)}")

    # 创建数据集
    train_dataset = MusicFeaturesDataset(train_df, image_dir=config.image_dir)
    val_dataset = MusicFeaturesDataset(val_df, image_dir=config.image_dir,
                                        scaler=train_dataset.scaler)

    # 获取特征维度
    stat_dim = train_dataset.stat_dim
    print(f"统计特征维度: {stat_dim}")

    # 创建数据加载器
    train_loader = DataLoader(
        train_dataset,
        batch_size=config.batch_size,
        shuffle=True,
        num_workers=2,
        pin_memory=True
    )
    val_loader = DataLoader(
        val_dataset,
        batch_size=config.batch_size,
        shuffle=False,
        num_workers=2,
        pin_memory=True
    )

    # 创建模型
    print("\n初始化模型...")
    model = MusicTaggingModel(config, stat_dim).to(config.device)

    # 【NEW】设置图像影响因子
    model.set_image_influence(config.image_influence)

    # 计算模型参数量
    total_params = sum(p.numel() for p in model.parameters())
    trainable_params = sum(p.numel() for p in model.parameters() if p.requires_grad)
    print(f"总参数量: {total_params:,}")
    print(f"可训练参数量: {trainable_params:,}")

    # 【NEW】多任务损失函数
    criterion_l1 = nn.CrossEntropyLoss()
    criterion_l2 = nn.CrossEntropyLoss()
    criterion_l3 = nn.CrossEntropyLoss(ignore_index=-1)  # Level3可能为空
    criteria = (criterion_l1, criterion_l2, criterion_l3)

    optimizer = torch.optim.Adam(
        model.parameters(),
        lr=config.learning_rate,
        weight_decay=config.weight_decay
    )

    # 学习率调度器
    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(
        optimizer, mode='min', factor=0.5, patience=5, verbose=True
    )

    # 训练循环
    print("\n开始训练...")
    best_val_acc_l1 = 0  # L1 流派最佳准确率
    best_val_acc_l2 = 0  # L2 细分最佳准确率

    for epoch in range(config.num_epochs):
        print(f"\n{'='*50}")
        print(f"Epoch {epoch+1}/{config.num_epochs}")
        print(f"图像影响因子: {model.multimodal_fusion.image_scale}")
        print(f"{'='*50}")

        # 训练
        train_loss, train_acc_l1, train_acc_l2 = train_epoch(
            model, train_loader, criteria, optimizer, config.device
        )

        # 验证
        val_loss, val_acc_l1, val_acc_l2 = validate(
            model, val_loader, criteria, config.device
        )

        # 学习率调整
        scheduler.step(val_loss)

        # 打印结果
        print(f"\n训练 - Loss: {train_loss:.4f}, L1(流派): {train_acc_l1:.4f}, L2(细分): {train_acc_l2:.4f}")
        print(f"验证 - Loss: {val_loss:.4f}, L1(流派): {val_acc_l1:.4f}, L2(细分): {val_acc_l2:.4f}")

        # 同时跟踪 L1 流派和 L2 细分的最佳准确率
        if val_acc_l1 > best_val_acc_l1:
            best_val_acc_l1 = val_acc_l1
        if val_acc_l2 > best_val_acc_l2:
            best_val_acc_l2 = val_acc_l2
            metrics = {
                'train_loss': train_loss,
                'train_acc_l1': train_acc_l1,
                'train_acc_l2': train_acc_l2,
                'val_loss': val_loss,
                'val_acc_l1': val_acc_l1,
                'val_acc_l2': val_acc_l2,
            }
            save_path = os.path.join(config.save_dir, "best_model.pth")
            save_checkpoint(model, optimizer, epoch, metrics, save_path)

    print("\n" + "="*50)
    print("训练完成!")
    print(f"最佳验证准确率 (L1流派): {best_val_acc_l1:.4f}")
    print(f"最佳验证准确率 (L2细分): {best_val_acc:.4f}")
    print("="*50)

    # 保存最终模型
    final_path = os.path.join(config.save_dir, "final_model.pth")
    torch.save({
        'model_state_dict': model.state_dict(),
        'image_scale': model.multimodal_fusion.image_scale,
        'config': {
            'stat_embed_dim': config.stat_embed_dim,
            'image_feature_dim': config.image_feature_dim,
            'fusion_dim': config.fusion_dim,
            'num_l1': config.num_l1,
            'num_l2': config.num_l2,
        },
        'level_names': {
            'l1': LEVEL1,
            'l2': LEVEL2,
        }
    }, final_path)
    print(f"最终模型已保存: {final_path}")

    # 使用示例
    print("\n" + "="*50)
    print("【使用示例】")
    print("="*50)
    print("""
# 1. 加载模型后控制图像影响：
model.set_image_influence(0.0)   # 完全关闭图像
model.set_image_influence(0.5)   # 减半影响
model.set_image_influence(1.0)   # 恢复正常

# 2. 对比实验（重要）：
model.set_image_influence(0.0)   # 仅音频
model.set_image_influence(0.5)   # 音频 + 50%图像
model.set_image_influence(1.0)   # 音频 + 100%图像

# 3. 推理时设置：
with torch.no_grad():
    outputs = model(features, image)
    pred_l1 = outputs["l1"].argmax(dim=1)  # 流派预测
    pred_l2 = outputs["l2"].argmax(dim=1)  # 细分风格预测

    # 转换为标签名
    l1_name = LEVEL1[pred_l1.item()]   # e.g. "rock"
    l2_name = LEVEL2[pred_l2.item()]  # e.g. "Hard Rock"
""")


if __name__ == "__main__":
    main()
