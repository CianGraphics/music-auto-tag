"""
音乐自动标签系统 - FastAPI 服务

功能说明：
- 提供 REST API 接口
- 支持音频文件上传和分析
- 返回分层标签结果
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional
import tempfile
import shutil

from infer import get_analyzer, analyze_music

app = FastAPI(
    title="音乐自动标签系统 API",
    description="基于AI技术的音乐类型自动识别服务",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class AnalyzeRequest(BaseModel):
    """分析请求模型"""
    audioUrl: Optional[str] = None
    coverUrl: Optional[str] = None
    audioPath: Optional[str] = None


class AnalyzeResponse(BaseModel):
    """分析响应模型"""
    success: bool
    genre: str
    confidence: float
    level1: dict
    level2: dict
    level3: dict
    all_labels: dict


@app.get("/")
async def root():
    """根路径"""
    return {
        "message": "音乐自动标签系统 API",
        "version": "1.0.0",
        "endpoints": {
            "health": "GET /health",
            "analyze_upload": "POST /analyze/upload",
            "analyze": "POST /analyze"
        }
    }


@app.get("/health")
async def health_check():
    """健康检查"""
    return {"status": "ok", "message": "服务运行正常"}


@app.post("/analyze/upload", response_model=AnalyzeResponse)
async def analyze_upload(file: UploadFile = File(...)):
    """
    上传音频文件并分析

    Args:
        file: 上传的音频文件

    Returns:
        AnalyzeResponse: 分析结果
    """
    if not file.filename:
        raise HTTPException(status_code=400, detail="请提供音频文件")

    allowed_extensions = {'.mp3', '.wav', '.flac', '.m4a', '.ogg', '.aac'}
    ext = os.path.splitext(file.filename)[1].lower()
    if ext not in allowed_extensions:
        raise HTTPException(
            status_code=400,
            detail=f"不支持的文件格式，仅支持: {', '.join(allowed_extensions)}"
        )

    with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp_file:
        shutil.copyfileobj(file.file, tmp_file)
        tmp_path = tmp_file.name

    try:
        analyzer = get_analyzer()
        result = analyzer.analyze_audio(tmp_path)

        return AnalyzeResponse(
            success=True,
            genre=result['genre'],
            confidence=result['confidence'],
            level1=result['level1'],
            level2=result['level2'],
            level3=result['level3'],
            all_labels=result['all_labels']
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"分析失败: {str(e)}")
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)


@app.post("/analyze", response_model=AnalyzeResponse)
async def analyze(request: AnalyzeRequest):
    """
    分析音乐（通过文件路径）

    Args:
        request: 包含音频路径的请求

    Returns:
        AnalyzeResponse: 分析结果
    """
    audio_path = request.audioPath

    if not audio_path:
        raise HTTPException(status_code=400, detail="请提供音频文件路径")

    if not os.path.exists(audio_path):
        raise HTTPException(status_code=404, detail="音频文件不存在")

    try:
        analyzer = get_analyzer()
        result = analyzer.analyze_audio(audio_path)

        return AnalyzeResponse(
            success=True,
            genre=result['genre'],
            confidence=result['confidence'],
            level1=result['level1'],
            level2=result['level2'],
            level3=result['level3'],
            all_labels=result['all_labels']
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"分析失败: {str(e)}")


@app.get("/labels")
async def get_labels():
    """获取所有标签定义"""
    from model import LEVEL1, LEVEL2, LEVEL3
    return {
        "level1": LEVEL1,
        "level2": LEVEL2,
        "level3": LEVEL3
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
