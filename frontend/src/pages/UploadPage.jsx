/**
 * 本地上传页面
 */

import React, { useState, useRef, useEffect } from 'react';
import { uploadAudio } from '../api';
import { usePlayer } from '../context/PlayerContext';

function UploadPage() {
    const { playSong, currentSong } = usePlayer();
    const [uploadedFiles, setUploadedFiles] = useState([]);
    const [isDragging, setIsDragging] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [duplicateAlert, setDuplicateAlert] = useState({ show: false, message: '', timeout: 3000 });
    const fileInputRef = useRef(null);

    const handleDragEnter = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
    };

    const handleDragLeave = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.currentTarget.contains(e.relatedTarget)) return;
        setIsDragging(false);
    };

    const handleDragOver = (e) => {
        e.preventDefault();
        e.stopPropagation();
    };

    const handleDrop = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);

        const files = Array.from(e.dataTransfer.files).filter(
            file => file.type.startsWith('audio/')
        );

        if (files.length > 0) {
            await handleFiles(files);
        } else {
            setError('请拖拽音频文件（支持 mp3、wav、flac 等格式）');
        }
    };

    const handleFileSelect = async (e) => {
        const files = Array.from(e.target.files);
        if (files.length > 0) {
            await handleFiles(files);
        }
        e.target.value = '';
    };

    const handleFiles = async (files) => {
        setError(null);
        setLoading(true);

        // 逐个处理文件，检查重复
        const newFiles = [];
        const duplicateFiles = [];

        for (const file of files) {
            // 1. 先检查上传列表中是否已存在
            const existsInList = uploadedFiles.some(f => f.name === file.name);
            if (existsInList) {
                duplicateFiles.push(file.name);
                continue;
            }

            try {
                // 2. 上传到后端（后端会检查 cache 是否存在）
                const result = await uploadAudio(file);

                if (result.isDuplicate) {
                    // 3a. cache 中已存在，显示提示但仍添加到列表
                    setDuplicateAlert({
                        show: true,
                        message: `「${file.name}」已存在于缓存中`,
                        timeout: 3000
                    });
                }

                newFiles.push({
                    id: Date.now() + Math.random(),
                    name: file.name,
                    path: result.filePath,
                    size: file.size,
                    type: file.type,
                    uploadTime: new Date().toLocaleString(),
                    fromCache: result.isDuplicate,
                    dbId: result.dbId
                });
            } catch (err) {
                setError(err.message || '上传失败，请稍后重试');
            }
        }

        // 如果有重复文件（在上传列表中已存在），显示警告
        if (duplicateFiles.length > 0) {
            const msg = duplicateFiles.length === 1
                ? `「${duplicateFiles[0]}」已在上传列表中`
                : `「${duplicateFiles[0]}」等 ${duplicateFiles.length} 首歌曲已在上传列表中`;
            setDuplicateAlert({
                show: true,
                message: msg,
                timeout: 3000
            });
        }

        if (newFiles.length > 0) {
            setUploadedFiles(prev => [...newFiles, ...prev]);
        }

        setLoading(false);
    };

    const handleRemoveFile = (fileId) => {
        setUploadedFiles(prev => prev.filter(f => f.id !== fileId));
    };

    // 播放本地文件（使用全局播放器）
    const handlePlayFile = (file) => {
        const song = {
            id: file.id,
            name: file.name.replace(/\.[^.]+$/, ''), // 去掉扩展名作为歌名
            artist: '本地音乐',
            album: '本地文件',
            cover: null,
            audioUrl: file.path, // 后端返回的相对路径，如 /data/cache/xxx.mp3
            duration: null,
        };
        // 传入当前列表作为播放列表
        playSong(song, uploadedFiles, uploadedFiles.findIndex(f => f.id === file.id));
    };

    const formatFileSize = (bytes) => {
        if (bytes < 1024) return bytes + ' B';
        if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
        return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    };

    useEffect(() => {
        if (duplicateAlert.show) {
            const timer = setTimeout(() => {
                setDuplicateAlert(prev => ({ ...prev, show: false }));
            }, duplicateAlert.timeout);
            return () => clearTimeout(timer);
        }
    }, [duplicateAlert.show, duplicateAlert.timeout]);

    return (
        <div className="upload-page">
            <div className="upload-container">
                <h2 className="page-title">本地上传</h2>

                {/* 拖拽上传区域 */}
                <div
                    className={`upload-zone ${isDragging ? 'dragging' : ''}`}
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

                    <div className="upload-zone-content">
                        <div className="upload-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                <path d="M12 16V4m0 0L8 8m4-4l4 4" strokeLinecap="round" strokeLinejoin="round"/>
                                <path d="M3 15v4a2 2 0 002 2h14a2 2 0 002-2v-4" strokeLinecap="round"/>
                            </svg>
                        </div>
                        <div className="upload-text">
                            <span className="upload-main">将音频文件拖拽到此处</span>
                            <span className="upload-sub">或<span className="upload-link">点击选择文件</span></span>
                        </div>
                        <div className="upload-hint">支持 MP3、WAV、FLAC、AAC、M4A 等格式</div>
                    </div>

                    {loading && (
                        <div className="upload-loading">
                            <div className="loading-spinner"></div>
                            <span>上传中...</span>
                        </div>
                    )}
                </div>

                {error && (
                    <div className="error-message">
                        <span className="error-icon">!</span>
                        <span>{error}</span>
                    </div>
                )}

                {/* 已上传文件列表 */}
                <div className="file-list-section">
                    <div className="section-header">
                        <h3 className="section-title">
                            <span className="title-icon">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M9 19V6l12-3v13M9 19c0 1.1-.9 2-2 2s-2-.9-2-2 .9-2 2-2 2 .9 2 2zm12-3c0 1.1-.9 2-2 2s-2-.9-2-2 .9-2 2-2 2 .9 2 2z" strokeLinecap="round" strokeLinejoin="round"/>
                                </svg>
                            </span>
                            上传列表
                            <span className="file-count">{uploadedFiles.length}</span>
                        </h3>
                        {uploadedFiles.length > 0 && (
                            <button className="clear-all-btn" onClick={() => setUploadedFiles([])}>
                                清空全部
                            </button>
                        )}
                    </div>

                    {uploadedFiles.length === 0 ? (
                        <div className="empty-state">
                            <div className="empty-icon">
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                    <path d="M9 19V6l12-3v13" strokeLinecap="round" strokeLinejoin="round"/>
                                    <circle cx="6" cy="18" r="3"/>
                                    <circle cx="18" cy="15" r="3"/>
                                </svg>
                            </div>
                            <p>暂无上传文件</p>
                            <span>拖拽音频文件或点击上方区域开始上传</span>
                        </div>
                    ) : (
                        <div className="file-list">
                            {uploadedFiles.map((file) => (
                                <div
                                    key={file.id}
                                    className={`file-item ${currentSong?.id === file.id ? 'playing' : ''}`}
                                >
                                    <div className="file-cover">
                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                            <path d="M9 19V6l12-3v13" strokeLinecap="round" strokeLinejoin="round"/>
                                            <circle cx="6" cy="18" r="3"/>
                                            <circle cx="18" cy="15" r="3"/>
                                        </svg>
                                    </div>
                                    <div className="file-info">
                                        <div className="file-name" title={file.name}>{file.name}</div>
                                        <div className="file-meta">
                                            <span className="file-size">{formatFileSize(file.size)}</span>
                                            <span className="file-separator">|</span>
                                            <span className="file-time">{file.uploadTime}</span>
                                            {file.fromCache && <span className="cache-tag">缓存</span>}
                                        </div>
                                    </div>
                                    <div className="file-actions">
                                        <button
                                            className="file-action-btn play-btn"
                                            title="播放"
                                            onClick={() => handlePlayFile(file)}
                                        >
                                            <svg viewBox="0 0 24 24" fill="currentColor">
                                                <path d="M8 5v14l11-7z"/>
                                            </svg>
                                        </button>
                                        <button
                                            className="file-action-btn delete-btn"
                                            title="删除"
                                            onClick={() => handleRemoveFile(file.id)}
                                        >
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6h14z" strokeLinecap="round" strokeLinejoin="round"/>
                                            </svg>
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* 重复文件提示 */}
            {duplicateAlert.show && (
                <div className="duplicate-alert">
                    <span className="duplicate-icon">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round"/>
                        </svg>
                    </span>
                    <span className="duplicate-message">{duplicateAlert.message}</span>
                </div>
            )}
        </div>
    );
}

export default UploadPage;
