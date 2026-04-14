/**
 * 收藏状态全局管理
 * 用于同步收藏列表页面的刷新
 */
import React, { createContext, useContext, useState, useCallback } from 'react';

const FavoritesContext = createContext(null);

let refreshCallback = null;

export function FavoritesProvider({ children }) {
    const [refreshKey, setRefreshKey] = useState(0);

    // 触发收藏列表刷新
    const triggerRefresh = useCallback(() => {
        setRefreshKey(prev => prev + 1);
    }, []);

    return (
        <FavoritesContext.Provider value={{ refreshKey, triggerRefresh }}>
            {children}
        </FavoritesContext.Provider>
    );
}

export function useFavorites() {
    const context = useContext(FavoritesContext);
    if (!context) {
        throw new Error('useFavorites must be used within a FavoritesProvider');
    }
    return context;
}

// 导出刷新函数供外部调用
export const refreshFavorites = () => {
    const event = new CustomEvent('favorites-refresh');
    window.dispatchEvent(event);
};

export default FavoritesContext;
