/**
 * 播放器全局状态管理
 */
import React, { createContext, useContext, useReducer, useRef, useEffect, useCallback } from 'react';
import { getProxyAudioUrl, addFavorite, removeFavorite, checkFavorite } from '../api';

const PlayerContext = createContext(null);

// 初始状态
const initialState = {
    currentSong: null,       // 当前歌曲 { id, name, artist, cover, audioUrl, album, duration, source, favoriteId }
    playlist: [],            // 播放列表
    isPlaying: false,        // 是否播放中
    audioLoading: false,      // 音频 URL 加载中（待 fetch 完成后才真正播放）
    currentTime: 0,          // 当前播放时间（秒）
    duration: 0,             // 歌曲总时长（秒）
    volume: 0.8,             // 音量 0-1
    isMuted: false,          // 是否静音
    isLike: false,           // 是否喜欢
    favoriteId: null,         // 收藏记录ID（用于取消收藏）
    currentIndex: -1,        // 当前歌曲在播放列表中的索引
};

// Action 类型
const ACTIONS = {
    SET_SONG: 'SET_SONG',
    SET_PLAYLIST: 'SET_PLAYLIST',
    PLAY: 'PLAY',
    PAUSE: 'PAUSE',
    TOGGLE_PLAY: 'TOGGLE_PLAY',
    SET_CURRENT_TIME: 'SET_CURRENT_TIME',
    SET_DURATION: 'SET_DURATION',
    SET_VOLUME: 'SET_VOLUME',
    TOGGLE_MUTE: 'TOGGLE_MUTE',
    TOGGLE_LIKE: 'TOGGLE_LIKE',
    SET_LIKE_STATE: 'SET_LIKE_STATE',
    NEXT: 'NEXT',
    PREV: 'PREV',
    CLEAR: 'CLEAR',
    SET_AUDIO_LOADING: 'SET_AUDIO_LOADING',
};

function playerReducer(state, action) {
    switch (action.type) {
        case ACTIONS.SET_SONG: {
            const { song, playlist, index } = action.payload;
            const hasAudio = Boolean(song?.audioUrl);
            // 切换歌曲时重置收藏状态，等外部同步后再更新
            return {
                ...state,
                currentSong: song,
                playlist: playlist || state.playlist,
                currentIndex: index !== undefined ? index : state.currentIndex,
                // 如果还没有 audioUrl，不立即播放；标记为加载中，等 URL 就绪后再播
                isPlaying: hasAudio,
                audioLoading: !hasAudio,
                currentTime: 0,
                // 新歌曲的收藏状态需要外部同步，默认设为未喜欢
                isLike: song?.isLike ?? false,
                favoriteId: song?.favoriteId ?? null,
            };
        }
        case ACTIONS.SET_PLAYLIST:
            return { ...state, playlist: action.payload };
        case ACTIONS.PLAY:
            return { ...state, isPlaying: true };
        case ACTIONS.PAUSE:
            return { ...state, isPlaying: false };
        case ACTIONS.TOGGLE_PLAY:
            return { ...state, isPlaying: !state.isPlaying };
        case ACTIONS.SET_CURRENT_TIME:
            return { ...state, currentTime: action.payload };
        case ACTIONS.SET_DURATION:
            return { ...state, duration: action.payload };
        case ACTIONS.SET_VOLUME:
            return { ...state, volume: action.payload, isMuted: action.payload === 0 };
        case ACTIONS.TOGGLE_MUTE:
            return { ...state, isMuted: !state.isMuted };
        case ACTIONS.TOGGLE_LIKE:
            return { ...state, isLike: !state.isLike };
        case ACTIONS.SET_LIKE_STATE:
            return { ...state, isLike: action.payload.isLike, favoriteId: action.payload.favoriteId };
        case ACTIONS.NEXT: {
            if (state.playlist.length === 0) return state;
            const nextIndex = state.currentIndex >= state.playlist.length - 1
                ? 0
                : state.currentIndex + 1;
            const nextSong = state.playlist[nextIndex];
            return {
                ...state,
                currentSong: nextSong,
                currentIndex: nextIndex,
                isPlaying: Boolean(nextSong?.audioUrl),
                audioLoading: !nextSong?.audioUrl,
                currentTime: 0,
                // 从播放列表中获取该歌曲的收藏状态
                isLike: nextSong?.isLike ?? false,
                favoriteId: nextSong?.favoriteId ?? null,
            };
        }
        case ACTIONS.PREV: {
            if (state.playlist.length === 0) return state;
            const prevIndex = state.currentIndex <= 0
                ? state.playlist.length - 1
                : state.currentIndex - 1;
            const prevSong = state.playlist[prevIndex];
            return {
                ...state,
                currentSong: prevSong,
                currentIndex: prevIndex,
                isPlaying: Boolean(prevSong?.audioUrl),
                audioLoading: !prevSong?.audioUrl,
                currentTime: 0,
                // 从播放列表中获取该歌曲的收藏状态
                isLike: prevSong?.isLike ?? false,
                favoriteId: prevSong?.favoriteId ?? null,
            };
        }
        case ACTIONS.CLEAR:
            return { ...initialState };
        case ACTIONS.SET_AUDIO_LOADING:
            return { ...state, audioLoading: action.payload };
        default:
            return state;
    }
}

export function PlayerProvider({ children }) {
    const [state, dispatch] = useReducer(playerReducer, initialState);
    const audioRef = useRef(null);
    const progressRef = useRef(null);

    // 初始化 Audio 对象
    useEffect(() => {
        const audio = new Audio();
        audio.preload = 'metadata';
        audioRef.current = audio;

        // 监听时间更新
        audio.addEventListener('timeupdate', () => {
            dispatch({ type: ACTIONS.SET_CURRENT_TIME, payload: audio.currentTime });
        });

        // 监听元数据加载
        audio.addEventListener('loadedmetadata', () => {
            dispatch({ type: ACTIONS.SET_DURATION, payload: audio.duration });
        });

        // 监听播放结束
        audio.addEventListener('ended', () => {
            dispatch({ type: ACTIONS.NEXT });
        });

        // 监听错误（常见：下载 URL 404、文件路径错误、格式不支持、cookie 缺失）
        audio.addEventListener('error', () => {
            const code = audio.error?.code;
            const msg = { 1: 'ABORTED', 2: 'NETWORK', 3: 'DECODE', 4: 'SRC_NOT_SUPPORTED' }[code] || code;
            // 仅在音频已设置过才报错（避免首次 audioUrl=null 触发误报）
            if (audio.src && audio.src !== window.location.href) {
                console.warn('音频加载失败:', msg, audio.src);
            }
            dispatch({ type: ACTIONS.PAUSE });
        });

        return () => {
            audio.pause();
            audio.src = '';
        };
    }, []);

    // 同步播放状态到 Audio 对象
    useEffect(() => {
        const audio = audioRef.current;
        if (!audio) return;

        if (!state.currentSong?.audioUrl) {
            audio.pause();
            audio.src = '';
            return;
        }

        if (state.isPlaying) {
            // 对外部URL进行代理转换，解决CORS问题
            const audioSrc = getProxyAudioUrl(state.currentSong.audioUrl);
            if (audio.src !== audioSrc) {
                audio.src = audioSrc;
                audio.load();
            }
            audio.play().catch((err) => {
                console.error('播放失败:', err);
                dispatch({ type: ACTIONS.PAUSE });
            });
        } else {
            audio.pause();
        }
    }, [state.isPlaying, state.currentSong?.audioUrl]);

    // audioUrl 变为可用时，如果之前是 audioLoading 状态，立即恢复播放
    useEffect(() => {
        if (
            state.audioLoading &&
            state.currentSong?.audioUrl &&
            state.isPlaying === false &&
            audioRef.current
        ) {
            dispatch({ type: ACTIONS.SET_AUDIO_LOADING, payload: false });
        }
    }, [state.currentSong?.audioUrl, state.audioLoading, state.isPlaying]);

    // 同步音量
    useEffect(() => {
        const audio = audioRef.current;
        if (!audio) return;
        audio.volume = state.isMuted ? 0 : state.volume;
    }, [state.volume, state.isMuted]);

    // 播放指定歌曲
    const playSong = useCallback((song, playlist = [], index = 0) => {
        dispatch({ type: ACTIONS.SET_SONG, payload: { song, playlist, index } });
    }, []);

    // 播放/暂停
    const togglePlay = useCallback(() => {
        dispatch({ type: ACTIONS.TOGGLE_PLAY });
    }, []);

    // 上一首
    const playPrev = useCallback(() => {
        dispatch({ type: ACTIONS.PREV });
    }, []);

    // 下一首
    const playNext = useCallback(() => {
        dispatch({ type: ACTIONS.NEXT });
    }, []);

    // 跳转到指定时间
    const seekTo = useCallback((time) => {
        const audio = audioRef.current;
        if (!audio) return;
        audio.currentTime = time;
        dispatch({ type: ACTIONS.SET_CURRENT_TIME, payload: time });
    }, []);

    // 设置音量
    const setVolume = useCallback((volume) => {
        dispatch({ type: ACTIONS.SET_VOLUME, payload: volume });
    }, []);

    // 静音切换
    const toggleMute = useCallback(() => {
        dispatch({ type: ACTIONS.TOGGLE_MUTE });
    }, []);

    // 喜欢切换
    const toggleLike = useCallback(async () => {
        if (!state.currentSong) return;

        // 如果已经喜欢，先取消收藏
        if (state.isLike && state.favoriteId) {
            try {
                await removeFavorite(state.favoriteId);
                dispatch({ type: ACTIONS.SET_LIKE_STATE, payload: { isLike: false, favoriteId: null } });
                // 触发收藏列表刷新
                window.dispatchEvent(new CustomEvent('favorites-refresh'));
            } catch (err) {
                console.error('取消收藏失败:', err);
            }
            return;
        }

        // 如果没有喜欢，添加收藏
        const song = state.currentSong;
        try {
            // 只支持本地歌曲收藏（需要 musicFileId）
            if (song.source === 'local' && (song.musicFileId || song.id)) {
                const musicFileId = song.musicFileId || song.id;
                const result = await addFavorite(musicFileId);
                dispatch({ type: ACTIONS.SET_LIKE_STATE, payload: { isLike: true, favoriteId: result.favoriteId } });
                // 触发收藏列表刷新
                window.dispatchEvent(new CustomEvent('favorites-refresh'));
            } else {
                console.log('当前歌曲不支持收藏（仅支持本地歌曲）');
            }
        } catch (err) {
            console.error('添加收藏失败:', err);
        }
    }, [state.currentSong, state.isLike, state.favoriteId]);

    // 格式化时间
    const formatTime = useCallback((seconds) => {
        if (!seconds || Number.isNaN(seconds)) return '0:00';
        const m = Math.floor(seconds / 60);
        const s = Math.floor(seconds % 60);
        return `${m}:${String(s).padStart(2, '0')}`;
    }, []);

    // 设置喜欢状态（用于外部组件同步状态）
    const setLikeState = useCallback((isLike, favoriteId) => {
        dispatch({ type: ACTIONS.SET_LIKE_STATE, payload: { isLike, favoriteId } });
    }, []);

    const value = {
        ...state,
        playSong,
        togglePlay,
        playPrev,
        playNext,
        seekTo,
        setVolume,
        toggleMute,
        toggleLike,
        setLikeState,
        formatTime,
        audioRef,
        dispatch,
    };

    return (
        <PlayerContext.Provider value={value}>
            {children}
        </PlayerContext.Provider>
    );
}

export function usePlayer() {
    const context = useContext(PlayerContext);
    if (!context) {
        throw new Error('usePlayer must be used within a PlayerProvider');
    }
    return context;
}

export default PlayerContext;
