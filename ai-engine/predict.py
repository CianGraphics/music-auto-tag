"""
音乐自动标签预测脚本
直接通过文件路径预测音乐标签
支持从音频中间截取60秒进行分析
"""

import os
import sys
import torch
import numpy as np
import pandas as pd
from sklearn.preprocessing import StandardScaler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from feature import extract_audio_features
from model import get_model, LEVEL1, LEVEL2

# 检测是否为 API 调用模式（无 tty 或有 --json 参数）
IS_API_MODE = not sys.stdout.isatty() or '--json' in sys.argv

if IS_API_MODE:
    _log = lambda x: None
else:
    _log = lambda x: print(x, flush=True)


class Predictor:
    """预测器类 - 包含特征归一化"""
    _instance = None
    _scaler = None
    _feature_cols = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance

    def _load_scaler_from_csv(self):
        """从CSV加载StandardScaler参数"""
        if self._scaler is not None:
            return

        project_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        pkl_path = os.path.join(project_root, "models", "scaler.pkl")

        if os.path.exists(pkl_path):
            _log("   从 pkl 文件加载 scaler")
            import pickle
            with open(pkl_path, 'rb') as f:
                self._scaler = pickle.load(f)
            return

        csv_path = os.path.join(project_root, "data", "features_30_sec.csv")
        _log(f"   从 CSV 加载 scaler: {csv_path}")

        df = pd.read_csv(csv_path)
        self._feature_cols = [col for col in df.columns
                            if col not in ['filename', 'length', 'label', 'style']]

        X = df[self._feature_cols].values.astype(np.float32)
        self._scaler = StandardScaler()
        self._scaler.fit(X)
        _log(f"   已从CSV加载scaler (基于{len(df)}个样本)")

    def predict(self, audio_path, duration=60):
        """
        预测音乐标签

        Args:
            audio_path: 音频文件路径
            duration: 分析音频片段时长（秒），默认60

        Returns:
            dict: 预测结果
        """
        if not os.path.exists(audio_path):
            return {"success": False, "error": f"文件不存在: {audio_path}"}

        try:
            _log("1. 正在提取音频特征...")
            audio_features = extract_audio_features(audio_path, duration=duration)
            _log(f"   特征维度: {len(audio_features)}")

            self._load_scaler_from_csv()
            _log("2. 正在归一化特征...")
            audio_features_scaled = self._scaler.transform(audio_features.reshape(1, -1))
            audio_tensor = torch.FloatTensor(audio_features_scaled)

            _log("3. 正在加载模型...")
            model = get_model()
            model.eval()
            _log("   模型加载成功")

            _log("4. 正在进行预测...")
            with torch.no_grad():
                dummy_image = torch.zeros(1, 3, 224, 224)
                outputs = model(audio_tensor, dummy_image)

            l1_probs = torch.softmax(outputs['l1'], dim=1).squeeze(0)
            l2_probs = torch.softmax(outputs['l2'], dim=1).squeeze(0)

            l1_pred = torch.argmax(l1_probs, dim=0).item()
            l2_pred = torch.argmax(l2_probs, dim=0).item()

            genre_probs = {LEVEL1[i]: round(l1_probs[i].item(), 4) for i in range(len(LEVEL1))}
            style_probs = {LEVEL2[i]: round(l2_probs[i].item(), 4) for i in range(len(LEVEL2))}

            _log("   预测完成")

            return {
                "success": True,
                "audio_path": audio_path,
                "feature_dim": len(audio_features),
                "level1": {
                    "label": LEVEL1[l1_pred],
                    "confidence": round(l1_probs[l1_pred].item(), 4)
                },
                "level2": {
                    "label": LEVEL2[l2_pred],
                    "confidence": round(l2_probs[l2_pred].item(), 4)
                },
                "all_probabilities": {
                    "level1": genre_probs,
                    "level2": style_probs
                },
                "genre": LEVEL1[l1_pred],
                "style": LEVEL2[l2_pred],
                "confidence": round(l1_probs[l1_pred].item(), 4),
                "genre_all": genre_probs,
                "style_all": style_probs
            }

        except Exception as e:
            import traceback
            return {"success": False, "error": str(e), "trace": traceback.format_exc()}


_predictor = None


def predict(audio_path, duration=60):
    """便捷预测函数"""
    global _predictor
    if _predictor is None:
        _predictor = Predictor()
    return _predictor.predict(audio_path, duration=duration)


if __name__ == "__main__":
    import json

    if len(sys.argv) < 2:
        print("用法: python predict.py <音频文件路径> [--json]")
        sys.exit(1)

    audio_path = sys.argv[1]

    if not IS_API_MODE:
        print(f"正在分析: {audio_path}")

    result = predict(audio_path)

    # API 模式下只输出 JSON
    print(json.dumps(result, ensure_ascii=False, indent=2 if not IS_API_MODE else None))
