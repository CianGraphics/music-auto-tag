const { contextBridge, ipcRenderer } = require('electron');

// 暴露API给渲染进程
contextBridge.exposeInMainWorld('electronAPI', {
    // 获取API地址
    getApiUrl: () => ipcRenderer.invoke('get-api-url'),

    // 获取应用信息
    getAppInfo: () => ipcRenderer.invoke('get-app-info'),

    // 监听API配置更新
    onApiConfig: (callback) => {
        ipcRenderer.on('api-config', (event, config) => callback(config));
    }
});