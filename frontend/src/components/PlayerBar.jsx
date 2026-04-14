/**
 * 底部播放器组件
 */
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { usePlayer } from '../context/PlayerContext';
import { downloadAudio, getProxyAudioUrl } from '../api';

// ---- SVG 图标 ----
const PlayIcon = () => (
    <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M8 5v14l11-7z"/>
    </svg>
);
const PauseIcon = () => (
    <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
    </svg>
);
const PrevIcon = () => (
    <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/>
    </svg>
);
const NextIcon = () => (
    <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/>
    </svg>
);
const HeartOutlineIcon = () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
    </svg>
);
const HeartFilledIcon = () => (
    <svg viewBox="0 0 24 24" fill="currentColor">
        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
    </svg>
);
const DownloadIcon = () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M12 16V4m0 0L8 8m4-4l4 4" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M3 15v4a2 2 0 002 2h14a2 2 0 002-2v-4" strokeLinecap="round"/>
    </svg>
);
const ShareIcon = () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8M16 6l-4-4-4 4M12 2v13" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
);
const VolumeIcon = () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07" strokeLinecap="round"/>
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14" strokeLinecap="round"/>
    </svg>
);
const VolumeMuteIcon = () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" stroke="none"/>
        <line x1="23" y1="9" x2="17" y2="15" strokeLinecap="round"/>
        <line x1="17" y1="9" x2="23" y2="15" strokeLinecap="round"/>
    </svg>
);
const ListIcon = () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <line x1="8" y1="6" x2="21" y2="6" strokeLinecap="round"/>
        <line x1="8" y1="12" x2="21" y2="12" strokeLinecap="round"/>
        <line x1="8" y1="18" x2="21" y2="18" strokeLinecap="round"/>
        <line x1="3" y1="6" x2="3.01" y2="6" strokeLinecap="round"/>
        <line x1="3" y1="12" x2="3.01" y2="12" strokeLinecap="round"/>
        <line x1="3" y1="18" x2="3.01" y2="18" strokeLinecap="round"/>
    </svg>
);
const CloseIcon = () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <line x1="18" y1="6" x2="6" y2="18" strokeLinecap="round"/>
        <line x1="6" y1="6" x2="18" y2="18" strokeLinecap="round"/>
    </svg>
);
const DefaultCover = () => (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M9 19V6l12-3v13" strokeLinecap="round" strokeLinejoin="round"/>
        <circle cx="6" cy="18" r="3"/>
        <circle cx="18" cy="15" r="3"/>
    </svg>
);

// ---- 音量弹窗（支持拖拽） ----
function VolumePopup({ volume, isMuted, onSetVolume, onToggleMute }) {
    const [popupPos, setPopupPos] = useState({ x: -120, y: 0 }); // 相对按钮的偏移
    const [dragging, setDragging] = useState(false);
    const [draggingSlider, setDraggingSlider] = useState(false);
    const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
    const popupRef = useRef(null);
    const sliderRef = useRef(null);

    const effectiveVolume = isMuted ? 0 : volume;

    // 拖拽整个弹窗
    const handleMouseDown = useCallback((e) => {
        if (e.target.closest('.volume-slider-wrap') || e.target.closest('.volume-mute-btn')) return;
        setDragging(true);
        setDragOffset({
            x: e.clientX - popupPos.x,
            y: e.clientY - popupPos.y,
        });
        e.preventDefault();
    }, [popupPos]);

    useEffect(() => {
        if (!dragging) return;
        const handleMouseMove = (e) => {
            setPopupPos({
                x: e.clientX - dragOffset.x,
                y: e.clientY - dragOffset.y,
            });
        };
        const handleMouseUp = () => setDragging(false);
        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp);
        return () => {
            document.removeEventListener('mousemove', handleMouseMove);
            document.removeEventListener('mouseup', handleMouseUp);
        };
    }, [dragging, dragOffset]);

    // 滑块拖拽
    const handleSliderMouseDown = useCallback((e) => {
        e.stopPropagation();
        setDraggingSlider(true);
        // 立即设置音量
        if (sliderRef.current) {
            const rect = sliderRef.current.getBoundingClientRect();
            const percent = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            onSetVolume(percent);
        }
    }, [onSetVolume]);

    useEffect(() => {
        if (!draggingSlider) return;
        const handleMouseMove = (e) => {
            if (!sliderRef.current) return;
            const rect = sliderRef.current.getBoundingClientRect();
            const percent = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            onSetVolume(percent);
        };
        const handleMouseUp = () => setDraggingSlider(false);
        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp);
        return () => {
            document.removeEventListener('mousemove', handleMouseMove);
            document.removeEventListener('mouseup', handleMouseUp);
        };
    }, [draggingSlider, onSetVolume]);

    return (
        <div
            ref={popupRef}
            className={`volume-popup ${dragging ? 'dragging' : ''}`}
            style={{ right: `calc(100% + ${popupPos.x}px)`, bottom: `calc(100% + ${popupPos.y}px)` }}
            onMouseDown={handleMouseDown}
        >
            <div className="volume-popup-track">
                <button className="volume-mute-btn" onClick={onToggleMute} title={isMuted ? '取消静音' : '静音'}>
                    {isMuted || volume === 0 ? <VolumeMuteIcon /> : <VolumeIcon />}
                </button>
                <div className="volume-slider-wrap">
                    <div
                        className="volume-slider"
                        ref={sliderRef}
                        onMouseDown={handleSliderMouseDown}
                    >
                        <div className="volume-fill" style={{ width: `${effectiveVolume * 100}%` }} />
                        <div className="volume-handle" style={{ left: `${effectiveVolume * 100}%` }} />
                    </div>
                </div>
                <span className="volume-value">{Math.round(effectiveVolume * 100)}%</span>
            </div>
        </div>
    );
}

// ---- 播放列表弹窗 ----
function PlaylistPopup({ playlist, currentIndex, onPlay, onClose }) {
    const listRef = useRef(null);

    // 当前播放项滚动到可见区域
    useEffect(() => {
        if (currentIndex >= 0 && listRef.current) {
            const items = listRef.current.querySelectorAll('.playlist-item');
            if (items[currentIndex]) {
                items[currentIndex].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
        }
    }, [currentIndex]);

    return (
        <div className="playlist-popup" ref={listRef}>
            <div className="playlist-popup-header">
                <h3 className="playlist-popup-title">
                    播放列表
                    <span className="playlist-popup-count">({playlist.length})</span>
                </h3>
                <button className="playlist-popup-close" onClick={onClose}>
                    <CloseIcon />
                </button>
            </div>
            <div className="playlist-popup-list">
                {playlist.length === 0 ? (
                    <div className="playlist-popup-empty">
                        <ListIcon />
                        <span>播放列表为空</span>
                    </div>
                ) : (
                    playlist.map((song, index) => (
                        <div
                            key={song.id || index}
                            className={`playlist-item ${index === currentIndex ? 'playing' : ''}`}
                            onClick={() => {
                                onPlay(song, playlist, index);
                                onClose();
                            }}
                        >
                            <span className="playlist-item-index">
                                {index === currentIndex ? (
                                    <span className="playing-indicator">▶</span>
                                ) : (
                                    index + 1
                                )}
                            </span>
                            <span className="playlist-item-name">{song.name}</span>
                            <span className="playlist-item-artist">{song.artist || '未知歌手'}</span>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}

// ---- 主播放器组件 ----
function PlayerBar() {
    const {
        currentSong,
        playlist,
        isPlaying,
        audioLoading,
        currentTime,
        duration,
        volume,
        isMuted,
        isLike,
        currentIndex,
        togglePlay,
        playPrev,
        playNext,
        playSong,
        seekTo,
        setVolume,
        toggleMute,
        toggleLike,
        formatTime,
    } = usePlayer();

    const [showVolumePopup, setShowVolumePopup] = useState(false);
    const [showPlaylistPopup, setShowPlaylistPopup] = useState(false);
    const [shareLink, setShareLink] = useState('');
    const [showShareToast, setShowShareToast] = useState(false);
    const [downloading, setDownloading] = useState(false);

    const volumeBtnRef = useRef(null);
    const listBtnRef = useRef(null);
    const progressBarRef = useRef(null);

    // 点击外部关闭弹窗
    useEffect(() => {
        const handleClick = (e) => {
            if (showVolumePopup && volumeBtnRef.current && !volumeBtnRef.current.contains(e.target) && !e.target.closest('.volume-popup')) {
                setShowVolumePopup(false);
            }
            if (showPlaylistPopup && listBtnRef.current && !listBtnRef.current.contains(e.target) && !e.target.closest('.playlist-popup')) {
                setShowPlaylistPopup(false);
            }
        };
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, [showVolumePopup, showPlaylistPopup]);

    // 点击进度条跳转
    const handleProgressClick = useCallback((e) => {
        if (!progressBarRef.current || !duration) return;
        const rect = progressBarRef.current.getBoundingClientRect();
        const percent = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        seekTo(percent * duration);
    }, [duration, seekTo]);

    // 下载音频
    const handleDownload = useCallback(async () => {
        if (!currentSong?.audioUrl || downloading) return;
        setDownloading(true);
        try {
            const filename = currentSong.name
                ? currentSong.name.replace(/[\\/:*?"<>|]/g, '_') + '.mp3'
                : 'music.mp3';
            await downloadAudio(currentSong.audioUrl, filename);
        } catch (err) {
            console.error('下载失败:', err);
        } finally {
            setDownloading(false);
        }
    }, [currentSong, downloading]);

    // 分享功能
    const handleShare = useCallback(() => {
        if (!currentSong) return;
        const shareText = `分享歌曲：${currentSong.name} - ${currentSong.artist || '未知歌手'}`;
        const shareData = { title: currentSong.name, text: shareText, url: window.location.href };

        if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
            navigator.share(shareData).catch(() => fallbackShare());
        } else {
            fallbackShare();
        }
    }, [currentSong]);

    const fallbackShare = useCallback(() => {
        const shareUrl = `${window.location.href}?song=${encodeURIComponent(currentSong?.name || '')}`;
        navigator.clipboard.writeText(shareUrl).then(() => {
            setShowShareToast(true);
            setTimeout(() => setShowShareToast(false), 2000);
        }).catch(() => {
            setShareLink(shareUrl);
        });
    }, [currentSong]);

    const progressPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

    return (
        <>
            <div className="player">
                {/* 左侧 */}
                <div className="player-left">
                    <div className={`player-cover ${currentSong ? 'has-song' : ''}`}>
                        {currentSong?.cover ? (
                            <img src={currentSong.cover} alt={currentSong?.name} />
                        ) : (
                            <DefaultCover />
                        )}
                    </div>
                    <div className="player-info">
                        <div className="player-song-info">
                            <span className="player-name">
                                {currentSong?.name || '未选择歌曲'}
                                {audioLoading && (
                                    <span className="player-loading-hint">加载中…</span>
                                )}
                            </span>
                            {currentSong?.artist && (
                                <span className="player-artist">{currentSong.artist}</span>
                            )}
                        </div>
                        <div className="player-actions">
                            <button
                                className={`player-action-btn like-btn ${isLike ? 'active' : ''}`}
                                onClick={toggleLike}
                                title="喜欢"
                            >
                                {isLike ? <HeartFilledIcon /> : <HeartOutlineIcon />}
                            </button>
                            <button
                                className="player-action-btn download-btn"
                                onClick={handleDownload}
                                disabled={!currentSong?.audioUrl || downloading}
                                title="下载"
                            >
                                <DownloadIcon />
                            </button>
                            <button
                                className="player-action-btn share-btn"
                                onClick={handleShare}
                                disabled={!currentSong}
                                title="分享"
                            >
                                <ShareIcon />
                            </button>
                        </div>
                    </div>
                </div>

                {/* 中间 */}
                <div className="player-center">
                    <div className="player-controls">
                        <button className="player-btn player-prev" onClick={playPrev} disabled={!currentSong} title="上一首">
                            <PrevIcon />
                        </button>
                        <button
                            className="player-btn player-play"
                            onClick={togglePlay}
                            disabled={!currentSong}
                            title={isPlaying ? '暂停' : '播放'}
                        >
                            {audioLoading ? (
                                <span className="loading-spinner-sm" />
                            ) : isPlaying ? <PauseIcon /> : <PlayIcon />}
                        </button>
                        <button className="player-btn player-next" onClick={playNext} disabled={!currentSong} title="下一首">
                            <NextIcon />
                        </button>
                    </div>
                    <div className="player-progress">
                        <span className="time-current">{formatTime(currentTime)}</span>
                        <div
                            className="progress-bar"
                            ref={progressBarRef}
                            onClick={handleProgressClick}
                        >
                            <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
                            <div className="progress-handle" style={{ left: `${progressPercent}%` }} />
                        </div>
                        <span className="time-total">{formatTime(duration)}</span>
                    </div>
                </div>

                {/* 右侧 */}
                <div className="player-right">
                    <div className="volume-btn-wrap" ref={volumeBtnRef}>
                        <button
                            className="player-action-btn volume-btn"
                            onClick={() => setShowVolumePopup(!showVolumePopup)}
                            title="音量"
                        >
                            {isMuted || volume === 0 ? <VolumeMuteIcon /> : <VolumeIcon />}
                        </button>
                        {showVolumePopup && (
                            <VolumePopup
                                volume={volume}
                                isMuted={isMuted}
                                onSetVolume={setVolume}
                                onToggleMute={toggleMute}
                            />
                        )}
                    </div>
                    <div className="list-btn-wrap" ref={listBtnRef}>
                        <button
                            className={`player-action-btn playlist-btn ${showPlaylistPopup ? 'active' : ''}`}
                            onClick={() => setShowPlaylistPopup(!showPlaylistPopup)}
                            title="播放列表"
                        >
                            <ListIcon />
                            {playlist.length > 0 && (
                                <span className="playlist-count">{playlist.length}</span>
                            )}
                        </button>
                        {showPlaylistPopup && (
                            <PlaylistPopup
                                playlist={playlist}
                                currentIndex={currentIndex}
                                onPlay={playSong}
                                onClose={() => setShowPlaylistPopup(false)}
                            />
                        )}
                    </div>
                </div>
            </div>

            {/* 分享提示 */}
            {showShareToast && (
                <div className="share-toast">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                    链接已复制到剪贴板
                </div>
            )}

            {/* 分享弹窗 */}
            {shareLink && (
                <div className="share-modal" onClick={() => setShareLink('')}>
                    <div className="share-modal-content" onClick={(e) => e.stopPropagation()}>
                        <h3>分享链接</h3>
                        <p>复制以下链接分享给好友：</p>
                        <input type="text" value={shareLink} readOnly onClick={(e) => e.target.select()} />
                        <div className="share-modal-actions">
                            <button onClick={() => {
                                navigator.clipboard.writeText(shareLink);
                                setShowShareToast(true);
                                setTimeout(() => { setShowShareToast(false); setShareLink(''); }, 1500);
                            }}>
                                复制链接
                            </button>
                            <button onClick={() => setShareLink('')}>关闭</button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}

export default PlayerBar;
