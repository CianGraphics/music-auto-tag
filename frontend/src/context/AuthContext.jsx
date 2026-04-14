/**
 * 用户认证 Context
 * 
 * 功能说明：
 * - 管理用户登录状态
 * - 提供登录、注册、登出方法
 * - 保存用户信息到 localStorage
 */

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { login as apiLogin, register as apiRegister, getCurrentUser, logout as apiLogout } from '../api';

const AuthContext = createContext(null);

const TOKEN_KEY = 'auth_token';
const USER_KEY = 'auth_user';

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [token, setToken] = useState(null);
    const [loading, setLoading] = useState(true);

    // 初始化时从 localStorage 恢复登录状态
    useEffect(() => {
        const storedToken = localStorage.getItem(TOKEN_KEY);
        const storedUser = localStorage.getItem(USER_KEY);

        if (storedToken && storedUser) {
            try {
                const parsedUser = JSON.parse(storedUser);
                setToken(storedToken);
                setUser(parsedUser);

                // 验证 token 是否有效
                validateToken(storedToken);
            } catch (error) {
                console.error('解析用户信息失败:', error);
                clearAuth();
            }
        } else {
            setLoading(false);
        }
    }, []);

    // 验证 token
    const validateToken = async (authToken) => {
        try {
            const response = await getCurrentUser();
            if (response.success && response.user) {
                setUser(response.user);
                localStorage.setItem(USER_KEY, JSON.stringify(response.user));
            } else {
                clearAuth();
            }
        } catch (error) {
            console.error('验证 Token 失败:', error);
            clearAuth();
        } finally {
            setLoading(false);
        }
    };

    // 清除认证信息
    const clearAuth = () => {
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);
        setToken(null);
        setUser(null);
        setLoading(false);
    };

    // 保存认证信息
    const saveAuth = (authToken, authUser) => {
        localStorage.setItem(TOKEN_KEY, authToken);
        localStorage.setItem(USER_KEY, JSON.stringify(authUser));
        setToken(authToken);
        setUser(authUser);
    };

    // 登录
    const login = useCallback(async (username, password) => {
        try {
            const response = await apiLogin(username, password);
            if (response.success) {
                saveAuth(response.token, response.user);
                return { success: true };
            } else {
                return { success: false, message: response.message };
            }
        } catch (error) {
            console.error('登录失败:', error);
            return { success: false, message: error.message || '登录失败，请稍后重试' };
        }
    }, []);

    // 注册
    const register = useCallback(async (userData) => {
        try {
            const response = await apiRegister(userData);
            if (response.success) {
                saveAuth(response.token, response.user);
                return { success: true };
            } else {
                return { success: false, message: response.message };
            }
        } catch (error) {
            console.error('注册失败:', error);
            return { success: false, message: error.message || '注册失败，请稍后重试' };
        }
    }, []);

    // 登出
    const logout = useCallback(async () => {
        try {
            await apiLogout();
        } catch (error) {
            console.error('登出请求失败:', error);
        } finally {
            clearAuth();
        }
    }, []);

    // 更新用户信息
    const updateUser = useCallback((newUser) => {
        setUser(newUser);
        localStorage.setItem(USER_KEY, JSON.stringify(newUser));
    }, []);

    const value = {
        user,
        token,
        loading,
        isAuthenticated: !!token && !!user,
        login,
        register,
        logout,
        updateUser
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}

export default AuthContext;
