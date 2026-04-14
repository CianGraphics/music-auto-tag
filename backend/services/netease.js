/**
 * 网易云音乐服务模块
 * 
 * 功能说明：
 * - 封装网易云音乐第三方API的调用（wyy.jrenc.com）
 * - 提供歌曲搜索、获取歌曲详情、获取音频URL等功能
 * - 使用第三方API代理，简化请求处理
 * - 集成 Redis 缓存提升性能
 */

const { get } = require('../utils/request');
const cache = require('../cache');

/**
 * 第三方API基础URL
 * 使用 NeteaseCloudMusicApi 部署的公开实例
 */
const API_BASE_URL = 'https://wyy.jrenc.com';

/**
 * 生成封面URL（第三方API返回的URL已经是可直接访问的）
 * @param {string} url - 原始封面URL
 * @returns {string} 封面URL（第三方API返回的URL可直接使用）
 */
const generateCoverUrl = (url) => {
    if (!url) return '';
    return url;
};

/**
 * 搜索歌曲
 * @param {string} keywords - 搜索关键词
 * @returns {promise} 搜索结果，包含歌曲ID、名称、艺术家、封面等信息
 */
const searchSongs = async (keywords) => {
    // 尝试从缓存获取
    const cached = await cache.getSearchResult(keywords);
    if (cached) {
        console.log('[Cache] 搜索命中缓存:', keywords);
        return cached;
    }

    try {
        // 使用第三方API的云音乐搜索接口
        const url = `${API_BASE_URL}/cloudsearch`;
        const data = {
            keywords: keywords,
            type: 1,  // 搜索类型：1-歌曲
            limit: 20,
            offset: 0
        };
        
        const result = await get(url, data);
        
        // 第三方API返回格式：{ result: { songs: [...] } }
        if (!result.result || !result.result.songs) {
            return [];
        }
        
        // 获取歌曲ID列表
        const songIds = result.result.songs.map(s => s.id);
        
        // 批量获取歌曲详情以获取封面URL和专辑信息
        const detailUrl = `${API_BASE_URL}/song/detail`;
        const detailResult = await get(detailUrl, { ids: songIds.join(',') });
        
        // 建立ID到详情的映射
        const detailMap = {};
        if (detailResult.songs) {
            detailResult.songs.forEach(song => {
                detailMap[song.id] = song;
            });
        }
        
        // 格式化返回结果
        const songs = result.result.songs.map(song => {
            const detail = detailMap[song.id] || {};
            return {
                id: song.id,
                name: song.name,
                artist: song.artists?.[0]?.name || song.ar?.[0]?.name || '未知',
                album: song.album?.name || song.al?.name || '',
                cover: detail.album?.picUrl || detail.al?.picUrl || '',
                duration: song.duration || song.dt
            };
        });

        // 缓存搜索结果
        await cache.setSearchResult(keywords, songs);
        
        return songs;
    } catch (error) {
        console.error('搜索失败:', error);
        return [];
    }
};

/** 云音乐官方热歌榜歌单 ID（真实榜单数据，非关键词搜索） */
const HOT_CHART_PLAYLIST_ID = 3778678;

/**
 * 从网易云热歌榜歌单取一批歌曲（分页 / 换一换用 seed 滑动窗口）
 * @param {object} opts
 * @param {number} opts.limit - 条数
 * @param {number} opts.seed - 每次递增可换一批（在歌单长度内取模）
 * @param {boolean} opts.forceRefresh - 是否强制刷新缓存
 * @returns {promise<Array<{id,name,artist,cover,album,duration}>>}
 */
const getHotChartSongs = async ({ limit = 15, seed = 0, forceRefresh = false } = {}) => {
    // 尝试从缓存获取（seed=0 且非强制刷新时）
    if (!forceRefresh && seed === 0) {
        const cached = await cache.getHotChart();
        if (cached) {
            console.log('[Cache] 热歌榜命中缓存');
            return cached.slice(0, limit);
        }
    }

    try {
        const url = `${API_BASE_URL}/playlist/detail`;
        const data = {
            id: HOT_CHART_PLAYLIST_ID,
            n: 1000  // 获取最多1000首
        };
        
        const result = await get(url, data);
        
        // 第三方API返回格式：{ playlist: { tracks: [...] } }
        if (result.code !== 200 || !result.playlist?.tracks?.length) {
            return [];
        }

        const tracks = result.playlist.tracks;

        const cap = Math.min(limit, 50);
        const maxStart = Math.max(0, tracks.length - cap);
        const offset = maxStart === 0 ? 0 : (seed * cap) % (maxStart + 1);
        const slice = tracks.slice(offset, offset + cap);

        const songs = slice.map((track) => ({
            id: track.id,
            name: track.name,
            artist: track.ar?.[0]?.name || track.artists?.[0]?.name || '未知',
            cover: track.al?.picUrl || track.album?.picUrl || '',
            album: track.al?.name || track.album?.name || '',
            duration: track.dt || track.duration
        }));

        // 缓存热歌榜（seed=0 时）
        if (seed === 0) {
            await cache.setHotChart(songs);
        }

        return songs;
    } catch (error) {
        console.error('获取热歌榜失败:', error);
        return [];
    }
};

/**
 * 获取歌曲详情
 * @param {string} songId - 歌曲ID
 * @returns {promise} 歌曲详情，包含音频URL和封面URL
 */
const getSongDetail = async (songId) => {
    // 尝试从缓存获取
    const cached = await cache.getSongDetail(songId);
    if (cached) {
        console.log('[Cache] 歌曲详情命中缓存:', songId);
        return cached;
    }

    try {
        // 批量获取歌曲详情（包含封面等基础信息）
        const detailUrl = `${API_BASE_URL}/song/detail`;
        const detailResult = await get(detailUrl, { ids: songId });

        if (!detailResult.songs || !detailResult.songs[0]) {
            return null;
        }

        const song = detailResult.songs[0];

        // 获取音频 URL（必须单独请求此接口才能获取到可播放的 URL）
        const songUrl = await getSongUrl(songId);

        const detail = {
            id: song.id,
            name: song.name,
            artist: song.ar?.[0]?.name || song.artists?.[0]?.name || '未知',
            album: song.al?.name || song.album?.name || '',
            cover: song.al?.picUrl || song.album?.picUrl || '',
            audioUrl: songUrl
        };

        // 缓存歌曲详情
        await cache.setSongDetail(songId, detail);

        return detail;
    } catch (error) {
        console.error('获取详情失败:', error);
        return null;
    }
};

/**
 * 获取歌曲音频 URL
 * @param {string} songId - 歌曲ID
 * @returns {promise<string>} 音频 URL
 */
const getSongUrl = async (songId) => {
    try {
        const url = `${API_BASE_URL}/song/url`;
        const result = await get(url, { id: songId });

        // 第三方API返回格式：{ data: [{ id, url, ... }] }
        if (result.data && result.data[0]) {
            return result.data[0].url || null;
        }
        return null;
    } catch (error) {
        console.error('获取音频URL失败:', error.message);
        return null;
    }
};

/**
 * 获取歌单中的所有歌曲
 * @param {string} playlistId - 歌单ID
 * @param {boolean} forceRefresh - 是否强制刷新缓存
 * @returns {promise<{playlistInfo: object, songs: Array}>} 歌单信息和歌曲列表
 */
const getPlaylistTracks = async (playlistId, forceRefresh = false) => {
    // 尝试从缓存获取（除非强制刷新）
    if (!forceRefresh) {
        const cached = await cache.getPlaylist(playlistId);
        if (cached) {
            console.log('[Cache] 歌单命中缓存:', playlistId);
            return cached;
        }
    }

    try {
        const url = `${API_BASE_URL}/playlist/detail`;
        console.log('[DEBUG] getPlaylistTracks - 请求URL:', url);
        console.log('[DEBUG] getPlaylistTracks - 歌单ID:', playlistId);

        const result = await get(url, { id: playlistId });

        console.log('[DEBUG] getPlaylistTracks - API返回结果类型:', typeof result);
        console.log('[DEBUG] getPlaylistTracks - API返回code:', result.code);
        console.log('[DEBUG] getPlaylistTracks - API返回keys:', Object.keys(result));
        console.log('[DEBUG] getPlaylistTracks - playlist存在:', !!result.playlist);
        if (result.playlist) {
            console.log('[DEBUG] getPlaylistTracks - playlist.keys:', Object.keys(result.playlist));
            console.log('[DEBUG] getPlaylistTracks - playlist.name:', result.playlist.name);
            console.log('[DEBUG] getPlaylistTracks - tracks存在:', !!result.playlist.tracks);
            console.log('[DEBUG] getPlaylistTracks - tracks数量:', result.playlist.tracks?.length);
        }

        // 第三方API返回格式：{ playlist: { name, coverImgUrl, creator, ... }, tracks: [...] }
        if (result.code !== 200) {
            console.log('[DEBUG] getPlaylistTracks - API返回错误code:', result.code);
            throw new Error('获取歌单失败');
        }

        const playlist = result.playlist || {};

        // 歌单基本信息
        const playlistInfo = {
            id: playlist.id,
            name: playlist.name,
            cover: playlist.coverImgUrl || playlist.cover || '',
            description: playlist.description || '',
            creator: playlist.creator?.nickname || '',
            trackCount: playlist.trackCount || 0,
            playCount: playlist.playCount || 0
        };

        // 歌曲列表
        const songs = (playlist.tracks || []).map(track => ({
            id: track.id,
            name: track.name,
            artist: track.ar?.[0]?.name || track.artists?.[0]?.name || '未知',
            album: track.al?.name || track.album?.name || '',
            cover: track.al?.picUrl || track.album?.picUrl || '',
            duration: track.dt || track.duration
        }));

        console.log('[DEBUG] getPlaylistTracks - 返回的歌曲数量:', songs.length);
        console.log('[DEBUG] getPlaylistTracks - 前3首歌曲:', songs.slice(0, 3));

        const data = {
            playlistInfo,
            songs
        };

        // 缓存歌单数据
        await cache.setPlaylist(playlistId, data);

        return data;
    } catch (error) {
        console.error('获取歌单失败:', error);
        console.error('获取歌单失败堆栈:', error.stack);
        throw error;
    }
};

/**
 * 获取歌曲的曲风分析信息
 * @param {string} songId - 歌曲ID
 * @param {boolean} forceRefresh - 是否强制刷新缓存
 * @returns {promise<{songId, songTag, songBizTag, language, bpm}>} 曲风分析信息
 */
const getSongGenreInfo = async (songId, forceRefresh = false) => {
    // 尝试从缓存获取
    if (!forceRefresh) {
        const cached = await cache.getGenreInfo(songId);
        if (cached) {
            console.log('[Cache] 曲风信息命中缓存:', songId);
            return cached;
        }
    }

    try {
        const url = `${API_BASE_URL}/song/wiki/summary`;
        const result = await get(url, { id: songId });

        // 初始化默认值
        let songTag = [];
        let songBizTag = [];
        let language = [];
        let bpm = null;

        // 解析返回的 blocks 数据
        // 第三方API返回格式：{ data: { blocks: [...] } }
        const blocks = result.data?.blocks || result.blocks || [];

        for (const block of blocks) {
            // 找到 SONG_PLAY_ABOUT_SONG_BASIC 块
            if (block.blockCode === 'SONG_PLAY_ABOUT_SONG_BASIC' ||
                block.blockCode === 'ELEM_RICH_TEXT' ||
                block.uiElement?.mainTitle?.title === '曲风' ||
                block.uiElement?.mainTitle?.title === '音乐信息') {

                // 解析段落中的数据
                const paragraphs = block.paragraphs || block.uiElement?.paragraphs || [];

                for (const para of paragraphs) {
                    // 解析文本内容
                    if (para.type === 'RICH_TEXT_LYRICS' || para.type === 'RICH_TEXT') {
                        const text = para.text || '';
                        const content = para.richText || para.html || text;

                        // 尝试从内容中提取信息
                        extractGenreInfo(content, { songTag, songBizTag, language, bpm });
                    }

                    // 解析可能的标签数据
                    if (para.type === 'INTERACT_WORD' || para.uiElement) {
                        const element = para.uiElement || para;
                        const mainTitle = element.mainTitle?.title || '';
                        const subTitle = element.subTitle?.title || '';
                        const tags = element.tags || [];

                        // 根据标签标题分类存储
                        if (mainTitle.includes('曲风') || mainTitle.includes('流派')) {
                            tags.forEach(t => {
                                const tagName = t.name || t.label || t;
                                if (tagName && !songTag.includes(tagName)) {
                                    songTag.push(tagName);
                                }
                            });
                        }

                        if (mainTitle.includes('场景') || mainTitle.includes('标签') || mainTitle.includes('风格')) {
                            tags.forEach(t => {
                                const tagName = t.name || t.label || t;
                                if (tagName && !songBizTag.includes(tagName)) {
                                    songBizTag.push(tagName);
                                }
                            });
                        }

                        if (mainTitle.includes('语种') || mainTitle.includes('语言')) {
                            tags.forEach(t => {
                                const tagName = t.name || t.label || t;
                                if (tagName && !language.includes(tagName)) {
                                    language.push(tagName);
                                }
                            });
                        }
                    }
                }

                // 也检查 subTitle 中的 BPM 信息
                if (block.uiElement?.subTitle?.title) {
                    const subText = block.uiElement.subTitle.title;
                    const bpmMatch = subText.match(/BPM[:：]?\s*(\d+)/i);
                    if (bpmMatch) {
                        bpm = parseInt(bpmMatch[1]);
                    }
                }
            }
        }

        // 如果还没有获取到数据，尝试从整个响应中提取
        if (songTag.length === 0 && songBizTag.length === 0) {
            const rawData = JSON.stringify(result);
            extractGenreInfo(rawData, { songTag, songBizTag, language, bpm });
        }

        const genreInfo = {
            songId,
            songTag,
            songBizTag,
            language,
            bpm
        };

        // 缓存曲风分析结果
        await cache.setGenreInfo(songId, genreInfo);

        return genreInfo;
    } catch (error) {
        console.error('获取曲风信息失败:', error);
        // 返回空结果而不是抛出错误，以便继续分析其他歌曲
        return {
            songId,
            songTag: [],
            songBizTag: [],
            language: [],
            bpm: null
        };
    }
};

/**
 * 从文本内容中提取曲风信息
 * @param {string} content - 文本内容
 * @param {object} result - 结果对象
 */
function extractGenreInfo(content, result) {
    if (!content || typeof content !== 'string') return;

    // 尝试匹配 BPM
    const bpmMatch = content.match(/BPM[:：]?\s*(\d+)/i);
    if (bpmMatch && !result.bpm) {
        result.bpm = parseInt(bpmMatch[1]);
    }

    // 常见的曲风标签
    const genreTags = [
        '流行', '摇滚', '民谣', '电子', '说唱', '爵士', '蓝调', '古典', '轻音乐',
        '流行摇滚', '流行电子', '独立流行', '另类摇滚', '后摇', '实验', '氛围',
        'R&B', 'Soul', 'Funk', 'Disco', 'Hip-Hop', 'Trap', 'EDM', 'House',
        '华语', '日语', '英语', '韩语', '法语', '德语', '西班牙语',
        '国语', '欧美', '韩系', '日系', '港台', '内地'
    ];

    // 常见的业务标签
    const bizTags = [
        '治愈', '励志', '燃系', '动感', '浪漫', '安静', '热烈', '清新', '深情',
        '欢快', '悲伤', '甜蜜', '沧桑', '温柔', '热血', '放松', '愉悦',
        '夜晚', '清晨', '午后', '夜晚', '独处', '聚会', '运动', '工作', '学习'
    ];

    // 提取曲风标签
    genreTags.forEach(tag => {
        if (content.includes(tag) && !result.songTag.includes(tag)) {
            // 检查是否是语种标签
            const languageTags = ['华语', '日语', '英语', '韩语', '法语', '德语', '西班牙语', '国语', '欧美', '韩系', '日系', '港台', '内地'];
            if (languageTags.includes(tag)) {
                result.language.push(tag);
            } else {
                result.songTag.push(tag);
            }
        }
    });

    // 提取业务标签
    bizTags.forEach(tag => {
        if (content.includes(tag) && !result.songBizTag.includes(tag)) {
            result.songBizTag.push(tag);
        }
    });
}

// 导出服务方法
module.exports = {
    searchSongs,
    getSongDetail,
    getHotChartSongs,
    getPlaylistTracks,
    getSongGenreInfo
};
