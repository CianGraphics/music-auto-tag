/**
 * 网易云歌单分析页面
 * - 通过歌单ID获取网易云歌单中的歌曲
 * - 对每首歌进行曲风分析
 * - 支持多条件筛选
 */

import React, { useState, useCallback, useMemo } from 'react';
import { fetchPlaylistSongs, fetchSongGenreInfo } from '../api';
import { usePlayer } from '../context/PlayerContext';

const PLACEHOLDER_IMAGE = 'data:image/svg+xml;utf8,' + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150">
  <rect width="150" height="150" fill="#e0e0e0"/>
  <text x="75" y="75" font-family="Arial" font-size="14" fill="#666" text-anchor="middle" dy=".4em">No Image</text>
</svg>
`);

const GENRE_COLORS = {
    '流行': '#FF6B6B', '摇滚': '#4ECDC4', '民谣': '#95E1D3', '电子': '#A855F7',
    '说唱': '#F59E0B', '爵士': '#3B82F6', '古典': '#EC4899', 'R&B': '#8B5CF6',
    '华语': '#10B981', '日语': '#F97316', '英语': '#6366F1', '韩语': '#EF4444',
    'default': '#6B7280'
};

function getTagColor(tag) {
    return GENRE_COLORS[tag] || GENRE_COLORS.default;
}

function PlaylistAnalysisPage() {
    const { playSong } = usePlayer();
    const [playlistId, setPlaylistId] = useState('');
    const [playlistInfo, setPlaylistInfo] = useState(null);
    const [songs, setSongs] = useState([]);
    const [loading, setLoading] = useState(false);
    const [analyzing, setAnalyzing] = useState(false);
    const [progress, setProgress] = useState({ current: 0, total: 0 });
    const [analysisResults, setAnalysisResults] = useState({});
    const [toast, setToast] = useState({ show: false, message: '', type: 'success' });
    const [filters, setFilters] = useState({ songTags: [], songBizTags: [], languages: [] });
    const [bpmRange, setBpmRange] = useState({ min: 0, max: 300 });
    const [selectedSong, setSelectedSong] = useState(null);
    const [currentSongId, setCurrentSongId] = useState(null);

    const showToast = useCallback((message, type = 'success') => {
        setToast({ show: true, message, type });
        setTimeout(() => setToast({ show: false, message: '', type: 'success' }), 3000);
    }, []);

    const handleLoadPlaylist = async () => {
        if (!playlistId.trim()) {
            showToast('请输入歌单ID', 'warning');
            return;
        }
        setLoading(true);
        setPlaylistInfo(null);
        setSongs([]);
        setAnalysisResults({});
        setProgress({ current: 0, total: 0 });
        try {
            const result = await fetchPlaylistSongs(playlistId.trim());
            setPlaylistInfo(result.playlistInfo);
            setSongs(result.songs);
            showToast('成功加载 ' + result.songs.length + ' 首歌曲');
        } catch (error) {
            showToast('加载歌单失败', 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleAnalyze = async () => {
        if (songs.length === 0) return;
        setAnalyzing(true);
        setProgress({ current: 0, total: songs.length });
        const results = {};
        for (let i = 0; i < songs.length; i++) {
            const song = songs[i];
            try {
                const result = await fetchSongGenreInfo(song.id);
                results[song.id] = result;
            } catch {
                results[song.id] = { songId: song.id, songTag: [], songBizTag: [], language: [], bpm: null };
            }
            setAnalysisResults({ ...results });
            setProgress({ current: i + 1, total: songs.length });
            if (i < songs.length - 1) {
                await new Promise(resolve => setTimeout(resolve, 200));
            }
        }
        setAnalyzing(false);
        showToast('分析完成');
    };

    const availableFilters = useMemo(() => {
        const songTagsSet = new Set();
        const songBizTagsSet = new Set();
        const languagesSet = new Set();
        let bpmMin = Infinity;
        let bpmMax = -Infinity;
        Object.values(analysisResults).forEach(r => {
            if (r.songTag) r.songTag.forEach(t => songTagsSet.add(t));
            if (r.songBizTag) r.songBizTag.forEach(t => songBizTagsSet.add(t));
            if (r.language) r.language.forEach(l => languagesSet.add(l));
            if (r.bpm) {
                const b = parseInt(r.bpm);
                if (b > 0) {
                    bpmMin = Math.min(bpmMin, b);
                    bpmMax = Math.max(bpmMax, b);
                }
            }
        });
        return {
            songTags: Array.from(songTagsSet).sort(),
            songBizTags: Array.from(songBizTagsSet).sort(),
            languages: Array.from(languagesSet).sort(),
            bpmRange: { min: bpmMin === Infinity ? 0 : bpmMin, max: bpmMax === -Infinity ? 300 : bpmMax }
        };
    }, [analysisResults]);

    const filteredSongs = useMemo(() => {
        const hasFilters = filters.songTags.length > 0 || filters.songBizTags.length > 0 || filters.languages.length > 0 || bpmRange.min > 0 || bpmRange.max < 300;
        if (!hasFilters) return songs;
        return songs.filter(song => {
            const r = analysisResults[song.id];
            if (!r) return false;
            if (filters.songTags.length > 0 && !filters.songTags.some(t => (r.songTag || []).includes(t))) return false;
            if (filters.songBizTags.length > 0 && !filters.songBizTags.some(t => (r.songBizTag || []).includes(t))) return false;
            if (filters.languages.length > 0 && !filters.languages.some(l => (r.language || []).includes(l))) return false;
            if (r.bpm) {
                const b = parseInt(r.bpm);
                if (b > 0 && (b < bpmRange.min || b > bpmRange.max)) return false;
            }
            return true;
        });
    }, [songs, analysisResults, filters, bpmRange]);

    const toggleFilter = (type, value) => {
        setFilters(prev => {
            const arr = prev[type];
            const idx = arr.indexOf(value);
            if (idx === -1) {
                return { ...prev, [type]: [...arr, value] };
            }
            return { ...prev, [type]: arr.filter(v => v !== value) };
        });
    };

    const clearFilters = () => {
        setFilters({ songTags: [], songBizTags: [], languages: [] });
        setBpmRange({ min: 0, max: 300 });
    };

    const handlePlaySong = (song) => {
        setCurrentSongId(song.id);
        const list = songs.map(s => ({ id: s.id, source: 'netease', name: s.name, artist: s.artist, album: s.album, cover: s.cover }));
        playSong(song, list, songs.findIndex(s => s.id === song.id));
    };

    const hasActiveFilters = filters.songTags.length > 0 || filters.songBizTags.length > 0 || filters.languages.length > 0 || bpmRange.min > 0 || bpmRange.max < 300;
    const analyzedCount = Object.keys(analysisResults).length;

    return (
        <div className="playlist-analysis-page">
            <div className="page-header">
                <h2 className="page-title">网易云歌单分析</h2>
            </div>

            <div className="playlist-analysis-content">
                <div className="left-panel">
                    <div className="panel-card playlist-input-panel">
                        <div className="panel-header">
                            <div className="panel-title">
                                <div className="panel-title-icon">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M9 19V6l12-3v13" strokeLinecap="round" strokeLinejoin="round"/>
                                        <circle cx="6" cy="18" r="3"/><circle cx="18" cy="15" r="3"/>
                                    </svg>
                                </div>
                                输入歌单ID
                            </div>
                        </div>
                        <div className="playlist-input-container">
                            <div className="playlist-input-row">
                                <input type="text" className="playlist-id-input" placeholder="请输入网易云歌单ID..." value={playlistId} onChange={e => setPlaylistId(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleLoadPlaylist()} />
                                <button className="load-playlist-btn" onClick={handleLoadPlaylist} disabled={loading}>
                                    {loading ? '加载中...' : '加载歌单'}
                                </button>
                            </div>
                            <div className="playlist-input-hint">例如：https://music.163.com/#/playlist?id=123456 中的 123456</div>
                        </div>
                    </div>

                    {playlistInfo && (
                        <div className="panel-card playlist-info-panel">
                            <div className="playlist-info-content">
                                <div className="playlist-cover">
                                    <img src={playlistInfo.cover || PLACEHOLDER_IMAGE} alt={playlistInfo.name} onError={e => e.target.src = PLACEHOLDER_IMAGE} />
                                </div>
                                <div className="playlist-details">
                                    <div className="playlist-name">{playlistInfo.name}</div>
                                    <div className="playlist-meta">
                                        <span>创建者：{playlistInfo.creator}</span>
                                        <span>歌曲数：{playlistInfo.trackCount}</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="panel-card songs-panel">
                        <div className="panel-header">
                            <div className="panel-title">
                                <div className="panel-title-icon">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M9 19V6l12-3v13" strokeLinecap="round" strokeLinejoin="round"/>
                                        <circle cx="6" cy="18" r="3"/><circle cx="18" cy="15" r="3"/>
                                    </svg>
                                </div>
                                歌曲列表
                                <span className="song-count">{filteredSongs.length !== songs.length ? filteredSongs.length + '/' + songs.length : songs.length}</span>
                            </div>
                            {songs.length > 0 && (
                                <button className="analyze-btn-small" onClick={handleAnalyze} disabled={analyzing}>
                                    {analyzing ? (
                                        <>
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="btn-spinner">
                                                <path d="M12 2v4m0 12v4M4.93 4.93l2.83 2.83m8.48 8.48l2.83 2.83M2 12h4m12 0h4M4.93 19.07l2.83-2.83m8.48-8.48l2.83-2.83" strokeLinecap="round"/>
                                            </svg>
                                            分析中...
                                        </>
                                    ) : (
                                        <>
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                                <path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" strokeLinecap="round" strokeLinejoin="round"/>
                                            </svg>
                                            分析曲风
                                        </>
                                    )}
                                </button>
                            )}
                        </div>

                        {analyzing && (
                            <div className="analysis-progress">
                                <div className="progress-bar">
                                    <div className="progress-fill" style={{ width: (progress.current / progress.total * 100) + '%' }} />
                                </div>
                                <div className="progress-text">分析中：{progress.current}/{progress.total}</div>
                            </div>
                        )}
                        {!analyzing && analyzedCount > 0 && (
                            <div className="analysis-summary">已分析 {analyzedCount}/{songs.length} 首</div>
                        )}

                        <div className="song-list-container">
                            {songs.length === 0 ? (
                                <div className="empty-list">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="empty-list-icon">
                                        <path d="M9 19V6l12-3v13" strokeLinecap="round" strokeLinejoin="round"/>
                                        <circle cx="6" cy="18" r="3"/><circle cx="18" cy="15" r="3"/>
                                    </svg>
                                    <span>请输入歌单ID加载歌曲</span>
                                </div>
                            ) : filteredSongs.length === 0 ? (
                                <div className="empty-list">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="empty-list-icon">
                                        <circle cx="11" cy="11" r="8"/>
                                        <path d="M21 21l-4.35-4.35" strokeLinecap="round"/>
                                    </svg>
                                    <span>没有符合条件的歌曲</span>
                                </div>
                            ) : filteredSongs.map(song => {
                                const r = analysisResults[song.id];
                                const isAnalyzed = !!r;
                                return (
                                    <div key={song.id} className={'song-item' + (currentSongId === song.id ? ' playing' : '')}>
                                        <div className="song-cover" onClick={() => handlePlaySong(song)}>
                                            <img src={song.cover || PLACEHOLDER_IMAGE} alt="" onError={e => e.target.src = PLACEHOLDER_IMAGE} />
                                            <div className="song-cover-overlay">
                                                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                                            </div>
                                        </div>
                                        <div className="song-info" onClick={() => setSelectedSong(song)}>
                                            <div className="song-name">{song.name}</div>
                                            <div className="song-artist">{song.artist}</div>
                                            {isAnalyzed && r && (
                                                <div className="song-tags-mini">
                                                    {r.songTag && r.songTag.slice(0, 2).map(t => (
                                                        <span key={t} className="tag-mini" style={{ backgroundColor: getTagColor(t) + '20', color: getTagColor(t) }}>{t}</span>
                                                    ))}
                                                    {r.language && r.language.slice(0, 1).map(l => (
                                                        <span key={l} className="tag-mini tag-lang">{l}</span>
                                                    ))}
                                                    {r.bpm && <span className="tag-mini tag-bpm">{r.bpm}</span>}
                                                </div>
                                            )}
                                        </div>
                                        {!isAnalyzed && <div className="song-not-analyzed">未分析</div>}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                <div className="right-panel">
                    <div className="panel-card filter-panel">
                        <div className="panel-header">
                            <div className="panel-title">
                                <div className="panel-title-icon">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z" strokeLinecap="round" strokeLinejoin="round"/>
                                    </svg>
                                </div>
                                筛选条件
                            </div>
                            {hasActiveFilters && <button className="clear-filters-btn" onClick={clearFilters}>清除</button>}
                        </div>
                        <div className="filter-container">
                            {availableFilters.songTags.length > 0 && (
                                <div className="filter-section">
                                    <div className="filter-section-title">曲风</div>
                                    <div className="filter-tags">
                                        {availableFilters.songTags.map(t => (
                                            <button key={t} className={'filter-tag' + (filters.songTags.includes(t) ? ' active' : '')} onClick={() => toggleFilter('songTags', t)}>{t}</button>
                                        ))}
                                    </div>
                                </div>
                            )}
                            {availableFilters.songBizTags.length > 0 && (
                                <div className="filter-section">
                                    <div className="filter-section-title">标签</div>
                                    <div className="filter-tags">
                                        {availableFilters.songBizTags.map(t => (
                                            <button key={t} className={'filter-tag' + (filters.songBizTags.includes(t) ? ' active' : '')} onClick={() => toggleFilter('songBizTags', t)}>{t}</button>
                                        ))}
                                    </div>
                                </div>
                            )}
                            {availableFilters.languages.length > 0 && (
                                <div className="filter-section">
                                    <div className="filter-section-title">语种</div>
                                    <div className="filter-tags">
                                        {availableFilters.languages.map(l => (
                                            <button key={l} className={'filter-tag' + (filters.languages.includes(l) ? ' active' : '')} onClick={() => toggleFilter('languages', l)}>{l}</button>
                                        ))}
                                    </div>
                                </div>
                            )}
                            {availableFilters.bpmRange.max > availableFilters.bpmRange.min && (
                                <div className="filter-section">
                                    <div className="filter-section-title">BPM {bpmRange.min}-{bpmRange.max}</div>
                                    <div className="bpm-range-container">
                                        <input type="range" min={availableFilters.bpmRange.min} max={availableFilters.bpmRange.max} value={bpmRange.min} onChange={e => setBpmRange(p => ({ ...p, min: parseInt(e.target.value) }))} className="bpm-range-input" />
                                        <input type="range" min={availableFilters.bpmRange.min} max={availableFilters.bpmRange.max} value={bpmRange.max} onChange={e => setBpmRange(p => ({ ...p, max: parseInt(e.target.value) }))} className="bpm-range-input" />
                                    </div>
                                </div>
                            )}
                            {analyzedCount === 0 && <div className="filter-empty"><span>分析后即可筛选</span></div>}
                        </div>
                    </div>

                    <div className="panel-card detail-panel">
                        <div className="panel-header">
                            <div className="panel-title">
                                <div className="panel-title-icon">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                                        <circle cx="12" cy="12" r="10"/>
                                        <path d="M12 16v-4m0-4h.01" strokeLinecap="round"/>
                                    </svg>
                                </div>
                                歌曲详情
                            </div>
                        </div>
                        <div className="detail-container">
                            {selectedSong ? (
                                <div className="detail-card">
                                    <div className="detail-song-header">
                                        <div className="detail-cover">
                                            <img src={selectedSong.cover || PLACEHOLDER_IMAGE} alt={selectedSong.name} onError={e => e.target.src = PLACEHOLDER_IMAGE} />
                                        </div>
                                        <div className="detail-song-info">
                                            <div className="detail-song-name">{selectedSong.name}</div>
                                            <div className="detail-song-artist">{selectedSong.artist}</div>
                                            <div className="detail-song-album">{selectedSong.album}</div>
                                        </div>
                                    </div>
                                    {analysisResults[selectedSong.id] ? (
                                        <div className="detail-analysis">
                                            <div className="detail-section">
                                                <div className="detail-section-title">曲风</div>
                                                <div className="detail-tags">
                                                    {(analysisResults[selectedSong.id].songTag || []).map(t => (
                                                        <span key={t} className="detail-tag tag-genre" style={{ backgroundColor: getTagColor(t) + '20', color: getTagColor(t) }}>{t}</span>
                                                    ))}
                                                    {(!analysisResults[selectedSong.id].songTag || analysisResults[selectedSong.id].songTag.length === 0) && <span className="detail-tag-empty">暂无</span>}
                                                </div>
                                            </div>
                                            <div className="detail-section">
                                                <div className="detail-section-title">标签</div>
                                                <div className="detail-tags">
                                                    {(analysisResults[selectedSong.id].songBizTag || []).map(t => (
                                                        <span key={t} className="detail-tag tag-biz">{t}</span>
                                                    ))}
                                                    {(!analysisResults[selectedSong.id].songBizTag || analysisResults[selectedSong.id].songBizTag.length === 0) && <span className="detail-tag-empty">暂无</span>}
                                                </div>
                                            </div>
                                            <div className="detail-section">
                                                <div className="detail-section-title">语种</div>
                                                <div className="detail-tags">
                                                    {(analysisResults[selectedSong.id].language || []).map(l => (
                                                        <span key={l} className="detail-tag tag-lang">{l}</span>
                                                    ))}
                                                    {(!analysisResults[selectedSong.id].language || analysisResults[selectedSong.id].language.length === 0) && <span className="detail-tag-empty">暂无</span>}
                                                </div>
                                            </div>
                                            <div className="detail-section">
                                                <div className="detail-section-title">BPM</div>
                                                <div className="detail-bpm">
                                                    {analysisResults[selectedSong.id].bpm ? (
                                                        <>
                                                            <span className="detail-bpm-value">{analysisResults[selectedSong.id].bpm}</span>
                                                            <span className="detail-bpm-unit"> BPM</span>
                                                        </>
                                                    ) : <span className="detail-tag-empty">暂无</span>}
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="detail-not-analyzed">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                                <circle cx="12" cy="12" r="10"/>
                                                <path d="M12 8v4m0 4h.01" strokeLinecap="round"/>
                                            </svg>
                                            <span>该歌曲尚未分析</span>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div className="detail-empty">
                                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                                        <path d="M9 19V6l12-3v13" strokeLinecap="round" strokeLinejoin="round"/>
                                        <circle cx="6" cy="18" r="3"/><circle cx="18" cy="15" r="3"/>
                                    </svg>
                                    <span>点击歌曲查看详情</span>
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {toast.show && (
                <div className={'toast toast-' + toast.type}>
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

export default PlaylistAnalysisPage;
