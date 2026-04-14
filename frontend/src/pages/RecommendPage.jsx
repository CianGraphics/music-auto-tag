/**
 * 个性化推荐页面
 * 
 * 逻辑说明：
 * 1. 用户收藏歌曲时自动预测标签
 * 2. 推荐时扫描已预测的歌曲进行匹配
 * 3. 无需手动"预测曲库"
 */

import React, { useState, useEffect } from 'react';
import { fetchPersonalizedRecommendations, fetchRecommendStats, refreshUserProfile } from '../api';
import { usePlayer } from '../context/PlayerContext';

const PLACEHOLDER_IMAGE = 'data:image/svg+xml;utf8,' + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150">
  <rect width="150" height="150" fill="#e0e0e0"/>
  <text x="75" y="75" font-family="Arial" font-size="14" fill="#666" text-anchor="middle" dy=".4em">Music</text>
</svg>
`);

// 流派颜色映射
const GENRE_COLORS = {
    blues: '#8B4513',
    classical: '#4B0082',
    country: '#DAA520',
    disco: '#FF6347',
    hiphop: '#8B0000',
    jazz: '#00008B',
    metal: '#2F4F4F',
    pop: '#FF69B4',
    reggae: '#228B22',
    rock: '#DC143C'
};

// 流派中文名映射
const GENRE_NAMES = {
    blues: '布鲁斯',
    classical: '古典',
    country: '乡村',
    disco: '迪斯科',
    hiphop: '嘻哈',
    jazz: '爵士',
    metal: '金属',
    pop: '流行',
    reggae: '雷鬼',
    rock: '摇滚'
};

function RecommendPage() {
    const { playSong, currentSong } = usePlayer();
    const [recommendations, setRecommendations] = useState([]);
    const [userProfile, setUserProfile] = useState(null);
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadingRecommend, setLoadingRecommend] = useState(false);
    const [error, setError] = useState(null);
    const [message, setMessage] = useState('');

    // 弹窗状态
    const [showTip, setShowTip] = useState(false);
    const [tipConfig, setTipConfig] = useState({
        type: 'info',
        title: '',
        content: '',
        actions: []
    });

    // 加载统计数据
    useEffect(() => {
        loadStats();
    }, []);

    // 检查并显示提示
    const checkAndShowTip = () => {
        if (!stats) return true;

        const { likedCount, likedPredictedCount, likedUnpredictedCount, candidateCount } = stats;

        // 情况1：完全没有收藏
        if (likedCount === 0) {
            setTipConfig({
                type: 'warning',
                title: '还没有收藏歌曲',
                content: '去个人曲库上传歌曲，然后在"喜欢的音乐"页面收藏它们，这样我才能了解你的音乐品味~',
                actions: [
                    {
                        text: '去上传歌曲',
                        type: 'primary',
                        onClick: () => {
                            setShowTip(false);
                            window.dispatchEvent(new CustomEvent('navigate', { detail: { page: 'library' } }));
                        }
                    },
                    { text: '暂不', type: 'default', onClick: () => setShowTip(false) }
                ]
            });
            setShowTip(true);
            return false;
        }

        // 情况2：收藏了但都没预测标签
        if (likedPredictedCount === 0 && likedUnpredictedCount > 0) {
            setTipConfig({
                type: 'info',
                title: '正在分析你的音乐...',
                content: `你收藏了 ${likedCount} 首歌曲，正在自动分析它们的风格标签，请稍后刷新重试~`,
                actions: [
                    { text: '刷新', type: 'primary', onClick: () => { setShowTip(false); loadStats(); } },
                    { text: '稍后', type: 'default', onClick: () => setShowTip(false) }
                ]
            });
            setShowTip(true);
            return false;
        }

        // 情况3：有收藏有预测，但没有可推荐的候选歌曲
        if (likedPredictedCount > 0 && candidateCount === 0) {
            setTipConfig({
                type: 'warning',
                title: '候选歌曲不足',
                content: `你收藏的歌曲风格都已了解，但曲库中还没有其他已预测的歌曲。继续上传更多歌曲，或者先去 AI 分析页面预测一些歌曲~`,
                actions: [
                    {
                        text: '去 AI 分析',
                        type: 'primary',
                        onClick: () => {
                            setShowTip(false);
                            window.dispatchEvent(new CustomEvent('navigate', { detail: { page: 'analysis' } }));
                        }
                    },
                    { text: '继续上传', type: 'default', onClick: () => {
                        setShowTip(false);
                        window.dispatchEvent(new CustomEvent('navigate', { detail: { page: 'library' } }));
                    } }
                ]
            });
            setShowTip(true);
            return false;
        }

        return true;
    };

    const loadStats = async () => {
        try {
            const data = await fetchRecommendStats();
            setStats(data);
        } catch (err) {
            console.error('加载统计失败:', err);
        }
    };

    // 生成推荐
    const handleGenerateRecommend = async () => {
        // 检查条件
        if (!checkAndShowTip()) {
            return;
        }
        
        setLoadingRecommend(true);
        setError(null);
        setMessage('');
        
        try {
            const data = await fetchPersonalizedRecommendations(30);
            setRecommendations(data.songs || []);
            setUserProfile(data.userProfile);
            setMessage(data.message || '');
            
            // 更新统计
            await loadStats();
        } catch (err) {
            console.error('加载推荐失败:', err);
            setError('加载推荐失败，请稍后重试');
        } finally {
            setLoadingRecommend(false);
            setLoading(false);
        }
    };

    // 刷新推荐
    const handleRefresh = async () => {
        await handleGenerateRecommend();
    };

    // 播放推荐歌曲
    const handlePlay = (song, index) => {
        const playlist = recommendations.map((s, i) => ({
            id: s.id,
            musicFileId: s.id,
            name: s.originalName || s.filename,
            artist: GENRE_NAMES[s.genre] || s.genre || '未知',
            album: s.style || '未知风格',
            cover: PLACEHOLDER_IMAGE,
            audioUrl: s.audioUrl,
            duration: null,
            isLike: false,
            favoriteId: null,
            source: 'recommendation'
        }));

        const songData = {
            id: song.id,
            musicFileId: song.id,
            name: song.originalName || song.filename,
            artist: GENRE_NAMES[song.genre] || song.genre || '未知',
            album: song.style || '未知风格',
            cover: PLACEHOLDER_IMAGE,
            audioUrl: song.audioUrl,
            duration: null,
            isLike: false,
            favoriteId: null,
            source: 'recommendation'
        };

        playSong(songData, playlist, index);
    };

    const getGenreColor = (genre) => GENRE_COLORS[genre] || '#666';
    const getGenreName = (genre) => GENRE_NAMES[genre] || genre;

    // 检查是否满足推荐条件（用于按钮样式）
    const canRecommend = stats && stats.likedPredictedCount > 0 && stats.candidateCount > 0;
    const hasRecommendations = recommendations.length > 0;

    return (
        <div className="recommend-page">
            {/* 页面标题 */}
            <div className="page-header">
                <div className="header-left">
                    <h2 className="page-title">个性推荐</h2>
                    <span className="song-count">
                        {hasRecommendations ? `${recommendations.length} 首推荐歌曲` : `${stats?.candidateCount || 0} 首可推荐`}
                    </span>
                </div>
                <div className="header-right">
                    {hasRecommendations && (
                        <button 
                            className="refresh-btn" 
                            onClick={handleRefresh}
                            disabled={loadingRecommend}
                        >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" 
                                style={{ animation: loadingRecommend ? 'spin 1s linear infinite' : 'none' }}>
                                <path d="M23 4v6h-6M1 20v-6h6" strokeLinecap="round" strokeLinejoin="round"/>
                                <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>
                            换一批
                        </button>
                    )}
                    <button 
                        className={`recommend-btn ${canRecommend ? 'active' : ''}`}
                        onClick={handleGenerateRecommend}
                        disabled={loadingRecommend}
                    >
                        {loadingRecommend ? (
                            <>
                                <div className="loading-spinner-sm"></div>
                                生成中...
                            </>
                        ) : hasRecommendations ? (
                            <>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill="currentColor"/>
                                </svg>
                                重新生成
                            </>
                        ) : (
                            <>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" fill="currentColor"/>
                                </svg>
                                生成推荐
                            </>
                        )}
                    </button>
                </div>
            </div>

            {/* 统计卡片 */}
            <div className="recommend-stats">
                <div className="stat-card">
                    <div className="stat-icon">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" fill="currentColor"/>
                        </svg>
                    </div>
                    <div className="stat-content">
                        <div className="stat-value">{stats?.likedCount || 0}</div>
                        <div className="stat-label">收藏歌曲</div>
                    </div>
                </div>
                <div className="stat-card">
                    <div className="stat-icon">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <circle cx="12" cy="12" r="10"/>
                            <path d="M12 6v6l4 2"/>
                        </svg>
                    </div>
                    <div className="stat-content">
                        <div className="stat-value">{stats?.likedPredictedCount || 0}</div>
                        <div className="stat-label">已预测</div>
                    </div>
                </div>
                <div className="stat-card">
                    <div className="stat-icon warning">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <circle cx="12" cy="12" r="10"/>
                            <path d="M12 8v4m0 4h.01"/>
                        </svg>
                    </div>
                    <div className="stat-content">
                        <div className="stat-value">{stats?.likedUnpredictedCount || 0}</div>
                        <div className="stat-label">待预测</div>
                    </div>
                </div>
                <div className="stat-card">
                    <div className="stat-icon success">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/>
                            <polyline points="22 4 12 14.01 9 11.01"/>
                        </svg>
                    </div>
                    <div className="stat-content">
                        <div className="stat-value">{stats?.candidateCount || 0}</div>
                        <div className="stat-label">可推荐</div>
                    </div>
                </div>
            </div>

            {/* 用户偏好画像 */}
            {userProfile && hasRecommendations && (
                <div className="user-profile-card">
                    <div className="profile-header">
                        <h3>你的音乐品味</h3>
                    </div>
                    <div className="profile-content">
                        <div className="profile-section">
                            <h4>流派偏好</h4>
                            <div className="genre-tags">
                                {Object.entries(userProfile.genreWeights || {})
                                    .sort((a, b) => b[1] - a[1])
                                    .slice(0, 6)
                                    .map(([genre, weight]) => (
                                        <span 
                                            key={genre} 
                                            className="genre-tag"
                                            style={{ backgroundColor: getGenreColor(genre) }}
                                        >
                                            {getGenreName(genre)} {Math.round(weight * 100)}%
                                        </span>
                                    ))}
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* 提示信息 */}
            {message && !loading && (
                <div className="recommend-message">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="10"/>
                        <path d="M12 16v-4m0-4h.01"/>
                    </svg>
                    <span>{message}</span>
                </div>
            )}

            {/* 推荐列表 */}
            <div className="recommend-content">
                {/* 初始状态：未生成推荐 */}
                {!hasRecommendations && !loadingRecommend && (
                    <div className="empty-state">
                        <div className="empty-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>
                            </svg>
                        </div>
                        <span>点击「生成推荐」获取个性化推荐</span>
                        <span className="empty-hint">
                            {!canRecommend 
                                ? '收藏更多歌曲后即可获得推荐'
                                : '基于你的收藏偏好为你推荐歌曲'}
                        </span>
                        {!canRecommend && (
                            <button 
                                className="start-btn" 
                                onClick={() => window.dispatchEvent(new CustomEvent('navigate', { detail: { page: 'library' } }))}
                            >
                                去上传歌曲
                            </button>
                        )}
                    </div>
                )}

                {/* 加载状态 */}
                {loadingRecommend && (
                    <div className="loading-state">
                        <div className="loading-spinner"></div>
                        <span>正在分析你的音乐品味...</span>
                    </div>
                )}

                {/* 错误状态 */}
                {error && (
                    <div className="error-state">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                            <circle cx="12" cy="12" r="10"/>
                            <path d="M12 8v4m0 4h.01"/>
                        </svg>
                        <span>{error}</span>
                        <button onClick={handleRefresh}>重试</button>
                    </div>
                )}

                {/* 推荐列表 */}
                {hasRecommendations && !loadingRecommend && (
                    <div className="recommend-list">
                        {recommendations.map((song, index) => {
                            const isPlaying = currentSong?.id === song.id;
                            
                            return (
                                <div 
                                    key={song.id}
                                    className={`recommend-item ${isPlaying ? 'playing' : ''}`}
                                    onClick={() => handlePlay(song, index)}
                                >
                                    <div className="item-rank">{index + 1}</div>
                                    <div className="item-play">
                                        {isPlaying ? (
                                            <svg viewBox="0 0 24 24" fill="currentColor" className="playing-icon">
                                                <rect x="4" y="4" width="3" height="16" rx="1">
                                                    <animate attributeName="height" values="16;8;16" dur="0.8s" repeatCount="indefinite"/>
                                                    <animate attributeName="y" values="4;8;4" dur="0.8s" repeatCount="indefinite"/>
                                                </rect>
                                                <rect x="10.5" y="4" width="3" height="16" rx="1">
                                                    <animate attributeName="height" values="8;16;8" dur="0.8s" repeatCount="indefinite"/>
                                                    <animate attributeName="y" values="8;4;8" dur="0.8s" repeatCount="indefinite"/>
                                                </rect>
                                                <rect x="17" y="4" width="3" height="16" rx="1">
                                                    <animate attributeName="height" values="12;6;12" dur="0.8s" repeatCount="indefinite"/>
                                                    <animate attributeName="y" values="6;9;6" dur="0.8s" repeatCount="indefinite"/>
                                                </rect>
                                            </svg>
                                        ) : (
                                            <svg viewBox="0 0 24 24" fill="currentColor">
                                                <path d="M8 5v14l11-7z"/>
                                            </svg>
                                        )}
                                    </div>
                                    <div className="item-info">
                                        <div className="item-name" title={song.originalName || song.filename}>
                                            {song.originalName || song.filename}
                                        </div>
                                        <div className="item-meta">
                                            <span 
                                                className="item-genre"
                                                style={{ backgroundColor: getGenreColor(song.genre) }}
                                            >
                                                {getGenreName(song.genre)}
                                            </span>
                                            <span className="item-style">{song.style}</span>
                                        </div>
                                    </div>
                                    <div className="item-reason">{song.matchReason}</div>
                                    <div className="item-score">
                                        <span className="score-value">{song.score}</span>
                                        <span className="score-label">匹配度</span>
                                    </div>
                                    {isPlaying && <span className="playing-badge">播放中</span>}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            <style>{`
                @keyframes spin {
                    from { transform: rotate(0deg); }
                    to { transform: rotate(360deg); }
                }
            `}</style>

            {/* 提示弹窗 */}
            {showTip && (
                <div className="tip-modal-overlay" onClick={() => setShowTip(false)}>
                    <div className="tip-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="tip-modal-icon">
                            {tipConfig.type === 'warning' ? (
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
                                    <line x1="12" y1="9" x2="12" y2="13"/>
                                    <line x1="12" y1="17" x2="12.01" y2="17"/>
                                </svg>
                            ) : (
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <circle cx="12" cy="12" r="10"/>
                                    <path d="M12 16v-4m0-4h.01"/>
                                </svg>
                            )}
                        </div>
                        <h3 className="tip-modal-title">{tipConfig.title}</h3>
                        <p className="tip-modal-content">{tipConfig.content}</p>
                        <div className="tip-modal-actions">
                            {tipConfig.actions.map((action, index) => (
                                <button
                                    key={index}
                                    className={`tip-action-btn ${action.type === 'primary' ? 'primary' : ''}`}
                                    onClick={action.onClick}
                                >
                                    {action.text}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default RecommendPage;