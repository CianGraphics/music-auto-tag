/**
 * API请求封装模块
 *
 * 功能说明：
 * - 封装所有与后端的HTTP请求
 * - 提供统一的请求接口
 * - 处理请求错误和响应数据
 * - 支持多环境配置（开发/生产/客户端）
 */

// 根据环境确定API基础URL（同步方式）
function getApiBaseUrl() {
    // Electron 桌面客户端检测
    // 方法1：通过 navigator.userAgent
    const userAgent = typeof window !== 'undefined' ? window.navigator?.userAgent || '' : '';
    const isElectronUA = userAgent.toLowerCase().includes('electron');

    // 方法2：通过 window.electronAPI（preload 设置的）
    const hasElectronAPI = typeof window !== 'undefined' && !!window.electronAPI;

    // 如果检测到 Electron 环境
    if (isElectronUA || hasElectronAPI) {
        console.log('[API] 检测到 Electron 环境，使用 localhost:3000');
        return 'http://localhost:3000';
    }

    // Vite开发环境（通过代理）- 仅在开发模式下
    if (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV) {
        console.log('[API] 使用 Vite 开发代理');
        return '';  // 使用Vite代理
    }

    // 生产环境（网页端）
    console.log('[API] 使用生产环境 URL');
    return 'https://your-server-domain.com';  // 替换为你的阿里云域名
}

const API_BASE_URL = getApiBaseUrl();

/**
 * 搜索歌曲
 * @param {string} keywords - 搜索关键词
 * @returns {promise} 包含歌曲列表的响应
 */
export const searchSongs = async (keywords) => {
    try {
        const response = await fetch(
            `${API_BASE_URL}/api/music/search?keywords=${encodeURIComponent(keywords)}`
        );
        const data = await response.json();
        
        if (!data.success) {
            throw new Error(data.message || '搜索失败');
        }
        
        return data.songs;
    } catch (error) {
        console.error('搜索歌曲失败:', error);
        throw error;
    }
};

/**
 * 精选推荐（后端拉取网易云热歌榜，非关键词搜索）
 * @param {object} opts
 * @param {number} [opts.limit=15] - 条数
 * @param {number} [opts.seed=0] - 换一批时递增
 * @returns {promise<Array>} 歌曲列表
 */
export const fetchRecommendations = async ({ limit = 15, seed = 0 } = {}) => {
    try {
        const params = new URLSearchParams({
            limit: String(limit),
            seed: String(seed)
        });
        const response = await fetch(`${API_BASE_URL}/api/music/recommend?${params}`);
        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '获取推荐失败');
        }

        return data.songs;
    } catch (error) {
        console.error('获取推荐失败:', error);
        throw error;
    }
};

/**
 * 获取歌曲详情
 * @param {string} songId - 歌曲ID
 * @returns {promise} 包含歌曲详情的响应
 */
export const getSongDetail = async (songId) => {
    try {
        const response = await fetch(
            `${API_BASE_URL}/api/music/detail?id=${encodeURIComponent(songId)}`
        );
        const data = await response.json();
        
        if (!data.success) {
            throw new Error(data.message || '获取详情失败');
        }
        
        return {
            audioUrl: data.audioUrl,
            coverUrl: data.coverUrl
        };
    } catch (error) {
        console.error('获取歌曲详情失败:', error);
        throw error;
    }
};

/**
 * 上传音频文件
 * @param {File} file - 要上传的音频文件
 * @returns {promise} 包含文件路径和是否重复的响应
 */
export const uploadAudio = async (file) => {
    try {
        const formData = new FormData();
        formData.append('file', file);
        
        const response = await fetch(`${API_BASE_URL}/api/music/upload`, {
            method: 'POST',
            body: formData
        });
        
        const data = await response.json();
        
        if (!data.success) {
            throw new Error(data.message || '上传失败');
        }
        
        // 返回完整数据，包括是否重复的标志和数据库记录ID
        return {
            filePath: data.filePath,
            isDuplicate: data.isDuplicate || false,
            dbId: data.dbId
        };
    } catch (error) {
        console.error('上传音频失败:', error);
        throw error;
    }
};

/**
 * AI音乐分析
 * @param {string} audioUrl - 音频文件URL或路径
 * @param {string} coverUrl - 封面图片URL或路径
 * @param {object} options - 额外选项
 * @param {number} options.duration - 分析时长（秒）
 * @param {number} options.startTime - 起始时间（秒）
 * @returns {promise} 包含完整分析结果的响应
 */
export const analyzeMusic = async (audioUrl, coverUrl, options = {}) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/music/analyze`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                audioUrl,
                coverUrl,
                ...options
            })
        });

        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '分析失败');
        }

        const allProb =
            data.all_probabilities ||
            (data.genre_all && data.style_all
                ? { level1: data.genre_all, level2: data.style_all }
                : undefined);

        return {
            success: data.success,
            audio_path: data.audio_path,
            feature_dim: data.feature_dim,
            genre: data.genre,
            style: data.style,
            confidence: data.confidence,
            level1: data.level1,
            level2: data.level2,
            all_probabilities: allProb,
            genre_all: data.genre_all,
            style_all: data.style_all
        };
    } catch (error) {
        console.error('AI分析失败:', error);
        throw error;
    }
};

/**
 * 获取本地已上传的歌曲列表（从 cache 文件夹）
 * @returns {promise<Array>} 歌曲列表
 */
export const fetchLocalSongs = async () => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/music/local`);
        const ct = response.headers.get('content-type') || '';
        if (!response.ok || !ct.includes('application/json')) {
            console.error('获取本地歌曲失败: HTTP', response.status);
            return [];
        }
        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '获取本地歌曲失败');
        }

        return data.songs || [];
    } catch (error) {
        console.error('获取本地歌曲失败:', error);
        return [];
    }
};

/**
 * 通过网易云API获取歌曲（用于分析）
 * @param {string} songId - 歌曲ID
 * @returns {promise} 包含音频URL和封面URL
 */
export const fetchSongForAnalysis = async (songId) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/music/fetch?id=${encodeURIComponent(songId)}`);
        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '获取歌曲失败');
        }

        return {
            audioUrl: data.audioUrl,
            coverUrl: data.coverUrl
        };
    } catch (error) {
        console.error('获取歌曲失败:', error);
        throw error;
    }
};

// ============================================
// 网易云歌单分析 API
// ============================================

/**
 * 获取歌单中的所有歌曲
 * @param {string} playlistId - 歌单ID
 * @returns {promise} 包含歌单信息和歌曲列表
 */
export const fetchPlaylistSongs = async (playlistId) => {
    console.log('[DEBUG] fetchPlaylistSongs 调用 - playlistId:', playlistId);
    try {
        const url = `${API_BASE_URL}/api/music/playlist?action=tracks&id=${encodeURIComponent(playlistId)}`;
        console.log('[DEBUG] fetchPlaylistSongs 请求URL:', url);

        const response = await fetch(url);
        console.log('[DEBUG] fetchPlaylistSongs 响应状态:', response.status);

        const text = await response.text();
        console.log('[DEBUG] fetchPlaylistSongs 原始响应:', text.substring(0, 500));

        const data = JSON.parse(text);

        console.log('[DEBUG] fetchPlaylistSongs 解析后数据:', {
            success: data.success,
            hasPlaylistInfo: !!data.playlistInfo,
            songsCount: data.songs?.length,
            playlistInfo: data.playlistInfo
        });

        if (!data.success) {
            throw new Error(data.message || '获取歌单失败');
        }

        return {
            playlistInfo: data.playlistInfo,
            songs: data.songs
        };
    } catch (error) {
        console.error('[DEBUG] fetchPlaylistSongs 错误:', error);
        throw error;
    }
};

/**
 * 获取歌曲的曲风分析信息
 * @param {string} songId - 歌曲ID
 * @returns {promise} 包含曲风、业务标签、语种、BPM等信息
 */
export const fetchSongGenreInfo = async (songId) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/music/playlist?action=genre&id=${encodeURIComponent(songId)}`);
        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '获取曲风信息失败');
        }

        return {
            songId: data.songId,
            songTag: data.songTag || [],      // 曲风标签
            songBizTag: data.songBizTag || [],  // 业务标签
            language: data.language || [],     // 语种
            bpm: data.bpm                       // BPM
        };
    } catch (error) {
        console.error('获取曲风信息失败:', error);
        throw error;
    }
};

/**
 * 获取代理后的音频URL
 * @param {string} audioUrl - 原始音频URL
 * @returns {string} 代理后的URL
 */
export const getProxyAudioUrl = (audioUrl) => {
    if (!audioUrl) return null;
    // 如果已经是代理URL，直接返回
    if (audioUrl.includes('/api/music/audio?')) return audioUrl;
    // 如果是本地文件路径，转换为下载URL
    if (audioUrl.startsWith('/data/cache/')) {
        return `${API_BASE_URL}/api/music/download?path=${encodeURIComponent(audioUrl)}`;
    }
    // 否则代理网易云音频URL
    return `${API_BASE_URL}/api/music/audio?url=${encodeURIComponent(audioUrl)}`;
};

/**
 * 下载音频文件
 * @param {string} audioUrl - 原始音频URL或本地路径
 * @param {string} filename - 下载文件名
 */
export const downloadAudio = async (audioUrl, filename = 'music') => {
    try {
        const proxyUrl = getProxyAudioUrl(audioUrl);
        const response = await fetch(proxyUrl);
        const blob = await response.blob();

        const blobUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(blobUrl);
    } catch (error) {
        console.error('下载失败:', error);
        throw error;
    }
};

/**
 * 获取收藏列表
 * @returns {promise<Array>} 收藏歌曲列表
 */
export const fetchFavorites = async () => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/music/favorites`, {
            headers: {
                ...getAuthHeaders()
            }
        });
        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '获取收藏列表失败');
        }

        return data.favorites || [];
    } catch (error) {
        console.error('获取收藏列表失败:', error);
        throw error;
    }
};

/**
 * 添加收藏
 * @param {number} musicFileId - 本地音乐文件数据库ID
 * @returns {promise} 包含收藏记录
 */
export const addFavorite = async (musicFileId) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/music/favorites`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...getAuthHeaders()
            },
            body: JSON.stringify({ musicFileId })
        });
        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '添加收藏失败');
        }

        return {
            success: true,
            favoriteId: data.favorite?.id,
            message: data.message
        };
    } catch (error) {
        console.error('添加收藏失败:', error);
        throw error;
    }
};

/**
 * 取消收藏
 * @param {number} favoriteId - 收藏记录ID
 * @returns {promise}
 */
export const removeFavorite = async (favoriteId) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/music/favorites/${favoriteId}`, {
            method: 'DELETE',
            headers: {
                ...getAuthHeaders()
            }
        });
        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '取消收藏失败');
        }

        return { success: true };
    } catch (error) {
        console.error('取消收藏失败:', error);
        throw error;
    }
};

/**
 * 获取个人曲库列表
 * @returns {promise<Array>} 歌曲列表
 */
export const fetchLibrary = async () => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/music/library`);
        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '获取曲库列表失败');
        }

        return data.songs || [];
    } catch (error) {
        console.error('获取曲库列表失败:', error);
        throw error;
    }
};

/**
 * 删除曲库中的歌曲
 * @param {number} id - 歌曲数据库ID
 * @returns {promise}
 */
export const deleteFromLibrary = async (id) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/music/library/${id}`, {
            method: 'DELETE'
        });
        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '删除失败');
        }

        return { success: true, deletedId: data.deletedId };
    } catch (error) {
        console.error('删除歌曲失败:', error);
        throw error;
    }
};

/**
 * 检查歌曲是否已收藏
 * @param {number} musicFileId - 本地音乐文件数据库ID
 * @returns {promise<{isLiked: boolean, favoriteId: number|null}>}
 */
export const checkFavorite = async (musicFileId) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/music/favorites/check?musicFileId=${musicFileId}`, {
            headers: {
                ...getAuthHeaders()
            }
        });
        const data = await response.json();

        if (!data.success) {
            return { isLiked: false, favoriteId: null };
        }

        return {
            isLiked: data.isLiked,
            favoriteId: data.favoriteId
        };
    } catch (error) {
        console.error('检查收藏状态失败:', error);
        return { isLiked: false, favoriteId: null };
    }
};

// ============================================
// 用户认证 API
// ============================================

const getAuthHeaders = () => {
    const token = localStorage.getItem('auth_token');
    return token ? { 'Authorization': `Bearer ${token}` } : {};
};

/**
 * 用户登录
 * @param {string} username - 用户名或邮箱
 * @param {string} password - 密码
 * @returns {promise} 包含用户信息和 token
 */
export const login = async (username, password) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, password })
        });

        const data = await response.json();
        return data;
    } catch (error) {
        console.error('登录失败:', error);
        throw error;
    }
};

/**
 * 用户注册
 * @param {object} userData - 用户数据
 * @param {string} userData.username - 用户名
 * @param {string} userData.email - 邮箱
 * @param {string} userData.password - 密码
 * @param {string} [userData.nickname] - 昵称
 * @returns {promise} 包含用户信息和 token
 */
export const register = async ({ username, email, password, nickname }) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/auth/register`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ username, email, password, nickname })
        });

        const data = await response.json();
        return data;
    } catch (error) {
        console.error('注册失败:', error);
        throw error;
    }
};

/**
 * 获取当前用户信息
 * @returns {promise} 包含用户信息
 */
export const getCurrentUser = async () => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
            headers: {
                ...getAuthHeaders()
            }
        });

        const data = await response.json();
        return data;
    } catch (error) {
        console.error('获取用户信息失败:', error);
        throw error;
    }
};

// ============================================
// 个性化推荐 API
// ============================================

/**
 * 获取个性化推荐
 * @param {number} limit - 推荐数量，默认20
 * @returns {promise} 包含推荐歌曲列表和用户画像
 */
export const fetchPersonalizedRecommendations = async (limit = 20) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/recommend?limit=${limit}`, {
            headers: {
                ...getAuthHeaders()
            }
        });
        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '获取推荐失败');
        }

        return {
            songs: data.songs || [],
            userProfile: data.userProfile,
            totalCandidates: data.totalCandidates || 0,
            message: data.message
        };
    } catch (error) {
        console.error('获取推荐失败:', error);
        throw error;
    }
};

/**
 * 获取用户偏好画像
 * @returns {promise} 包含用户画像信息
 */
export const fetchUserProfile = async () => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/recommend/profile`, {
            headers: {
                ...getAuthHeaders()
            }
        });
        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '获取画像失败');
        }

        return data;
    } catch (error) {
        console.error('获取用户画像失败:', error);
        throw error;
    }
};

/**
 * 刷新用户偏好画像
 * @returns {promise}
 */
export const refreshUserProfile = async () => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/recommend/refresh`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...getAuthHeaders()
            }
        });
        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '刷新失败');
        }

        return data;
    } catch (error) {
        console.error('刷新用户画像失败:', error);
        throw error;
    }
};

/**
 * 批量预测曲库中未预测的歌曲（已弃用，改用自动预测）
 * @returns {promise}
 * @deprecated
 */
export const batchPredictSongs = async () => {
    console.warn('batchPredictSongs 已弃用，请使用自动预测');
    return { success: true, message: '请收藏歌曲时会自动预测', processed: 0 };
};

/**
 * 预测单首歌曲（收藏时自动调用）
 * @param {number} musicFileId - 歌曲ID
 * @returns {promise}
 */
export const predictOneSong = async (musicFileId) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/recommend/predict-one`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...getAuthHeaders()
            },
            body: JSON.stringify({ musicFileId })
        });
        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '预测失败');
        }

        return data;
    } catch (error) {
        console.error('预测歌曲失败:', error);
        throw error;
    }
};

/**
 * 获取推荐统计信息
 * @returns {promise} 包含收藏数量、已预测数量等
 */
export const fetchRecommendStats = async () => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/recommend/stats`, {
            headers: {
                ...getAuthHeaders()
            }
        });
        const data = await response.json();

        if (!data.success) {
            throw new Error(data.message || '获取统计失败');
        }

        return data.stats;
    } catch (error) {
        console.error('获取推荐统计失败:', error);
        throw error;
    }
};

/**
 * 更新用户信息
 * @param {object} profileData - 要更新的用户信息
 * @param {string} [profileData.nickname] - 昵称
 * @param {string} [profileData.avatar_url] - 头像URL
 * @returns {promise}
 */
export const updateProfile = async (profileData) => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/auth/profile`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                ...getAuthHeaders()
            },
            body: JSON.stringify(profileData)
        });

        const data = await response.json();
        return data;
    } catch (error) {
        console.error('更新用户信息失败:', error);
        throw error;
    }
};

/**
 * 用户登出
 * @returns {promise}
 */
export const logout = async () => {
    try {
        const response = await fetch(`${API_BASE_URL}/api/auth/logout`, {
            method: 'POST',
            headers: {
                ...getAuthHeaders()
            }
        });

        const data = await response.json();
        return data;
    } catch (error) {
        console.error('登出失败:', error);
        throw error;
    }
};
