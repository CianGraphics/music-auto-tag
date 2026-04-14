"""
音乐自动标签系统 - 特征提取模块

功能说明：
- 从音频文件中提取统计特征
- 与GTZAN数据集 features_30_sec.csv 完全一致（57个特征）
"""

import os
import numpy as np
import librosa
import warnings

warnings.filterwarnings('ignore')


class AudioFeatureExtractor:
    """音频特征提取器 - GTZAN格式（与CSV一致）"""

    def __init__(self, sr=22050, duration=60):
        self.sr = sr
        self.duration = duration

    def extract_features(self, audio_path, start_time=None):
        """
        从音频文件中提取57个特征
        与GTZAN features_30_sec.csv 完全一致

        参数：
        - audio_path: 音频文件路径
        - start_time: 起始时间（秒），None则从中间截取

        返回：
        - numpy.ndarray: 57维特征向量
        """
        # 获取音频总时长
        try:
            audio_duration = librosa.get_duration(path=audio_path)
        except Exception as e:
            raise ValueError(f"无法获取音频时长: {e}")

        # 计算截取位置（从中间开始）
        if start_time is None:
            if audio_duration > self.duration:
                start_time = (audio_duration - self.duration) / 2
            else:
                start_time = 0

        # 确保不超出范围
        start_time = max(0, min(start_time, max(0, audio_duration - self.duration)))

        try:
            # 加载音频并截取指定片段
            y, sr = librosa.load(
                audio_path,
                mono=True,
                sr=self.sr,
                offset=start_time,
                duration=self.duration
            )
        except Exception as e:
            raise ValueError(f"无法加载音频文件: {e}")

        if len(y) == 0:
            raise ValueError("音频文件为空")

        features = []

        # 1. Chroma STFT (2)
        chroma_stft = librosa.feature.chroma_stft(y=y, sr=sr)
        features.extend([chroma_stft.mean(), chroma_stft.var()])

        # 2. RMS (2)
        rms = librosa.feature.rms(y=y)
        features.extend([rms.mean(), rms.var()])

        # 3. Spectral centroid (2)
        centroid = librosa.feature.spectral_centroid(y=y, sr=sr)
        features.extend([centroid.mean(), centroid.var()])

        # 4. Spectral bandwidth (2)
        bandwidth = librosa.feature.spectral_bandwidth(y=y, sr=sr)
        features.extend([bandwidth.mean(), bandwidth.var()])

        # 5. Spectral rolloff (2)
        rolloff = librosa.feature.spectral_rolloff(y=y, sr=sr)
        features.extend([rolloff.mean(), rolloff.var()])

        # 6. Zero crossing rate (2)
        zcr = librosa.feature.zero_crossing_rate(y)
        features.extend([zcr.mean(), zcr.var()])

        # 7. Harmony - 谐波特征 (2)
        # 8. Perceptr - 感知特征 (2)
        # 使用 librosa.effects.hpss 分离谐波(H)和感知(P)分量
        y_harm, y_perc = librosa.effects.hpss(y)
        features.extend([y_harm.mean(), y_harm.var()])  # harmony
        features.extend([y_perc.mean(), y_perc.var()])  # perceptr

        # 9. Tempo (1)
        tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
        features.append(float(tempo))

        # 10. MFCC 1-20 (40) - 每个MFCC的mean和var
        mfcc = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=20)
        for i in range(20):
            features.extend([mfcc[i].mean(), mfcc[i].var()])

        return np.array(features, dtype=np.float32)

    def features_to_array(self, features):
        """直接返回特征数组"""
        return features


def extract_audio_features(audio_path, sr=22050, duration=30, start_time=None):
    """
    便捷函数：从音频文件提取57个特征

    参数：
    - audio_path: 音频文件路径
    - sr: 采样率
    - duration: 截取时长（秒）
    - start_time: 起始时间（秒），None则从中间截取

    返回：
    - numpy.ndarray: 57维特征向量
    """
    extractor = AudioFeatureExtractor(sr=sr, duration=duration)
    return extractor.extract_features(audio_path, start_time=start_time)
