/**
 * AI分析页面
 */

import React, { useState, useRef, useEffect, useMemo, useId } from 'react';
import { uploadAudio, fetchLibrary, analyzeMusic, checkFavorite, addFavorite, removeFavorite } from '../api';
import { usePlayer } from '../context/PlayerContext';
import { refreshFavorites } from '../context/FavoritesContext';

function AnalysisPage() {
    const { playSong, currentSong, setLikeState } = usePlayer();
    const [localSongs, setLocalSongs] = useState([]);
    const [songForAnalysis, setSongForAnalysis] = useState(null);
    const [analysisResult, setAnalysisResult] = useState(null);
    const [loading, setLoading] = useState(false);
    const [analyzing, setAnalyzing] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const fileInputRef = useRef(null);
    const resultRingGradId = useId().replace(/[^a-zA-Z0-9_-]/g, '_');
    // 本地歌曲的收藏状态 { songId: { isLiked, favoriteId } }
    const [likeStates, setLikeStates] = useState({});

    // 页面加载时获取本地歌曲列表
    useEffect(() => {
        loadLocalSongs();
    }, []);

    const loadLocalSongs = async () => {
        try {
            const songs = await fetchLibrary();
            // 统一数据结构，使用数据库id作为歌曲id
            const normalizedSongs = songs.map(song => ({
                id: song.id,
                name: song.name || song.original_name || song.filename,
                path: song.file_path,
                audioUrl: song.file_path,
                size: song.file_size,
                format: song.format,
                uploadedAt: song.uploaded_at,
                original_name: song.original_name,
                filename: song.filename
            }));
            setLocalSongs(normalizedSongs);

            // 检查每首歌的收藏状态
            const states = {};
            for (const song of normalizedSongs) {
                try {
                    const check = await checkFavorite(song.id);
                    states[song.id] = { isLiked: check.isLiked, favoriteId: check.favoriteId };
                } catch (e) {
                    states[song.id] = { isLiked: false, favoriteId: null };
                }
            }
            setLikeStates(states);
        } catch (err) {
            console.error('加载本地歌曲失败');
        }
    };

    // 当 currentSong 变化时，同步 PlayerBar 的喜欢状态到 AnalysisPage
    useEffect(() => {
        if (!currentSong) return;

        const songId = currentSong.id;

        // 如果当前播放的歌曲在列表中，更新其收藏状态
        if (likeStates[songId] !== undefined) {
            const currentLikeState = likeStates[songId];

            // 如果状态不一致，以 PlayerContext 为准
            if (currentLikeState.isLike !== currentSong.isLike ||
                currentLikeState.favoriteId !== currentSong.favoriteId) {
                setLikeStates(prev => ({
                    ...prev,
                    [songId]: {
                        isLike: currentSong.isLike,
                        favoriteId: currentSong.favoriteId
                    }
                }));
            }
        } else {
            // 新歌曲不在列表中，需要从 PlayerContext 同步状态
            if (currentSong.isLike !== undefined || currentSong.favoriteId) {
                setLikeStates(prev => ({
                    ...prev,
                    [songId]: {
                        isLike: currentSong.isLike || false,
                        favoriteId: currentSong.favoriteId || null
                    }
                }));
            }
        }
    }, [currentSong?.id, currentSong?.isLike, currentSong?.favoriteId]);

    const showToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast(prev => ({ ...prev, show: false })), 3000);
    };

    const handleDragEnter = (e) => {
        e.preventDefault();
        setIsDragging(true);
    };

    const handleDragLeave = (e) => {
        e.preventDefault();
        if (e.currentTarget.contains(e.relatedTarget)) return;
        setIsDragging(false);
    };

    const handleDragOver = (e) => {
        e.preventDefault();
    };

    const handleDrop = async (e) => {
        e.preventDefault();
        setIsDragging(false);
        const files = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('audio/'));
        if (files.length > 0) {
            await handleUploadFiles(files);
        }
    };

    const handleFileSelect = async (e) => {
        const files = Array.from(e.target.files);
        if (files.length > 0) {
            await handleUploadFiles(files);
        }
        e.target.value = '';
    };

    const handleUploadFiles = async (files) => {
        setLoading(true);

        for (const file of files) {
            // 检查数据库中是否已存在同名文件（通过文件名匹配）
            const exists = localSongs.some(s =>
                (s.filename && s.filename === file.name) ||
                (s.original_name && s.original_name === file.name) ||
                (s.name && s.name === file.name)
            );
            if (exists) {
                showToast(`「${file.name}」已存在`, 'warning');
                continue;
            }

            try {
                const result = await uploadAudio(file);
                const newSong = {
                    id: result.dbId, // 使用数据库返回的真实ID
                    name: file.name,
                    path: result.filePath,
                    audioUrl: result.filePath,
                    size: file.size,
                    format: file.name.split('.').pop().toLowerCase(),
                    filename: file.name,
                    original_name: file.name,
                    uploadedAt: new Date().toISOString()
                };
                setLocalSongs(prev => [newSong, ...prev]);
                showToast(`「${file.name}」上传成功`);

                // 为新上传的歌曲初始化收藏状态
                setLikeStates(prev => ({
                    ...prev,
                    [result.dbId]: { isLiked: false, favoriteId: null }
                }));
            } catch (err) {
                showToast(`「${file.name}」上传失败`, 'error');
            }
        }

        setLoading(false);
    };

    const normalizeLocalSong = (s) => ({
        ...s,
        audioUrl: s.audioUrl || s.path
    });

    const handleLike = async (e, song) => {
        e.stopPropagation();
        const currentState = likeStates[song.id] || { isLiked: false, favoriteId: null };

        if (currentState.isLiked && currentState.favoriteId) {
            // 取消收藏
            try {
                await removeFavorite(currentState.favoriteId);
                setLikeStates(prev => ({
                    ...prev,
                    [song.id]: { isLiked: false, favoriteId: null }
                }));
                // 同步 PlayerContext
                if (currentSong && currentSong.id === song.id) {
                    setLikeState(false, null);
                }
                // 刷新收藏列表
                refreshFavorites();
            } catch (err) {
                console.error('取消收藏失败:', err);
            }
        } else {
            // 添加收藏
            try {
                const result = await addFavorite(song.id);
                setLikeStates(prev => ({
                    ...prev,
                    [song.id]: { isLiked: true, favoriteId: result.favoriteId }
                }));
                // 同步 PlayerContext
                if (currentSong && currentSong.id === song.id) {
                    setLikeState(true, result.favoriteId);
                }
                // 刷新收藏列表
                refreshFavorites();
            } catch (err) {
                console.error('添加收藏失败:', err);
            }
        }
    };

    const handleSelectSong = (song) => {
        setSongForAnalysis(song);
        setAnalysisResult(null);
        const playlist = localSongs.map(normalizeLocalSong);
        const idx = localSongs.findIndex(s => s.id === song.id);

        // 获取当前歌曲的收藏状态
        const currentLikeState = likeStates[song.id] || { isLiked: false, favoriteId: null };

        // 构建歌曲对象，确保 PlayerContext 能正确处理收藏
        const songData = {
            ...normalizeLocalSong(song),
            musicFileId: song.id, // 数据库ID用于收藏
            source: 'local',
            isLike: currentLikeState.isLiked,
            favoriteId: currentLikeState.favoriteId,
        };

        playSong(songData, playlist, idx);
    };

    const handleAnalyze = async () => {
        if (!songForAnalysis) return;

        setAnalyzing(true);

        try {
            const result = await analyzeMusic(
                songForAnalysis.path,
                songForAnalysis.coverUrl,
                { duration: 60 } // 从音频中间截取60秒进行分析
            );
            setAnalysisResult(result);
            showToast('分析完成！');
        } catch (err) {
            showToast('分析失败，请稍后重试', 'error');
        } finally {
            setAnalyzing(false);
        }
    };

    const formatFileSize = (bytes) => {
        if (!bytes) return '';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    };

    /** API 返回 0–1 的概率，统一转为 0–100 用于展示 */
    const probToPercent = (v) => {
        if (typeof v !== 'number' || Number.isNaN(v)) return 0;
        if (v >= 0 && v <= 1) return v * 100;
        return v;
    };

    const analysisDerived = useMemo(() => {
        if (!analysisResult) return null;
        const ar = analysisResult;
        const probsL1 = ar.all_probabilities?.level1 ?? ar.genre_all;
        const probsL2 = ar.all_probabilities?.level2 ?? ar.style_all;
        const mainLabel = ar.level1?.label || ar.genre || '—';
        const subLabel = ar.level2?.label || ar.style || '—';
        const rawMain = ar.level1?.confidence ?? ar.confidence ?? 0;
        const rawSub = ar.level2?.confidence ?? 0;
        const mainConf01 = Math.min(1, Math.max(0, typeof rawMain === 'number' ? rawMain : 0));
        return {
            probsL1,
            probsL2,
            mainLabel,
            subLabel,
            mainPct: probToPercent(rawMain),
            subPct: probToPercent(rawSub),
            mainConf01
        };
    }, [analysisResult]);

    return (
        <div className="analysis-page">
            <div className="page-header">
                <h2 className="page-title">AI音乐分析</h2>
            </div>

            <div className="analysis-content">
                {/* 左侧：上传 + 歌曲库 */}
                <div className="left-panel">
                    <div className="panel-card upload-panel">
                        <div className="panel-header">
                            <div className="panel-title">
                                <div className="panel-title-icon">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M12 16V4m0 0L8 8m4-4l4 4" strokeLinecap="round" strokeLinejoin="round"/>
                                        <path d="M3 15v4a2 2 0 002 2h14a2 2 0 002-2v-4" strokeLinecap="round"/>
                                    </svg>
                                </div>
                                上传音乐
                            </div>
                        </div>
                        <div
                            className={`upload-zone-mini ${isDragging ? 'dragging' : ''}`}
                            onDragEnter={handleDragEnter}
                            onDragLeave={handleDragLeave}
                            onDragOver={handleDragOver}
                            onDrop={handleDrop}
                            onClick={() => fileInputRef.current?.click()}
                        >
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="audio/*"
                                onChange={handleFileSelect}
                                multiple
                                style={{ display: 'none' }}
                            />
                            <div className="upload-zone-icon">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                    <path d="M12 16V4m0 0L8 8m4-4l4 4" strokeLinecap="round" strokeLinejoin="round"/>
                                    <path d="M3 15v4a2 2 0 002 2h14a2 2 0 002-2v-4" strokeLinecap="round"/>
                                </svg>
                            </div>
                            <span className="upload-zone-text">拖拽音频文件到这里</span>
                            <span className="upload-zone-hint">支持 MP3、WAV、FLAC 等格式</span>
                            {loading && <span className="upload-zone-loading">上传中...</span>}
                        </div>
                    </div>

                    <div className="panel-card library-panel">
                        <div className="panel-header">
                            <div className="panel-title">
                                <div className="panel-title-icon">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" strokeLinecap="round" strokeLinejoin="round"/>
                                    </svg>
                                </div>
                                本地歌曲库
                                <span className="song-count">{localSongs.length}</span>
                            </div>
                        </div>
                        <div className="song-list-container">
                            {localSongs.length === 0 ? (
                                <div className="empty-list">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="empty-list-icon">
                                        <path d="M9 19V6l12-3v13" strokeLinecap="round" strokeLinejoin="round"/>
                                        <circle cx="6" cy="18" r="3"/>
                                        <circle cx="18" cy="15" r="3"/>
                                    </svg>
                                    <span>暂无本地歌曲</span>
                                    <span className="empty-list-hint">上传音频文件即可开始分析</span>
                                </div>
                            ) : (
                                localSongs.map((song) => (
                                    <div
                                        key={song.id}
                                        className={`song-item ${songForAnalysis?.id === song.id ? 'selected' : ''} ${currentSong?.id === song.id ? 'playing' : ''}`}
                                        onClick={() => handleSelectSong(song)}
                                    >
                                        <div className="song-cover">
                                            {songForAnalysis?.id === song.id && song.coverUrl ? (
                                                <img src={song.coverUrl} alt="封面" />
                                            ) : (
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                                    <path d="M9 19V6l12-3v13" strokeLinecap="round" strokeLinejoin="round"/>
                                                    <circle cx="6" cy="18" r="3"/>
                                                    <circle cx="18" cy="15" r="3"/>
                                                </svg>
                                            )}
                                        </div>
                                        <div className="song-info">
                                            <div className="song-name">{song.name}</div>
                                            <div className="song-meta">
                                                {song.size && <span>{formatFileSize(song.size)}</span>}
                                                {song.fromCache && <span className="cache-tag">缓存</span>}
                                            </div>
                                        </div>
                                        <button
                                            className={`like-btn ${likeStates[song.id]?.isLiked ? 'active' : ''}`}
                                            onClick={(e) => handleLike(e, song)}
                                            title={likeStates[song.id]?.isLiked ? '取消收藏' : '收藏'}
                                        >
                                            <svg viewBox="0 0 24 24" fill={likeStates[song.id]?.isLiked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                                                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
                                            </svg>
                                        </button>
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>

                {/* 右侧：待分析歌曲 + 分析结果 */}
                <div className="right-panel">
                    <div className="panel-card target-panel">
                        <div className="panel-header">
                            <div className="panel-title">
                                <div className="panel-title-icon">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M9 19V6l12-3v13" strokeLinecap="round" strokeLinejoin="round"/>
                                        <circle cx="6" cy="18" r="3"/>
                                        <circle cx="18" cy="15" r="3"/>
                                    </svg>
                                </div>
                                待分析歌曲
                            </div>
                        </div>
                        <div className="target-song-container">
                            {songForAnalysis ? (
                                <div className="target-song-card">
                                    <div className="target-song-cover">
                                        {songForAnalysis.coverUrl ? (
                                            <img src={songForAnalysis.coverUrl} alt="封面" />
                                        ) : (
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                                <path d="M9 19V6l12-3v13" strokeLinecap="round" strokeLinejoin="round"/>
                                                <circle cx="6" cy="18" r="3"/>
                                                <circle cx="18" cy="15" r="3"/>
                                            </svg>
                                        )}
                                    </div>
                                    <div className="target-song-name">{songForAnalysis.name}</div>
                                    {songForAnalysis.artist && (
                                        <div className="target-song-meta">{songForAnalysis.artist}</div>
                                    )}
                                </div>
                            ) : (
                                <div className="target-song-empty">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                        <circle cx="12" cy="12" r="10"/>
                                        <path d="M12 8v4m0 4h.01" strokeLinecap="round"/>
                                    </svg>
                                    <span>从左侧列表选择歌曲</span>
                                </div>
                            )}
                        </div>
                        <div className="target-panel-footer">
                            <button
                                className="analyze-btn"
                                onClick={handleAnalyze}
                                disabled={!songForAnalysis || analyzing}
                            >
                                {analyzing ? (
                                    <>
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="btn-spinner">
                                            <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" strokeLinecap="round"/>
                                        </svg>
                                        AI 分析中...
                                    </>
                                ) : (
                                    <>
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                            <path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" strokeLinecap="round" strokeLinejoin="round"/>
                                        </svg>
                                        开始 AI 分析
                                    </>
                                )}
                            </button>
                        </div>
                    </div>

                    <div className="panel-card result-panel">
                        <div className="panel-header">
                            <div className="panel-title">
                                <div className="panel-title-icon">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" strokeLinecap="round" strokeLinejoin="round"/>
                                    </svg>
                                </div>
                                分析结果
                            </div>
                        </div>
                        <div className="result-container">
                            {analysisResult && analysisDerived ? (
                                <div className="result-card">
                                    <div className="result-track-strip">
                                        <div className="result-track-strip-cover">
                                            {songForAnalysis?.coverUrl ? (
                                                <img src={songForAnalysis.coverUrl} alt="" />
                                            ) : (
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                                    <path d="M9 19V6l12-3v13" strokeLinecap="round" strokeLinejoin="round"/>
                                                    <circle cx="6" cy="18" r="3"/>
                                                    <circle cx="18" cy="15" r="3"/>
                                                </svg>
                                            )}
                                        </div>
                                        <div className="result-track-strip-text">
                                            <span className="result-track-strip-name">{songForAnalysis?.name}</span>
                                            {songForAnalysis?.artist && (
                                                <span className="result-track-strip-artist">{songForAnalysis.artist}</span>
                                            )}
                                        </div>
                                    </div>

                                    <div className="result-hero">
                                        {songForAnalysis?.coverUrl && (
                                            <div
                                                className="result-hero-backdrop"
                                                style={{ backgroundImage: `url(${JSON.stringify(songForAnalysis.coverUrl)})` }}
                                                aria-hidden
                                            />
                                        )}
                                        <div className="result-hero-inner">
                                            <p className="result-hero-eyebrow">主流派</p>
                                            <div className="result-hero-ring-wrap">
                                                <svg className="result-hero-ring-svg" viewBox="0 0 120 120" aria-hidden>
                                                    <circle
                                                        cx="60"
                                                        cy="60"
                                                        r="52"
                                                        fill="none"
                                                        stroke="rgba(0,0,0,0.06)"
                                                        strokeWidth="10"
                                                    />
                                                    <circle
                                                        cx="60"
                                                        cy="60"
                                                        r="52"
                                                        fill="none"
                                                        stroke={`url(#${resultRingGradId})`}
                                                        strokeWidth="10"
                                                        strokeLinecap="round"
                                                        strokeDasharray={`${analysisDerived.mainConf01 * 326.73} 326.73`}
                                                        transform="rotate(-90 60 60)"
                                                    />
                                                    <defs>
                                                        <linearGradient id={resultRingGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                                                            <stop offset="0%" stopColor="#C20C0C" />
                                                            <stop offset="100%" stopColor="#ff6b6b" />
                                                        </linearGradient>
                                                    </defs>
                                                </svg>
                                                <div className="result-hero-ring-center">
                                                    <span className="result-hero-genre" title={analysisDerived.mainLabel}>
                                                        {analysisDerived.mainLabel}
                                                    </span>
                                                    <span className="result-hero-confidence">
                                                        {analysisDerived.mainPct.toFixed(1)}%
                                                        <span className="result-hero-confidence-hint"> 模型置信度</span>
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="result-hero-sub">
                                                <span className="result-hero-sub-label">细分风格</span>
                                                <div className="result-hero-sub-row">
                                                    <span className="result-hero-sub-name">{analysisDerived.subLabel}</span>
                                                    <span className="result-hero-sub-pct">{analysisDerived.subPct.toFixed(1)}%</span>
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {analysisDerived.probsL1 && (
                                        <div className="result-section result-section-detail">
                                            <div className="result-detail-head">
                                                <span className="result-detail-title">各流派概率</span>
                                                <span className="result-detail-hint">按模型输出排序</span>
                                            </div>
                                            <div className="probability-bars">
                                                {Object.entries(analysisDerived.probsL1)
                                                    .sort((a, b) => b[1] - a[1])
                                                    .map(([label, prob]) => {
                                                        const isPredicted =
                                                            label === (analysisResult.level1?.label || analysisResult.genre);
                                                        const w = probToPercent(prob);
                                                        return (
                                                            <div key={label} className={`probability-bar-item ${isPredicted ? 'predicted' : ''}`}>
                                                                <div className="probability-bar-label">{label}</div>
                                                                <div className="probability-bar-track">
                                                                    <div
                                                                        className="probability-bar-fill"
                                                                        style={{ width: `${Math.min(100, w)}%` }}
                                                                    />
                                                                </div>
                                                                <div className="probability-bar-value">{w.toFixed(1)}%</div>
                                                            </div>
                                                        );
                                                    })}
                                            </div>
                                        </div>
                                    )}

                                    {analysisDerived.probsL2 && (
                                        <div className="result-section result-section-detail">
                                            <div className="result-detail-head">
                                                <span className="result-detail-title">细分风格概率</span>
                                            </div>
                                            <div className="probability-bars">
                                                {Object.entries(analysisDerived.probsL2)
                                                    .sort((a, b) => b[1] - a[1])
                                                    .map(([label, prob]) => {
                                                        const isPredicted =
                                                            label === (analysisResult.level2?.label || analysisResult.style);
                                                        const w = probToPercent(prob);
                                                        return (
                                                            <div key={label} className={`probability-bar-item ${isPredicted ? 'predicted' : ''}`}>
                                                                <div className="probability-bar-label">{label}</div>
                                                                <div className="probability-bar-track">
                                                                    <div
                                                                        className="probability-bar-fill style-fill"
                                                                        style={{ width: `${Math.min(100, w)}%` }}
                                                                    />
                                                                </div>
                                                                <div className="probability-bar-value">{w.toFixed(1)}%</div>
                                                            </div>
                                                        );
                                                    })}
                                            </div>
                                        </div>
                                    )}

                                    {analysisResult.feature_dim && (
                                        <div className="result-meta">
                                            <span className="meta-item">特征维度: {analysisResult.feature_dim}</span>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="result-empty">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                        <path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" strokeLinecap="round" strokeLinejoin="round"/>
                                    </svg>
                                    <span>选择歌曲后点击分析</span>
                                    <span className="result-empty-hint">AI 将识别音乐流派并生成标签</span>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {/* Toast 提示 */}
            {toast.show && (
                <div className={`toast toast-${toast.type}`}>
                    {toast.type === 'success' && (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                    )}
                    {toast.type === 'warning' && (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                    )}
                    {toast.type === 'error' && (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <circle cx="12" cy="12" r="10"/>
                            <path d="M15 9l-6 6m0-6l6 6" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                    )}
                    <span>{toast.message}</span>
                </div>
            )}
        </div>
    );
}

export default AnalysisPage;
