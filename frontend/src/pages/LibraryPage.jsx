/**
 * 个人曲库管理页面
 * 
 * 功能说明：
 * - 展示个人曲库中的所有歌曲
 * - 支持播放、删除、搜索等功能
 * - 从数据库 music_files 表获取数据
 */

import React, { useState, useEffect, useMemo } from 'react';
import { fetchLibrary, deleteFromLibrary, checkFavorite, addFavorite, removeFavorite } from '../api';
import { usePlayer } from '../context/PlayerContext';
import { refreshFavorites } from '../context/FavoritesContext';

const PLACEHOLDER_IMAGE = 'data:image/svg+xml;utf8,' + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150">
  <rect width="150" height="150" fill="#e0e0e0"/>
  <text x="75" y="75" font-family="Arial" font-size="14" fill="#666" text-anchor="middle" dy=".4em">No Image</text>
</svg>
`);

function formatFileSize(bytes) {
    if (!bytes) return '—';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function formatDate(dateString) {
    if (!dateString) return '—';
    const date = new Date(dateString);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function formatDuration(ms) {
    if (ms == null || Number.isNaN(ms)) return '--:--';
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function LibraryPage() {
    const { playSong, currentSong, setLikeState } = usePlayer();
    const [songs, setSongs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [searchKeyword, setSearchKeyword] = useState('');
    const [sortBy, setSortBy] = useState('uploadedAt'); // uploadedAt, name, size
    const [sortOrder, setSortOrder] = useState('desc'); // asc, desc
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const [selectedSongs, setSelectedSongs] = useState(new Set());
    const [isSelecting, setIsSelecting] = useState(false);
    const [likeStates, setLikeStates] = useState({});
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 20;

    // 加载歌曲列表
    useEffect(() => {
        loadSongs();
    }, []);

    // 当 currentSong 变化时，同步 PlayerBar 的喜欢状态
    useEffect(() => {
        if (!currentSong) return;

        const songId = currentSong.id;

        if (likeStates[songId] !== undefined) {
            const currentLikeState = likeStates[songId];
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

    const loadSongs = async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await fetchLibrary();
            setSongs(data);

            // 检查每首歌的收藏状态
            const states = {};
            for (const song of data) {
                try {
                    const check = await checkFavorite(song.id);
                    states[song.id] = { isLiked: check.isLiked, favoriteId: check.favoriteId };
                } catch (e) {
                    states[song.id] = { isLiked: false, favoriteId: null };
                }
            }
            setLikeStates(states);
        } catch (err) {
            console.error('加载曲库失败:', err);
            setError('加载曲库失败，请稍后重试');
        } finally {
            setLoading(false);
        }
    };

    // 显示提示
    const showToast = (message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast(prev => ({ ...prev, show: false })), 3000);
    };

    // 过滤和排序歌曲
    const filteredAndSortedSongs = useMemo(() => {
        let result = [...songs];

        // 搜索过滤
        if (searchKeyword) {
            const keyword = searchKeyword.toLowerCase();
            result = result.filter(song =>
                (song.name || '').toLowerCase().includes(keyword) ||
                (song.original_name || '').toLowerCase().includes(keyword) ||
                (song.filename || '').toLowerCase().includes(keyword)
            );
        }

        // 排序
        result.sort((a, b) => {
            let aVal, bVal;
            switch (sortBy) {
                case 'name':
                    aVal = (a.name || a.original_name || a.filename || '').toLowerCase();
                    bVal = (b.name || b.original_name || b.filename || '').toLowerCase();
                    return sortOrder === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
                case 'size':
                    aVal = a.file_size || 0;
                    bVal = b.file_size || 0;
                    return sortOrder === 'asc' ? aVal - bVal : bVal - aVal;
                case 'uploadedAt':
                default:
                    aVal = new Date(a.uploaded_at || 0).getTime();
                    bVal = new Date(b.uploaded_at || 0).getTime();
                    return sortOrder === 'asc' ? aVal - bVal : bVal - aVal;
            }
        });

        return result;
    }, [songs, searchKeyword, sortBy, sortOrder]);

    // 分页
    const totalPages = Math.ceil(filteredAndSortedSongs.length / itemsPerPage);
    const paginatedSongs = useMemo(() => {
        const start = (currentPage - 1) * itemsPerPage;
        return filteredAndSortedSongs.slice(start, start + itemsPerPage);
    }, [filteredAndSortedSongs, currentPage]);

    // 播放歌曲
    const handlePlay = (song, index) => {
        const currentLikeState = likeStates[song.id] || { isLiked: false, favoriteId: null };

        // 构建播放列表
        const playlist = filteredAndSortedSongs.map((s, i) => ({
            id: s.id,
            musicFileId: s.id, // 数据库ID用于收藏
            name: s.name || s.original_name || s.filename,
            artist: '本地音乐',
            album: '本地文件',
            cover: PLACEHOLDER_IMAGE,
            audioUrl: s.file_path,
            duration: null,
            isLike: likeStates[s.id]?.isLiked ?? false,
            favoriteId: likeStates[s.id]?.favoriteId ?? null,
            source: 'local'
        }));

        // 构建当前歌曲对象
        const songData = {
            id: song.id,
            musicFileId: song.id, // 数据库ID用于收藏
            name: song.name || song.original_name || song.filename,
            artist: '本地音乐',
            album: '本地文件',
            cover: PLACEHOLDER_IMAGE,
            audioUrl: song.file_path,
            duration: null,
            isLike: currentLikeState.isLiked,
            favoriteId: currentLikeState.favoriteId,
            source: 'local'
        };

        playSong(songData, playlist, index);
    };

    // 处理收藏/取消收藏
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
                if (currentSong && currentSong.id === song.id) {
                    setLikeState(false, null);
                }
                refreshFavorites();
                showToast('已取消收藏');
            } catch (err) {
                console.error('取消收藏失败:', err);
                showToast('取消收藏失败', 'error');
            }
        } else {
            // 添加收藏
            try {
                const result = await addFavorite(song.id);
                setLikeStates(prev => ({
                    ...prev,
                    [song.id]: { isLiked: true, favoriteId: result.favoriteId }
                }));
                if (currentSong && currentSong.id === song.id) {
                    setLikeState(true, result.favoriteId);
                }
                refreshFavorites();
                showToast('已添加收藏');
            } catch (err) {
                console.error('添加收藏失败:', err);
                showToast('添加收藏失败', 'error');
            }
        }
    };

    // 删除歌曲
    const handleDelete = async (e, song) => {
        e.stopPropagation();
        
        if (!confirm(`确定要删除「${song.name || song.filename}」吗？此操作不可恢复。`)) {
            return;
        }

        try {
            await deleteFromLibrary(song.id);
            setSongs(prev => prev.filter(s => s.id !== song.id));
            showToast('删除成功');
        } catch (err) {
            console.error('删除失败:', err);
            showToast('删除失败', 'error');
        }
    };

    // 批量删除
    const handleBatchDelete = async () => {
        if (selectedSongs.size === 0) return;

        const songNames = songs
            .filter(s => selectedSongs.has(s.id))
            .map(s => s.name || s.filename)
            .slice(0, 3)
            .join('、');
        
        const moreCount = selectedSongs.size > 3 ? `等 ${selectedSongs.size} 首` : '';
        
        if (!confirm(`确定要删除选中的 ${selectedSongs.size} 首歌曲吗？此操作不可恢复。`)) {
            return;
        }

        let deletedCount = 0;
        for (const id of selectedSongs) {
            try {
                await deleteFromLibrary(id);
                deletedCount++;
            } catch (err) {
                console.error('删除失败:', err);
            }
        }

        setSongs(prev => prev.filter(s => !selectedSongs.has(s.id)));
        setSelectedSongs(new Set());
        setIsSelecting(false);
        showToast(`已删除 ${deletedCount} 首歌曲`);
    };

    // 切换选中状态
    const toggleSelect = (songId) => {
        setSelectedSongs(prev => {
            const newSet = new Set(prev);
            if (newSet.has(songId)) {
                newSet.delete(songId);
            } else {
                newSet.add(songId);
            }
            return newSet;
        });
    };

    // 全选/取消全选
    const toggleSelectAll = () => {
        if (selectedSongs.size === paginatedSongs.length) {
            setSelectedSongs(new Set());
        } else {
            setSelectedSongs(new Set(paginatedSongs.map(s => s.id)));
        }
    };

    // 获取歌曲名称
    const getSongName = (song) => {
        return song.name || song.original_name || song.filename || '未知歌曲';
    };

    return (
        <div className="library-page">
            <div className="page-header">
                <h2 className="page-title">个人曲库</h2>
                <span className="song-count">{filteredAndSortedSongs.length} 首歌曲</span>
            </div>

            {/* 工具栏 */}
            <div className="library-toolbar">
                <div className="toolbar-left">
                    <div className="search-box">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="search-icon">
                            <circle cx="11" cy="11" r="8"/>
                            <path d="M21 21l-4.35-4.35" strokeLinecap="round"/>
                        </svg>
                        <input
                            type="text"
                            placeholder="搜索歌曲..."
                            value={searchKeyword}
                            onChange={(e) => {
                                setSearchKeyword(e.target.value);
                                setCurrentPage(1);
                            }}
                            className="search-input"
                        />
                        {searchKeyword && (
                            <button className="search-clear" onClick={() => setSearchKeyword('')}>
                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                    <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round"/>
                                </svg>
                            </button>
                        )}
                    </div>
                </div>

                <div className="toolbar-right">
                    <div className="sort-box">
                        <span className="sort-label">排序：</span>
                        <select
                            value={sortBy}
                            onChange={(e) => setSortBy(e.target.value)}
                            className="sort-select"
                        >
                            <option value="uploadedAt">上传时间</option>
                            <option value="name">歌曲名称</option>
                            <option value="size">文件大小</option>
                        </select>
                        <button
                            className="sort-order-btn"
                            onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
                            title={sortOrder === 'asc' ? '升序' : '降序'}
                        >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                                style={{ transform: sortOrder === 'asc' ? 'rotate(180deg)' : 'none' }}>
                                <path d="M12 5v14M5 12l7 7 7-7" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>
                        </button>
                    </div>

                    <button
                        className={`select-btn ${isSelecting ? 'active' : ''}`}
                        onClick={() => {
                            setIsSelecting(prev => !prev);
                            if (isSelecting) setSelectedSongs(new Set());
                        }}
                    >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M9 11l3 3L22 4" strokeLinecap="round" strokeLinejoin="round"/>
                            <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" strokeLinecap="round"/>
                        </svg>
                        选择
                    </button>

                    {isSelecting && selectedSongs.size > 0 && (
                        <button className="delete-batch-btn" onClick={handleBatchDelete}>
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                <path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6h14z" strokeLinecap="round"/>
                            </svg>
                            删除 ({selectedSongs.size})
                        </button>
                    )}
                </div>
            </div>

            {/* 内容区域 */}
            <div className="library-content">
                {loading ? (
                    <div className="loading-state">
                        <div className="loading-spinner"></div>
                        <span>加载中...</span>
                    </div>
                ) : error ? (
                    <div className="error-state">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                            <circle cx="12" cy="12" r="10"/>
                            <path d="M12 8v4m0 4h.01" strokeLinecap="round"/>
                        </svg>
                        <span>{error}</span>
                        <button onClick={loadSongs}>重试</button>
                    </div>
                ) : filteredAndSortedSongs.length === 0 ? (
                    <div className="empty-state">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                            <path d="M9 19V6l12-3v13" strokeLinecap="round" strokeLinejoin="round"/>
                            <circle cx="6" cy="18" r="3"/>
                            <circle cx="18" cy="15" r="3"/>
                        </svg>
                        {searchKeyword ? (
                            <>
                                <span>未找到匹配的歌曲</span>
                                <span className="empty-hint">尝试其他关键词</span>
                            </>
                        ) : (
                            <>
                                <span>曲库为空</span>
                                <span className="empty-hint">上传音频文件即可开始管理</span>
                            </>
                        )}
                    </div>
                ) : (
                    <>
                        {/* 表头 */}
                        <div className="song-table-header">
                            <div className="col-checkbox">
                                {isSelecting && (
                                    <input
                                        type="checkbox"
                                        checked={selectedSongs.size === paginatedSongs.length && paginatedSongs.length > 0}
                                        onChange={toggleSelectAll}
                                    />
                                )}
                            </div>
                            <div className="col-play"></div>
                            <div className="col-name">歌曲</div>
                            <div className="col-artist">歌手</div>
                            <div className="col-album">专辑</div>
                            <div className="col-duration">时长</div>
                            <div className="col-size">大小</div>
                            <div className="col-date">上传时间</div>
                            <div className="col-actions">操作</div>
                        </div>

                        {/* 歌曲列表 */}
                        <div className="song-table-body">
                            {paginatedSongs.map((song, index) => {
                                const globalIndex = (currentPage - 1) * itemsPerPage + index;
                                const isPlaying = currentSong?.id === song.id;
                                const isSelected = selectedSongs.has(song.id);
                                const songName = getSongName(song);

                                return (
                                    <div
                                        key={song.id}
                                        className={`song-row ${isPlaying ? 'playing' : ''} ${isSelected ? 'selected' : ''}`}
                                        onClick={() => !isSelecting && handlePlay(song, globalIndex)}
                                    >
                                        <div className="col-checkbox">
                                            {isSelecting && (
                                                <input
                                                    type="checkbox"
                                                    checked={isSelected}
                                                    onChange={() => toggleSelect(song.id)}
                                                    onClick={(e) => e.stopPropagation()}
                                                />
                                            )}
                                        </div>
                                        <div className="col-play">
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
                                                <svg viewBox="0 0 24 24" fill="currentColor" className="play-icon">
                                                    <path d="M8 5v14l11-7z"/>
                                                </svg>
                                            )}
                                        </div>
                                        <div className="col-name">
                                            <div className="song-cover">
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                                    <path d="M9 19V6l12-3v13" strokeLinecap="round" strokeLinejoin="round"/>
                                                    <circle cx="6" cy="18" r="3"/>
                                                    <circle cx="18" cy="15" r="3"/>
                                                </svg>
                                            </div>
                                            <span className="song-name" title={songName}>{songName}</span>
                                            {isPlaying && <span className="playing-badge">播放中</span>}
                                        </div>
                                        <div className="col-artist">本地音乐</div>
                                        <div className="col-album">本地文件</div>
                                        <div className="col-duration">--:--</div>
                                        <div className="col-size">{formatFileSize(song.file_size)}</div>
                                        <div className="col-date">{formatDate(song.uploaded_at)}</div>
                                        <div className="col-actions" onClick={(e) => e.stopPropagation()}>
                                            <button
                                                className={`action-btn like-btn ${likeStates[song.id]?.isLiked ? 'active' : ''}`}
                                                onClick={(e) => handleLike(e, song)}
                                                title={likeStates[song.id]?.isLiked ? '取消收藏' : '收藏'}
                                            >
                                                <svg viewBox="0 0 24 24" fill={likeStates[song.id]?.isLiked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2">
                                                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
                                                </svg>
                                            </button>
                                            <button
                                                className="action-btn delete-btn"
                                                onClick={(e) => handleDelete(e, song)}
                                                title="删除"
                                            >
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                    <path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6h14z" strokeLinecap="round"/>
                                                </svg>
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {/* 分页 */}
                        {totalPages > 1 && (
                            <div className="pagination">
                                <button
                                    className="page-btn"
                                    disabled={currentPage === 1}
                                    onClick={() => setCurrentPage(prev => prev - 1)}
                                >
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M15 18l-6-6 6-6" strokeLinecap="round" strokeLinejoin="round"/>
                                    </svg>
                                </button>
                                <span className="page-info">
                                    第 {currentPage} / {totalPages} 页
                                </span>
                                <button
                                    className="page-btn"
                                    disabled={currentPage === totalPages}
                                    onClick={() => setCurrentPage(prev => prev + 1)}
                                >
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M9 18l6-6-6-6" strokeLinecap="round" strokeLinejoin="round"/>
                                    </svg>
                                </button>
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* Toast 提示 */}
            {toast.show && (
                <div className={`toast toast-${toast.type}`}>
                    {toast.type === 'success' && (
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round"/>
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

export default LibraryPage;
