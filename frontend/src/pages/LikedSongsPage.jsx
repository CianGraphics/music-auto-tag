/**
 * 喜欢的音乐页面
 */

import React, { useState, useEffect } from 'react';
import { fetchFavorites, removeFavorite } from '../api';
import { usePlayer } from '../context/PlayerContext';
import { useFavorites } from '../context/FavoritesContext';

const PLACEHOLDER_IMAGE = 'data:image/svg+xml;utf8,' + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150" viewBox="0 0 150 150">
  <rect width="150" height="150" fill="#e0e0e0"/>
  <text x="75" y="75" font-family="Arial" font-size="14" fill="#666" text-anchor="middle" dy=".4em">No Image</text>
</svg>
`);

function formatDate(dateString) {
    if (!dateString) return '';
    const date = new Date(dateString);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function formatFileSize(bytes) {
    if (!bytes) return '—';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function LikedSongsPage() {
    const { playSong, currentSong, setLikeState } = usePlayer();
    const { refreshKey } = useFavorites();
    const [favorites, setFavorites] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        loadFavorites();
    }, [refreshKey]);

    const loadFavorites = async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await fetchFavorites();
            setFavorites(data);
        } catch (err) {
            console.error('加载收藏失败:', err);
            setError('加载收藏列表失败');
        } finally {
            setLoading(false);
        }
    };

    const handlePlay = (favorite, index) => {
        // 新设计只支持本地歌曲
        const playlist = favorites.map(f => ({
            id: f.music_file_id,
            musicFileId: f.music_file_id,
            name: f.original_name || f.filename,
            artist: '本地音乐',
            cover: null,
            audioUrl: f.file_path,
            favoriteId: f.id,
            isLike: true,
            source: 'local'
        }));

        const songData = {
            id: favorite.music_file_id,
            musicFileId: favorite.music_file_id,
            name: favorite.original_name || favorite.filename,
            artist: '本地音乐',
            cover: null,
            audioUrl: favorite.file_path,
            favoriteId: favorite.id,
            isLike: true,
            source: 'local'
        };

        playSong(songData, playlist, index);
    };

    const handleUnlike = async (e, favorite) => {
        e.stopPropagation();
        if (!favorite.id) return;

        const favoriteIdToRemove = favorite.id;
        const songId = favorite.music_file_id;

        try {
            await removeFavorite(favoriteIdToRemove);
            setFavorites(prev => prev.filter(f => f.id !== favoriteIdToRemove));

            // 同步 PlayerContext 的状态
            if (currentSong && currentSong.id === songId) {
                setLikeState(false, null);
            }

            // 刷新收藏列表
            refreshFavorites();
        } catch (err) {
            console.error('取消收藏失败:', err);
        }
    };

    const getSongName = (favorite) => {
        return favorite.original_name || favorite.filename || '未知歌曲';
    };

    const getArtist = (favorite) => {
        return '本地音乐';
    };

    const getCover = (favorite) => {
        return PLACEHOLDER_IMAGE;
    };

    return (
        <div className="home-page liked-songs-page">
            <div className="recommendation-section">
                <h2 className="page-title">
                    <span>喜欢的音乐</span>
                    <span className="page-title-count">({favorites.length})</span>
                </h2>

                {loading ? (
                    <div className="loading-text">加载中...</div>
                ) : error ? (
                    <div className="error-text">{error}</div>
                ) : favorites.length === 0 ? (
                    <div className="empty-state">
                        <div className="empty-icon">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                            </svg>
                        </div>
                        <p>还没有收藏任何歌曲</p>
                        <p className="empty-hint">点击歌曲列表中的心形图标即可收藏</p>
                    </div>
                ) : (
                    <div className="song-list-cards">
                        {favorites.map((favorite, index) => (
                            <div
                                key={favorite.id}
                                className={`song-card-item ${currentSong?.id === favorite.music_file_id ? 'playing' : ''}`}
                            >
                                <div className="song-card-cover" onClick={() => handlePlay(favorite, index)}>
                                    <img
                                        src={getCover(favorite)}
                                        alt=""
                                        onError={(e) => { e.target.src = PLACEHOLDER_IMAGE; }}
                                    />
                                    <div className="song-card-play-overlay">
                                        <svg viewBox="0 0 24 24" fill="currentColor">
                                            <path d="M8 5v14l11-7z"/>
                                        </svg>
                                    </div>
                                </div>
                                <div className="song-card-info">
                                    <div className="song-card-title" onClick={() => handlePlay(favorite, index)} title={getSongName(favorite)}>
                                        {getSongName(favorite)}
                                    </div>
                                    <div className="song-card-artist" title={getArtist(favorite)}>
                                        {getArtist(favorite)}
                                    </div>
                                </div>
                                <button
                                    className="song-card-like active"
                                    onClick={(e) => handleUnlike(e, favorite)}
                                    title="取消收藏"
                                >
                                    <svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2">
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

export default LikedSongsPage;
