/**
 * 全局状态管理 - 歌单分析状态
 *
 * 功能说明：
 * - 存储从网易云歌单获取的歌曲列表
 * - 存储每首歌的分析结果（曲风、标签、语种、BPM等）
 * - 管理当前筛选状态
 */

// 歌单歌曲列表的初始状态
export const initialSongsState = {
    // 歌单基本信息
    playlistInfo: null,
    // 歌曲列表
    songs: [],
    // 每首歌的分析结果 { songId: { songTag, songBizTag, language, bpm } }
    analysisResults: {},
    // 当前分析进度
    analysisProgress: {
        current: 0,
        total: 0,
        isAnalyzing: false
    },
    // 筛选状态
    filters: {
        songTags: [],      // 曲风标签
        songBizTags: [],   // 业务标签
        languages: [],     // 语种
        bpmRange: { min: 0, max: 300 }  // BPM范围
    }
};

/**
 * 创建歌单分析状态管理 Hook
 * 这是一个简化版的 atom 实现，用于组件间共享状态
 */
import { createContext, useContext, useState, useCallback, useMemo } from 'react';

// 创建上下文
const SongsContext = createContext(null);

/**
 * SongsProvider 组件
 * @param {object} children - 子组件
 */
export function SongsProvider({ children }) {
    const [state, setState] = useState(initialSongsState);

    // 设置歌单信息
    const setPlaylistInfo = useCallback((playlistInfo) => {
        setState(prev => ({ ...prev, playlistInfo }));
    }, []);

    // 设置歌曲列表
    const setSongs = useCallback((songs) => {
        setState(prev => ({ ...prev, songs }));
    }, []);

    // 更新单首歌的分析结果
    const updateAnalysisResult = useCallback((songId, result) => {
        setState(prev => ({
            ...prev,
            analysisResults: {
                ...prev.analysisResults,
                [songId]: result
            }
        }));
    }, []);

    // 批量更新分析结果
    const setAnalysisResults = useCallback((results) => {
        setState(prev => ({
            ...prev,
            analysisResults: results
        }));
    }, []);

    // 更新分析进度
    const setAnalysisProgress = useCallback((progress) => {
        setState(prev => ({
            ...prev,
            analysisProgress: {
                ...prev.analysisProgress,
                ...progress
            }
        }));
    }, []);

    // 更新筛选条件
    const updateFilters = useCallback((filterType, values) => {
        setState(prev => ({
            ...prev,
            filters: {
                ...prev.filters,
                [filterType]: values
            }
        }));
    }, []);

    // 清除筛选
    const clearFilters = useCallback(() => {
        setState(prev => ({
            ...prev,
            filters: {
                songTags: [],
                songBizTags: [],
                languages: [],
                bpmRange: { min: 0, max: 300 }
            }
        }));
    }, []);

    // 重置状态
    const resetState = useCallback(() => {
        setState(initialSongsState);
    }, []);

    // 计算可用的筛选选项（根据分析结果汇总）
    const availableFilters = useMemo(() => {
        const results = state.analysisResults;
        const songTagsSet = new Set();
        const songBizTagsSet = new Set();
        const languagesSet = new Set();
        let bpmMin = Infinity;
        let bpmMax = -Infinity;

        Object.values(results).forEach(result => {
            if (result.songTag) {
                result.songTag.forEach(tag => songTagsSet.add(tag));
            }
            if (result.songBizTag) {
                result.songBizTag.forEach(tag => songBizTagsSet.add(tag));
            }
            if (result.language) {
                result.language.forEach(lang => languagesSet.add(lang));
            }
            if (result.bpm) {
                const bpm = parseInt(result.bpm) || 0;
                if (bpm > 0) {
                    bpmMin = Math.min(bpmMin, bpm);
                    bpmMax = Math.max(bpmMax, bpm);
                }
            }
        });

        return {
            songTags: Array.from(songTagsSet).sort(),
            songBizTags: Array.from(songBizTagsSet).sort(),
            languages: Array.from(languagesSet).sort(),
            bpmRange: {
                min: bpmMin === Infinity ? 0 : bpmMin,
                max: bpmMax === -Infinity ? 300 : bpmMax
            }
        };
    }, [state.analysisResults]);

    // 根据筛选条件过滤歌曲
    const filteredSongs = useMemo(() => {
        const { filters, songs, analysisResults } = state;

        // 如果没有任何筛选条件且没有分析结果，返回所有歌曲
        const hasFilters =
            filters.songTags.length > 0 ||
            filters.songBizTags.length > 0 ||
            filters.languages.length > 0 ||
            filters.bpmRange.min > 0 ||
            filters.bpmRange.max < 300;

        if (!hasFilters) {
            return songs;
        }

        return songs.filter(song => {
            const result = analysisResults[song.id];
            if (!result) return false;

            // 检查曲风标签
            if (filters.songTags.length > 0) {
                const songTags = result.songTag || [];
                const hasMatch = filters.songTags.some(tag => songTags.includes(tag));
                if (!hasMatch) return false;
            }

            // 检查业务标签
            if (filters.songBizTags.length > 0) {
                const bizTags = result.songBizTag || [];
                const hasMatch = filters.songBizTags.some(tag => bizTags.includes(tag));
                if (!hasMatch) return false;
            }

            // 检查语种
            if (filters.languages.length > 0) {
                const languages = result.language || [];
                const hasMatch = filters.languages.some(lang => languages.includes(lang));
                if (!hasMatch) return false;
            }

            // 检查BPM范围
            if (result.bpm) {
                const bpm = parseInt(result.bpm) || 0;
                if (bpm > 0) {
                    if (bpm < filters.bpmRange.min || bpm > filters.bpmRange.max) {
                        return false;
                    }
                }
            }

            return true;
        });
    }, [state]);

    const value = {
        ...state,
        setPlaylistInfo,
        setSongs,
        updateAnalysisResult,
        setAnalysisResults,
        setAnalysisProgress,
        updateFilters,
        clearFilters,
        resetState,
        availableFilters,
        filteredSongs
    };

    return (
        <SongsContext.Provider value={value}>
            {children}
        </SongsContext.Provider>
    );
}

/**
 * 使用歌单分析状态的自定义 Hook
 * @returns {object} 状态和方法
 */
export function useSongs() {
    const context = useContext(SongsContext);
    if (!context) {
        throw new Error('useSongs must be used within a SongsProvider');
    }
    return context;
}

export default { SongsProvider, useSongs };
