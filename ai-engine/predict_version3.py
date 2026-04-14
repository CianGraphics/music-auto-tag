"""
音乐自动标签系统 - 预测模块 (Version 3)

功能说明：
- 自包含预测脚本（包含模型定义、特征提取、预测逻辑）
- 基于 train_version3.py 的分层多任务多模态模型
- 两层标签体系（Level1=流派 / Level2=细分风格）
- 特征维度：57（与 GTZAN features_30_sec.csv 一致）

使用方法：
    python predict_version3.py <音频文件路径> [--model <模型路径>]
"""

import os
import sys
import random
import torch
import torch.nn as nn
import numpy as np
import pandas as pd
import json
import pickle
from torchvision import models, transforms
from sklearn.preprocessing import StandardScaler

# 导入特征提取模块（与 CSV 特征一致，57维）
from feature import extract_audio_features

# =============================================
# 一、标签体系定义（与 train_version3.py 保持一致）
# =============================================

# Level1 到 Level2 的索引映射（每3个风格对应一个流派）
L1_TO_L2_RANGE = {
    0: (0, 3),    # blues -> Electric Blues, Country Blues, Delta Blues
    1: (3, 6),    # classical -> Romantic, Modern, Contemporary
    2: (6, 9),    # country -> Folk, Country, Honky Tonk
    3: (9, 12),   # disco -> Funk Disco, Electronic Disco, Soul Disco
    4: (12, 15),  # hiphop -> Electro Hip Hop, Rap, Jazz Hip Hop
    5: (15, 18),  # jazz -> Contemporary Jazz, Avant-garde Jazz, Bop Jazz
    6: (18, 21),  # metal -> Heavy Metal, Death Metal, Punk Metal
    7: (21, 24),  # pop -> Electronic Pop, Pop Rap, Pop Rock
    8: (24, 27),  # reggae -> Roots Reggae, Reggae-Pop, Reggae
    9: (27, 30),  # rock -> Psychedelic Rock, Blues Rock, Hard Rock
}

LEVEL1 = ["blues", "classical", "country", "disco", "hiphop", "jazz", "metal", "pop", "reggae", "rock"]

LEVEL2 = [
    "Electric Blues", "Country Blues", "Delta Blues",
    "Romantic", "Modern", "Contemporary",
    "Folk", "Country", "Honky Tonk",
    "Funk Disco", "Electronic Disco", "Soul Disco",
    "Electro Hip Hop", "Rap", "Jazz Hip Hop",
    "Contemporary Jazz", "Avant-garde Jazz", "Bop Jazz",
    "Heavy Metal", "Death Metal", "Punk Metal",
    "Electronic Pop", "Pop Rap", "Pop Rock",
    "Roots Reggae", "Reggae-Pop", "Reggae",
    "Psychedelic Rock", "Blues Rock", "Hard Rock"
]

NUM_L1 = len(LEVEL1)   # 10
NUM_L2 = len(LEVEL2)  # 30

# 特征维度（与 CSV 一致）
STAT_DIM = 57

# =============================================
# 二、模型定义（与 train_version3.py 保持一致）
# =============================================

class AudioStatExpert(nn.Module):
    """音频统计专家模型"""

    def __init__(self, input_dim=57, hidden_dim=512, output_dim=512):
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

        self.head_l1 = nn.Linear(input_dim, num_l1)
        self.head_l2 = nn.Linear(input_dim, num_l2)

    def forward(self, x):
        return {
            "l1": self.head_l1(x),
            "l2": self.head_l2(x)
        }


class MusicTaggingModel(nn.Module):
    """分层多任务多模态音乐标签模型"""

    def __init__(self, stat_dim=57, stat_embed_dim=512, image_feature_dim=128, fusion_dim=512,
                 num_l1=10, num_l2=30, image_influence=0.0, modality_dropout_prob=0.0):
        super().__init__()

        self.audio_stat = AudioStatExpert(
            input_dim=stat_dim,
            hidden_dim=stat_embed_dim,
            output_dim=stat_embed_dim
        )

        self.image_branch = ImageBranch(
            pretrained=True,
            output_dim=image_feature_dim
        )

        self.multimodal_fusion = MultimodalFusion(
            audio_dim=stat_embed_dim,
            image_dim=image_feature_dim,
            fusion_dim=fusion_dim
        )

        self.multimodal_fusion.set_image_influence(image_influence)

        self.classifier = MultiHeadClassifier(
            input_dim=fusion_dim,
            num_l1=num_l1,
            num_l2=num_l2
        )

        # 模态Dropout概率（推理时为0）
        self.modality_dropout_prob = modality_dropout_prob

    def set_image_influence(self, scale):
        self.multimodal_fusion.set_image_influence(scale)

    def forward(self, stat_features, image):
        audio_feat = self.audio_stat(stat_features)
        image_feat = self.image_branch(image)

        # 模态Dropout：训练时随机丢弃图像模态
        if self.training and self.modality_dropout_prob > 0 and random.random() < self.modality_dropout_prob:
            image_feat = torch.zeros_like(image_feat)

        fused = self.multimodal_fusion(audio_feat, image_feat)
        outputs = self.classifier(fused)
        return outputs


# =============================================
# 三、模型加载
# =============================================

def load_model(model_path=None, device=None, image_influence=0.0):
    """
    加载训练好的模型

    参数：
    - model_path: 模型文件路径（默认为 checkpoints/final_model.pth）
    - device: 计算设备
    - image_influence: 图像影响因子（默认0.0，关闭图像模态）

    返回：
    - MusicTaggingModel: 加载好的模型
    """
    if device is None:
        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    # 确定模型路径
    if model_path is None:
        script_dir = os.path.dirname(os.path.abspath(__file__))
        project_dir = os.path.dirname(script_dir)
        model_path = os.path.join(project_dir, "models", "final_model.pth")

    # 创建模型（特征维度固定为57）
    model = MusicTaggingModel(
        stat_dim=STAT_DIM,
        stat_embed_dim=512,
        image_feature_dim=128,
        fusion_dim=512,
        num_l1=NUM_L1,
        num_l2=NUM_L2,
        image_influence=image_influence
    )

    # 加载权重
    if os.path.exists(model_path):
        print(f"加载模型: {model_path}")
        checkpoint = torch.load(model_path, map_location=device, weights_only=False)

        # 尝试不同的权重格式
        if 'model_state_dict' in checkpoint:
            model.load_state_dict(checkpoint['model_state_dict'])
        else:
            model.load_state_dict(checkpoint)

        if 'image_scale' in checkpoint:
            model.set_image_influence(checkpoint['image_scale'])
            print(f"图像影响因子: {checkpoint['image_scale']}")
    else:
        print(f"警告: 模型文件不存在 ({model_path})，使用随机初始化的模型")

    model.to(device)
    model.eval()

    return model


# =============================================
# 四、特征标准化
# =============================================

def load_scaler(csv_path=None):
    """
    加载特征标准化器

    参数：
    - csv_path: CSV文件路径（用于拟合scaler）

    返回：
    - StandardScaler: 标准化器
    """
    # 首先尝试从 pkl 文件加载
    script_dir = os.path.dirname(os.path.abspath(__file__))
    project_dir = os.path.dirname(script_dir)
    pkl_path = os.path.join(project_dir, "models", "scaler.pkl")

    if os.path.exists(pkl_path):
        print(f"从 pkl 文件加载标准化器: {pkl_path}")
        with open(pkl_path, 'rb') as f:
            scaler = pickle.load(f)
        print("  标准化器加载成功")
        return scaler

    # 如果 pkl 不存在，从 CSV 拟合
    scaler = StandardScaler()
    if csv_path and os.path.exists(csv_path):
        print(f"从 CSV 加载标准化器: {csv_path}")
        df = pd.read_csv(csv_path)
        feature_cols = [col for col in df.columns
                      if col not in ['filename', 'length', 'label', 'style']]
        X = df[feature_cols].values.astype(np.float32)
        scaler.fit(X)
        print(f"  特征维度: {len(feature_cols)}")
        print(f"  样本数量: {len(df)}")
    else:
        print("警告: 未找到 CSV 文件，使用未训练的标准化器")

    return scaler


# =============================================
# 五、预测器类
# =============================================

class Predictor:
    """
    音乐标签预测器

    功能：
    - 加载模型
    - 提取音频特征（57维，与 CSV 一致）
    - 标准化特征
    - 执行预测
    - 返回分层标签结果
    """

    _instance = None
    _model = None
    _scaler = None
    _device = None

    def __new__(cls, model_path=None, image_influence=0.0):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance

    def __init__(self, model_path=None, image_influence=0.0):
        """
        初始化预测器

        参数：
        - model_path: 模型文件路径
        - image_influence: 图像影响因子
        """
        if self._model is not None:
            return

        print("=" * 60)
        print("初始化预测器 (Version 3)")
        print("=" * 60)

        # 设备
        self._device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        print(f"使用设备: {self._device}")

        # 加载模型
        self._model = load_model(
            model_path=model_path,
            device=self._device,
            image_influence=image_influence
        )

        # 加载标准化器（优先从 pkl 加载，否则从 CSV 拟合）
        self._scaler = load_scaler(csv_path=None)
        print("标准化器加载完成")

        # 图像变换
        self._image_transform = transforms.Compose([
            transforms.Resize(256),
            transforms.CenterCrop(224),
            transforms.ToTensor(),
            transforms.Normalize(mean=[0.485, 0.456, 0.406],
                               std=[0.229, 0.224, 0.225])
        ])

        print("=" * 60)

    def set_image_influence(self, scale):
        """设置图像影响因子"""
        if self._model:
            self._model.set_image_influence(scale)

    def predict(self, audio_path, return_probabilities=False, duration=60, start_time=None):
        """
        预测音乐标签

        参数：
        - audio_path: 音频文件路径
        - return_probabilities: 是否返回所有类别的概率
        - duration: 分析音频片段时长（秒）
        - start_time: 起始时间（秒），None则从中间截取

        返回：
        - dict: 预测结果
        """
        if not os.path.exists(audio_path):
            return {"success": False, "error": f"文件不存在: {audio_path}"}

        try:
            # 1. 提取音频特征（57维，与 CSV 一致）
            print("\n[1/4] 提取音频特征...")
            audio_features = extract_audio_features(
                audio_path,
                sr=self._scaler.mean_[0] if hasattr(self._scaler, 'mean_') else 22050,
                duration=duration,
                start_time=start_time
            )
            print(f"  特征维度: {len(audio_features)} (应为 57)")

            # 2. 标准化特征
            print("[2/4] 标准化特征...")
            audio_features_scaled = self._scaler.transform(audio_features.reshape(1, -1))
            audio_tensor = torch.FloatTensor(audio_features_scaled).to(self._device)

            # 3. 创建虚拟图像（因为默认关闭图像模态）
            dummy_image = torch.zeros(1, 3, 224, 224).to(self._device)

            # 4. 预测
            print("[3/4] 执行预测...")
            with torch.no_grad():
                outputs = self._model(audio_tensor, dummy_image)

            # 5. 解析输出
            print("[4/4] 解析结果...")
            l1_probs = torch.softmax(outputs['l1'], dim=1).squeeze(0)
            l2_probs = torch.softmax(outputs['l2'], dim=1).squeeze(0)

            l1_pred = torch.argmax(l1_probs, dim=0).item()
            l2_pred = torch.argmax(l2_probs, dim=0).item()

            l1_conf = l1_probs[l1_pred].item()
            l2_conf = l2_probs[l2_pred].item()

            result = {
                "success": True,
                "audio_path": audio_path,
                "feature_dim": len(audio_features),
                "level1": {
                    "label": LEVEL1[l1_pred],
                    "confidence": round(l1_conf, 4)
                },
                "level2": {
                    "label": LEVEL2[l2_pred],
                    "confidence": round(l2_conf, 4)
                },
                "genre": LEVEL1[l1_pred],
                "style": LEVEL2[l2_pred],
                "confidence": round(l2_conf, 4)
            }

            if return_probabilities:
                result["all_probabilities"] = {
                    "level1": {LEVEL1[i]: round(l1_probs[i].item(), 4) for i in range(NUM_L1)},
                    "level2": {LEVEL2[i]: round(l2_probs[i].item(), 4) for i in range(NUM_L2)}
                }

            return result

        except Exception as e:
            import traceback
            return {
                "success": False,
                "error": str(e),
                "trace": traceback.format_exc()
            }

    def predict_from_features(self, features, return_probabilities=False):
        """
        从预提取的特征进行预测

        参数：
        - features: 57维特征向量
        - return_probabilities: 是否返回所有类别的概率

        返回：
        - dict: 预测结果
        """
        try:
            # 确保是57维
            if len(features) != STAT_DIM:
                return {
                    "success": False,
                    "error": f"特征维度错误: {len(features)}，应为 {STAT_DIM}"
                }

            # 标准化
            features_scaled = self._scaler.transform(np.array(features).reshape(1, -1))
            audio_tensor = torch.FloatTensor(features_scaled).to(self._device)

            # 虚拟图像
            dummy_image = torch.zeros(1, 3, 224, 224).to(self._device)

            # 预测
            with torch.no_grad():
                outputs = self._model(audio_tensor, dummy_image)

            # 解析输出
            l1_probs = torch.softmax(outputs['l1'], dim=1).squeeze(0)
            l2_probs = torch.softmax(outputs['l2'], dim=1).squeeze(0)

            l1_pred = torch.argmax(l1_probs, dim=0).item()
            l2_pred = torch.argmax(l2_probs, dim=0).item()

            l1_conf = l1_probs[l1_pred].item()
            l2_conf = l2_probs[l2_pred].item()

            result = {
                "success": True,
                "level1": {
                    "label": LEVEL1[l1_pred],
                    "confidence": round(l1_conf, 4)
                },
                "level2": {
                    "label": LEVEL2[l2_pred],
                    "confidence": round(l2_conf, 4)
                },
                "genre": LEVEL1[l1_pred],
                "style": LEVEL2[l2_pred],
                "confidence": round(l2_conf, 4)
            }

            if return_probabilities:
                result["all_probabilities"] = {
                    "level1": {LEVEL1[i]: round(l1_probs[i].item(), 4) for i in range(NUM_L1)},
                    "level2": {LEVEL2[i]: round(l2_probs[i].item(), 4) for i in range(NUM_L2)}
                }

            return result

        except Exception as e:
            import traceback
            return {
                "success": False,
                "error": str(e),
                "trace": traceback.format_exc()
            }


# =============================================
# 六、便捷函数
# =============================================

_predictor = None


def predict(audio_path, model_path=None, image_influence=0.0, return_probabilities=False,
            duration=60, start_time=None):
    """
    便捷预测函数

    参数：
    - audio_path: 音频文件路径
    - model_path: 模型文件路径
    - image_influence: 图像影响因子
    - return_probabilities: 是否返回所有类别的概率
    - duration: 分析音频片段时长（秒）
    - start_time: 起始时间（秒），None则从中间截取

    返回：
    - dict: 预测结果
    """
    global _predictor

    if _predictor is None:
        _predictor = Predictor(model_path=model_path, image_influence=image_influence)

    return _predictor.predict(
        audio_path,
        return_probabilities=return_probabilities,
        duration=duration,
        start_time=start_time
    )


def reset_predictor():
    """重置预测器（用于重新加载模型）"""
    global _predictor
    _predictor = None
    Predictor._instance = None
    Predictor._model = None
    Predictor._scaler = None


# =============================================
# 七、主程序
# =============================================

def main():
    """主程序"""
    import argparse

    parser = argparse.ArgumentParser(description="音乐自动标签预测 (Version 3)")
    parser.add_argument("audio_path", help="音频文件路径")
    parser.add_argument("--model", "-m", help="模型文件路径", default=None)
    parser.add_argument("--image-influence", "-i", type=float, default=0.0,
                       help="图像影响因子 (0.0-1.0)")
    parser.add_argument("--probabilities", "-p", action="store_true",
                       help="显示所有类别的概率")
    parser.add_argument("--duration", "-d", type=int, default=60,
                       help="分析音频片段时长（秒，默认60）")
    parser.add_argument("--start", "-s", type=float, default=None,
                       help="起始时间（秒），默认从中间开始")

    args = parser.parse_args()

    print(f"\n{'='*60}")
    print("  音乐自动标签系统 - 预测模块 (Version 3)")
    print(f"{'='*60}")
    print(f"音频文件: {args.audio_path}")
    print(f"模型路径: {args.model or 'models/final_model.pth'}")
    print(f"图像影响因子: {args.image_influence}")
    print(f"显示概率: {args.probabilities}")
    print(f"分析时长: {args.duration}秒")
    print(f"起始时间: {'从中间' if args.start is None else f'{args.start}秒'}")
    print(f"特征维度: {STAT_DIM}")
    print()

    # 预测
    result = predict(
        args.audio_path,
        model_path=args.model,
        image_influence=args.image_influence,
        return_probabilities=args.probabilities,
        duration=args.duration,
        start_time=args.start
    )

    # 输出结果
    if result.get("success"):
        print(f"\n{'='*60}")
        print("  预测结果")
        print(f"{'='*60}")
        print(f"  流派 (Level1): {result['level1']['label']}")
        print(f"    置信度: {result['level1']['confidence']:.2%}")

        if args.probabilities and "all_probabilities" in result:
            # 获取 Level2 在当前预测流派下的 Top 5
            l1_idx = LEVEL1.index(result['level1']['label'])
            l2_start, l2_end = L1_TO_L2_RANGE[l1_idx]
            l2_probs_filtered = result["all_probabilities"]["level2"]

            # 筛选当前流派的子风格
            sub_styles = {LEVEL2[i]: l2_probs_filtered[LEVEL2[i]]
                         for i in range(l2_start, l2_end)}
            sorted_styles = sorted(sub_styles.items(), key=lambda x: x[1], reverse=True)

            print(f"\n  风格 (Level2) - Top 5 子流派:")
            for i, (label, prob) in enumerate(sorted_styles[:5]):
                bar = "█" * int(prob * 20)
                print(f"    {i+1}. {label:20s}: {prob:6.2%} {bar}")
        else:
            print(f"  风格 (Level2): {result['level2']['label']}")
            print(f"    置信度: {result['level2']['confidence']:.2%}")

        print(f"\n{'='*60}")
        print("  JSON 输出")
        print(f"{'='*60}")
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(f"\n{'='*60}")
        print(f"  预测失败: {result.get('error', '未知错误')}")
        print(f"{'='*60}")
        if "trace" in result:
            print(result["trace"])


if __name__ == "__main__":
    main()
