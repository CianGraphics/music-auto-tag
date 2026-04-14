/**
 * HTTP请求工具模块
 *
 * 功能说明：
 * - 封装axios请求
 * - 用于向第三方网易云音乐API（wyy.jrenc.com）发起请求
 * - 提供统一的请求接口
 */

const axios = require('axios');

/**
 * 第三方API基础URL
 */
const API_BASE = 'https://wyy.jrenc.com';

/**
 * 创建axios实例（用于第三方API请求）
 * 第三方API已经处理了加密和请求头问题，只需要基本的配置
 */
const httpClient = axios.create({
    timeout: 15000,
    headers: {
        'Referer': 'https://y.music.163.com/',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
    }
});

/**
 * GET请求（用于第三方API）
 * @param {string} url - 请求URL（可以是完整URL或相对路径）
 * @param {object} params - 查询参数
 * @returns {promise} 响应数据
 */
async function get(url, params = {}) {
    try {
        // 如果URL不是以http开头，拼接基础URL
        const requestUrl = url.startsWith('http') ? url : `${API_BASE}${url.startsWith('/') ? '' : '/'}${url}`;
        
        const response = await httpClient.get(requestUrl, { params });
        return response.data;
    } catch (error) {
        console.error('GET请求失败:', error.message);
        throw error;
    }
}

/**
 * POST请求（默认JSON格式）
 */
async function post(url, data = {}) {
    try {
        const requestUrl = url.startsWith('http') ? url : `${API_BASE}${url.startsWith('/') ? '' : '/'}${url}`;
        const response = await httpClient.post(requestUrl, data);
        return response.data;
    } catch (error) {
        console.error('POST请求失败:', error.message);
        throw error;
    }
}

/**
 * POST请求（发送 form-urlencoded 数据）
 * @param {string} url - 请求URL
 * @param {object} data - 请求体数据
 * @returns {promise} 响应数据
 */
async function postForm(url, data = {}) {
    try {
        const requestUrl = url.startsWith('http') ? url : `${API_BASE}${url.startsWith('/') ? '' : '/'}${url}`;
        
        // 转换为 application/x-www-form-urlencoded 格式
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(data)) {
            if (Array.isArray(value)) {
                params.append(key, JSON.stringify(value));
            } else {
                params.append(key, value);
            }
        }
        const response = await httpClient.post(requestUrl, params.toString(), {
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded'
            }
        });
        return response.data;
    } catch (error) {
        console.error('POST(form)请求失败:', error.message);
        throw error;
    }
}

module.exports = {
    get,
    post,
    postForm
};
