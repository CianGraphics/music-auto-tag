/**
 * 主页 - 网易云热歌榜精选推荐（真实接口，非关键词搜索）
 * 支持搜索功能，可通过 searchKeyword prop 从导航栏传递搜索关键词
 */

import React, { useState, useEffect, useRef } from 'react';
import { fetchRecommendations, getSongDetail, addFavorite, removeFavorite, checkFavorite, searchSongs as apiSearchSongs } from '../api';
import { usePlayer } from '../context/PlayerContext';
import { refreshFavorites } from '../context/FavoritesContext';

const PLACEHOLDER_IMAGE = 'data:image/svg+xml;utf8,' + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150" viewBox="0 0 150 150">
  <rect width="150" height="150" fill="#e0e0e0"/>
  <text x="75" y="75" font-family="Arial" font-size="14" fill="#666" text-anchor="middle" dy=".4em">No Image</text>
</svg>
`);

function formatDuration(ms) {
    if (ms == null || Number.isNaN(ms)) return '--:--';
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function HomePage({ searchKeyword = '', onSearchClear }) {
    const { playSong, currentSong, setLikeState } = usePlayer();
    const [recommendations, setRecommendations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshSeed, setRefreshSeed] = useState(0);
    const [searchMode, setSearchMode] = useState(false);
    const [searchResults, setSearchResults] = useState([]);
    const [searchLoading, setSearchLoading] = useState(false);
    const [currentKeyword, setCurrentKeyword] = useState('');
    // 避免重复请求音频URL的标记
    const pendingSongIds = useRef(new Set());
    // 歌曲收藏状态 { songId: { isLiked, favoriteId } }
    const [likeStates, setLikeStates] = useState({});

    // 监听全局搜索事件
    useEffect(() => {
        const handleSearch = (e) => {
            if (e.detail?.keyword) {
                performSearch(e.detail.keyword);
            }
        };
        window.addEventListener('search-songs', handleSearch);
        return () => window.removeEventListener('search-songs', handleSearch);
    }, []);

    // 当 refreshSeed 变化时重新加载推荐
    useEffect(() => {
        if (!searchMode) {
            loadRecommendations();
        }
    }, [refreshSeed]);

    /**
     * 执行歌曲搜索
     * @param {string} keyword - 搜索关键词
     */
    const performSearch = async (keyword) => {
        if (!keyword.trim()) return;
        
        setSearchLoading(true);
        setSearchMode(true);
        setCurrentKeyword(keyword);
        setLoading(true);
        
        try {
            const results = await apiSearchSongs(keyword);
            setSearchResults(results || []);
            
            // 检查每首歌的收藏状态
            const states = {};
            for (const song of (results || [])) {
                states[song.id] = { isLiked: false, favoriteId: null };
            }
            setLikeStates(states);
        } catch (err) {
            console.error('搜索失败:', err);
            setSearchResults([]);
        } finally {
            setSearchLoading(false);
            setLoading(false);
        }
    };

    const loadRecommendations = async () => {
        setLoading(true);
        try {
            const results = await fetchRecommendations({ limit: 15, seed: refreshSeed });
            setRecommendations(results || []);

            // 检查每首歌的收藏状态
            const states = {};
            for (const song of (results || [])) {
                try {
                    const check = { isLiked: false, favoriteId: null }; // 网易云歌曲暂不支持收藏
                    states[song.id] = { isLiked: check.isLiked, favoriteId: check.favoriteId };
                } catch (e) {
                    states[song.id] = { isLiked: false, favoriteId: null };
                }
            }
            setLikeStates(states);
        } catch (err) {
            console.error('获取推荐失败:', err);
        } finally {
            setLoading(false);
        }
    };

    // 当 currentSong 变化时，同步 PlayerBar 的喜欢状态到 HomePage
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
            // 如果 currentSong 有收藏信息（从其他页面点击播放的），添加到本地状态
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

    const handleRefresh = () => {
        setRefreshSeed((prev) => prev + 1);
    };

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
            // 添加收藏（只支持本地歌曲）
            console.log('网易云歌曲暂不支持收藏，请上传本地音乐后收藏');
        }
    };

    const handleSongClick = async (song) => {
        // 获取当前歌曲的收藏状态
        const currentLikeState = likeStates[song.id] || { isLiked: false, favoriteId: null };
        
        // 根据当前模式选择数据源
        const songList = searchMode ? searchResults : recommendations;

        const playlist = songList.map(s => ({
            id: s.id,
            source: 'netease', // 网易云歌曲
            name: s.name,
            artist: s.artist,
            album: s.album,
            cover: s.cover,
            // 传递收藏状态
            isLike: likeStates[s.id]?.isLiked ?? false,
            favoriteId: likeStates[s.id]?.favoriteId ?? null,
        }));
        const index = songList.findIndex(s => s.id === song.id);

        // 立即播放（显示封面和基本信息），后台获取音频URL
        playSong({
            id: song.id,
            source: 'netease', // 网易云歌曲
            name: song.name,
            artist: song.artist,
            album: song.album,
            cover: song.cover,
            audioUrl: null, // 稍后更新
            duration: song.duration,
            // 传递收藏状态
            isLike: currentLikeState.isLiked,
            favoriteId: currentLikeState.favoriteId,
        }, playlist, index);

        // 如果该歌曲已经在获取中，跳过
        if (pendingSongIds.current.has(song.id)) return;
        pendingSongIds.current.add(song.id);

        // 后台获取音频URL
        try {
            const detail = await getSongDetail(song.id);
            if (detail?.audioUrl) {
                // 只有当前播放的歌曲仍然是这首歌时才更新URL
                playSong({
                    id: song.id,
                    source: 'netease', // 网易云歌曲
                    name: song.name,
                    artist: song.artist,
                    album: song.album,
                    cover: detail.coverUrl || song.cover,
                    audioUrl: detail.audioUrl,
                    duration: song.duration,
                    // 保持收藏状态
                    isLike: currentLikeState.isLiked,
                    favoriteId: currentLikeState.favoriteId,
                }, playlist, index);
            }
        } catch (err) {
            console.error('获取歌曲详情失败:', err);
        } finally {
            pendingSongIds.current.delete(song.id);
        }
    };

    // 处理清除搜索
    const handleClearSearch = () => {
        setSearchMode(false);
        setSearchResults([]);
        setCurrentKeyword('');
        if (onSearchClear) {
            onSearchClear();
        }
        loadRecommendations();
    };

    // 当前显示的歌曲列表
    const displaySongs = searchMode ? searchResults : recommendations;
    const isLoading = searchMode ? searchLoading : loading;

    return (
        <div className="home-page">
            <div className="recommendation-section">
                <h2 className="page-title">
                    <span>{searchMode ? `搜索"${currentKeyword}"` : '精选推荐'}</span>
                    <span className="page-title-actions">
                        {searchMode ? (
                            <button className="page-title-clear" onClick={handleClearSearch}>
                                清除搜索
                            </button>
                        ) : (
                            <button className="page-title-refresh" onClick={handleRefresh}>
                                换一换
                            </button>
                        )}
                    </span>
                </h2>

                {isLoading ? (
                    <div className="loading-text">加载中...</div>
                ) : displaySongs.length === 0 ? (
                    <div className="empty-text">
                        {searchMode ? '未找到相关歌曲' : '暂无推荐歌曲'}
                    </div>
                ) : (
                    <div className="song-list-cards">
                        {displaySongs.map((song) => (
                            <div
                                key={song.id}
                                className={`song-card-item ${currentSong?.id === song.id ? 'playing' : ''}`}
                            >
                                <div className="song-card-cover" onClick={() => handleSongClick(song)}>
                                    <img
                                        src={song.cover || PLACEHOLDER_IMAGE}
                                        alt=""
                                        onError={(e) => {
                                            e.target.src = PLACEHOLDER_IMAGE;
                                        }}
                                    />
                                    <div className="song-card-play-overlay">
                                        <svg viewBox="0 0 24 24" fill="currentColor">
                                            <path d="M8 5v14l11-7z"/>
                                        </svg>
                                    </div>
                                </div>
                                <div className="song-card-info">
                                    <div className="song-card-title" onClick={() => handleSongClick(song)} title={song.name}>
                                        {song.name}
                                    </div>
                                    <div className="song-card-artist" title={song.artist}>
                                        {song.artist}
                                    </div>
                                </div>
                                <button
                                    className={`song-card-like ${likeStates[song.id]?.isLiked ? 'active' : ''}`}
                                    onClick={(e) => handleLike(e, song)}
                                    title={likeStates[song.id]?.isLiked ? '取消收藏' : '收藏'}
                                >
                                    <svg viewBox="0 0 24 24" fill={likeStates[song.id]?.isLiked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                                        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
                                    </svg>
                                </button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

export default HomePage;
