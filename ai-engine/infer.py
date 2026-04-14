"""
音乐自动标签系统 - 推理模块

功能说明：
- 加载音频并提取特征
- 调用模型进行预测
- 返回分层标签结果
"""

import os
import torch
import numpy as np
from PIL import Image
from torchvision import transforms

from model import get_model, LEVEL1, LEVEL2, LEVEL3
from feature import extract_audio_features


class MusicAnalyzer:
    """音乐分析器"""

    def __init__(self, device=None):
        """
        初始化分析器

        Args:
            device: 计算设备，'cuda' 或 'cpu'
        """
        self.device = device or ('cuda' if torch.cuda.is_available() else 'cpu')
        self.model = None
        self.image_transform = transforms.Compose([
            transforms.Resize(256),
            transforms.CenterCrop(224),
            transforms.ToTensor(),
            transforms.Normalize(mean=[0.485, 0.456, 0.406],
                               std=[0.229, 0.224, 0.225])
        ])

    def load_model(self):
        """加载模型"""
        if self.model is None:
            self.model = get_model()
            self.model.to(self.device)
            self.model.eval()
        return self.model

    def analyze_audio(self, audio_path):
        """
        分析音频文件

        Args:
            audio_path: 音频文件路径

        Returns:
            dict: 分析结果
        """
        self.load_model()

        if not os.path.exists(audio_path):
            raise FileNotFoundError(f"音频文件不存在: {audio_path}")

        audio_features = extract_audio_features(audio_path)
        audio_tensor = torch.FloatTensor(audio_features).unsqueeze(0).to(self.device)

        dummy_image = torch.zeros(1, 3, 224, 224).to(self.device)

        with torch.no_grad():
            outputs = self.model(audio_tensor, dummy_image)

        result = self._parse_outputs(outputs)
        return result

    def analyze_with_features(self, audio_features):
        """
        使用预提取的特征进行分析

        Args:
            audio_features: 特征数组或特征字典

        Returns:
            dict: 分析结果
        """
        self.load_model()

        if isinstance(audio_features, dict):
            from feature import AudioFeatureExtractor
            extractor = AudioFeatureExtractor()
            audio_features = extractor.features_to_array(audio_features)

        audio_tensor = torch.FloatTensor(audio_features).unsqueeze(0).to(self.device)
        dummy_image = torch.zeros(1, 3, 224, 224).to(self.device)

        with torch.no_grad():
            outputs = self.model(audio_tensor, dummy_image)

        result = self._parse_outputs(outputs)
        return result

    def _parse_outputs(self, outputs):
        """
        解析模型输出

        Args:
            outputs: 模型输出字典

        Returns:
            dict: 解析后的结果
        """
        l1_logits = outputs['l1']
        l2_logits = outputs['l2']
        l3_logits = outputs['l3']

        l1_probs = torch.softmax(l1_logits, dim=1)
        l2_probs = torch.softmax(l2_logits, dim=1)
        l3_probs = torch.softmax(l3_logits, dim=1)

        l1_pred = torch.argmax(l1_probs, dim=1).item()
        l2_pred = torch.argmax(l2_probs, dim=1).item()
        l3_pred = torch.argmax(l3_probs, dim=1).item()

        l1_name = LEVEL1[l1_pred]
        l2_name = LEVEL2[l2_pred]
        l3_name = LEVEL3[l3_pred]

        l1_conf = l1_probs[0, l1_pred].item()
        l2_conf = l2_probs[0, l2_pred].item()
        l3_conf = l3_probs[0, l3_pred].item()

        return {
            'level1': {
                'label': l1_name,
                'confidence': l1_conf
            },
            'level2': {
                'label': l2_name,
                'confidence': l2_conf
            },
            'level3': {
                'label': l3_name,
                'confidence': l3_conf
            },
            'genre': l2_name,
            'confidence': l2_conf,
            'all_labels': {
                'level1': [(LEVEL1[i], l1_probs[0, i].item()) for i in range(len(LEVEL1))],
                'level2': [(LEVEL2[i], l2_probs[0, i].item()) for i in range(len(LEVEL2))],
                'level3': [(LEVEL3[i], l3_probs[0, i].item()) for i in range(len(LEVEL3))]
            }
        }


_analyzer = None


def get_analyzer():
    """获取全局分析器实例"""
    global _analyzer
    if _analyzer is None:
        _analyzer = MusicAnalyzer()
    return _analyzer


def analyze_music(audio_path):
    """便捷函数：分析音乐文件"""
    analyzer = get_analyzer()
    return analyzer.analyze_audio(audio_path)
