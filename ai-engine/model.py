"""
音乐自动标签系统 - 模型加载模块

功能说明：
- 加载训练好的PyTorch模型
- 定义模型结构
- 提供模型配置信息
"""

import os
import torch
import torch.nn as nn
import torch.nn.functional as F
from torchvision import models, transforms

# 项目根目录
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 模型路径 - 正确指向 models 目录
MODEL_PATH = os.path.join(PROJECT_ROOT, "models", "final_model.pth")

# 层级标签定义（与train.py保持一致）
# Level1: 流派（10个）
LEVEL1 = ["blues", "classical", "country", "disco", "hiphop", "jazz", "metal", "pop", "reggae", "rock"]

# Level2: 细分风格（每个流派3个，共30个）
LEVEL2 = [
    # blues
    "Electric Bules", "Country Blues", "Delta Bules",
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


class AudioStatExpert(nn.Module):
    """音频统计专家模型"""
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
    """视觉分支（弱化分支）"""
    def __init__(self, pretrained=True, output_dim=128):
        super().__init__()
        resnet = models.resnet50(pretrained=pretrained)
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


class MultimodalFusion(nn.Module):
    """门控融合模块"""
    def __init__(self, audio_dim=512, image_dim=128, fusion_dim=512):
        super().__init__()
        self.audio_dim = audio_dim
        self.image_dim = image_dim
        self.gate = nn.Sequential(
            nn.Linear(audio_dim + image_dim, image_dim),
            nn.Sigmoid()
        )
        concat_dim = audio_dim + image_dim
        self.fusion_layer = nn.Sequential(
            nn.Linear(concat_dim, fusion_dim),
            nn.BatchNorm1d(fusion_dim),
            nn.ReLU(),
            nn.Dropout(0.3)
        )
        self.image_scale = 1.0

    def set_image_influence(self, scale):
        self.image_scale = scale

    def forward(self, audio_feat, image_feat):
        concat = torch.cat([audio_feat, image_feat], dim=1)
        gate = self.gate(concat)
        gated_image = gate * image_feat * self.image_scale
        fused_concat = torch.cat([audio_feat, gated_image], dim=1)
        fused = self.fusion_layer(fused_concat)
        return fused


class MultiHeadClassifier(nn.Module):
    """多任务二头分类器"""
    def __init__(self, input_dim=512, num_l1=10, num_l2=30):
        super().__init__()
        self.head_l1 = nn.Linear(input_dim, num_l1)  # 流派10类
        self.head_l2 = nn.Linear(input_dim, num_l2)  # 细分风格30类

    def forward(self, x):
        return {
            "l1": self.head_l1(x),
            "l2": self.head_l2(x)
        }


class MusicTaggingModel(nn.Module):
    """分层多任务多模态音乐标签模型"""
    def __init__(self, config, stat_dim):
        super().__init__()
        self.config = config
        self.audio_stat = AudioStatExpert(
            input_dim=stat_dim,
            hidden_dim=config.stat_embed_dim,
            output_dim=config.stat_embed_dim
        )
        self.image_branch = ImageBranch(
            pretrained=True,
            output_dim=config.image_feature_dim
        )
        self.multimodal_fusion = MultimodalFusion(
            audio_dim=config.stat_embed_dim,
            image_dim=config.image_feature_dim,
            fusion_dim=config.fusion_dim
        )
        self.multimodal_fusion.set_image_influence(config.image_influence)
        self.classifier = MultiHeadClassifier(
            input_dim=config.fusion_dim,
            num_l1=config.num_l1,
            num_l2=config.num_l2
        )

    def set_image_influence(self, scale):
        self.multimodal_fusion.set_image_influence(scale)

    def forward(self, stat_features, image):
        audio_feat = self.audio_stat(stat_features)
        image_feat = self.image_branch(image)
        if self.training and hasattr(self.config, 'modality_dropout_prob'):
            import random
            if random.random() < self.config.modality_dropout_prob:
                image_feat = torch.zeros_like(image_feat)
        fused = self.multimodal_fusion(audio_feat, image_feat)
        outputs = self.classifier(fused)
        return outputs


class ModelConfig:
    """模型配置类"""
    stat_embed_dim = 512
    image_feature_dim = 128
    fusion_dim = 512
    num_l1 = 10   # 流派
    num_l2 = 30   # 细分风格
    image_influence = 0.0
    modality_dropout_prob = 0.0


class MusicModelLoader:
    """模型加载器"""
    _instance = None
    _model = None
    _scaler = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance

    def load_model(self, model_path=None):
        """加载模型"""
        if self._model is not None:
            return self._model

        if model_path is None:
            model_path = MODEL_PATH

        if not os.path.exists(model_path):
            raise FileNotFoundError(f"模型文件不存在: {model_path}")

        checkpoint = torch.load(model_path, map_location='cpu', weights_only=False)

        config = ModelConfig()
        if 'config' in checkpoint:
            config.stat_embed_dim = checkpoint['config'].get('stat_embed_dim', 512)
            config.image_feature_dim = checkpoint['config'].get('image_feature_dim', 128)
            config.fusion_dim = checkpoint['config'].get('fusion_dim', 512)
            config.num_l1 = checkpoint['config'].get('num_l1', 10)
            config.num_l2 = checkpoint['config'].get('num_l2', 30)

        self._model = MusicTaggingModel(config, stat_dim=57)
        self._model.load_state_dict(checkpoint['model_state_dict'])
        self._model.eval()

        if 'image_scale' in checkpoint:
            self._model.set_image_influence(checkpoint['image_scale'])

        return self._model

    @property
    def model(self):
        if self._model is None:
            return self.load_model()
        return self._model


def get_model():
    """获取模型实例"""
    loader = MusicModelLoader()
    return loader.model
