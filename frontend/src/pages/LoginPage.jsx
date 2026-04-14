/**
 * 登录页面组件
 * - 背景白色
 * - 组件红色卡片
 */

import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';

function LoginPage() {
    const { login, register } = useAuth();
    const [activeTab, setActiveTab] = useState('login');
    const [loginType, setLoginType] = useState('local');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const [loginForm, setLoginForm] = useState({
        username: '',
        password: ''
    });

    const [registerForm, setRegisterForm] = useState({
        username: '',
        email: '',
        password: '',
        confirmPassword: ''
    });

    const handleLoginChange = (e) => {
        const { name, value } = e.target;
        setLoginForm(prev => ({ ...prev, [name]: value }));
        setError('');
    };

    const handleRegisterChange = (e) => {
        const { name, value } = e.target;
        setRegisterForm(prev => ({ ...prev, [name]: value }));
        setError('');
    };

    const handleLocalLogin = async (e) => {
        e.preventDefault();
        setError('');
        if (!loginForm.username || !loginForm.password) {
            setError('请输入用户名和密码');
            return;
        }
        setLoading(true);
        try {
            const result = await login(loginForm.username, loginForm.password);
            if (!result.success) {
                setError(result.message || '登录失败');
            }
        } catch (err) {
            setError('登录失败，请稍后重试');
        } finally {
            setLoading(false);
        }
    };

    const handleLocalRegister = async (e) => {
        e.preventDefault();
        setError('');
        const { username, email, password, confirmPassword } = registerForm;
        if (!username || !email || !password) {
            setError('请填写所有必填项');
            return;
        }
        if (password.length < 6) {
            setError('密码长度不能少于6位');
            return;
        }
        if (password !== confirmPassword) {
            setError('两次输入的密码不一致');
            return;
        }
        setLoading(true);
        try {
            const result = await register({ username, email, password, nickname: username });
            if (!result.success) {
                setError(result.message || '注册失败');
            }
        } catch (err) {
            setError('注册失败，请稍后重试');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="login-page">
            <div className="login-card">
                {/* 左侧红色区域 */}
                <div className="login-brand">
                    <img src="./src/assets/音乐标注系统.png" alt="logo" className="brand-logo" />
                    <h1 className="brand-title">音乐自动标签</h1>
                    <p className="brand-desc">智能音乐分类与管理</p>
                    <div className="brand-features">
                        <div className="feature-item">
                            <span>海量曲库</span>
                        </div>
                        <div className="feature-item">
                            <span>AI智能分析</span>
                        </div>
                        <div className="feature-item">
                            <span>个性化管理</span>
                        </div>
                    </div>
                </div>

                {/* 右侧表单区域 */}
                <div className="login-form">
                    <h2 className="form-title">欢迎回来</h2>
                    <p className="form-subtitle">登录后享受更多服务</p>

                    <div className="auth-tabs">
                        <button 
                            className={`auth-tab ${activeTab === 'login' ? 'active' : ''}`}
                            onClick={() => { setActiveTab('login'); setError(''); }}
                        >
                            登录
                        </button>
                        <button 
                            className={`auth-tab ${activeTab === 'register' ? 'active' : ''}`}
                            onClick={() => { setActiveTab('register'); setError(''); }}
                        >
                            注册
                        </button>
                    </div>

                    {activeTab === 'login' && (
                        <form className="auth-form" onSubmit={handleLocalLogin}>
                            <div className="auth-field">
                                <input
                                    type="text"
                                    name="username"
                                    placeholder="用户名或邮箱"
                                    value={loginForm.username}
                                    onChange={handleLoginChange}
                                    autoComplete="username"
                                />
                            </div>
                            <div className="auth-field">
                                <input
                                    type="password"
                                    name="password"
                                    placeholder="密码"
                                    value={loginForm.password}
                                    onChange={handleLoginChange}
                                    autoComplete="current-password"
                                />
                            </div>
                            {error && (
                                <div className="auth-error">{error}</div>
                            )}
                            <button type="submit" className="auth-submit" disabled={loading}>
                                {loading ? '登录中...' : '登录'}
                            </button>
                        </form>
                    )}

                    {activeTab === 'register' && (
                        <form className="auth-form" onSubmit={handleLocalRegister}>
                            <div className="auth-field">
                                <input
                                    type="text"
                                    name="username"
                                    placeholder="用户名"
                                    value={registerForm.username}
                                    onChange={handleRegisterChange}
                                    autoComplete="username"
                                />
                            </div>
                            <div className="auth-field">
                                <input
                                    type="email"
                                    name="email"
                                    placeholder="邮箱"
                                    value={registerForm.email}
                                    onChange={handleRegisterChange}
                                    autoComplete="email"
                                />
                            </div>
                            <div className="auth-field">
                                <input
                                    type="password"
                                    name="password"
                                    placeholder="密码（至少6位）"
                                    value={registerForm.password}
                                    onChange={handleRegisterChange}
                                    autoComplete="new-password"
                                />
                            </div>
                            <div className="auth-field">
                                <input
                                    type="password"
                                    name="confirmPassword"
                                    placeholder="确认密码"
                                    value={registerForm.confirmPassword}
                                    onChange={handleRegisterChange}
                                    autoComplete="new-password"
                                />
                            </div>
                            {error && (
                                <div className="auth-error">{error}</div>
                            )}
                            <button type="submit" className="auth-submit" disabled={loading}>
                                {loading ? '注册中...' : '注册'}
                            </button>
                        </form>
                    )}
                </div>
            </div>

            <style>{`
                .login-page {
                    position: fixed;
                    inset: 0;
                    background: #ffffff;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }

                .login-card {
                    display: flex;
                    width: 900px;
                    max-width: 95vw;
                    min-height: 540px;
                    border-radius: 16px;
                    overflow: hidden;
                    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15);
                }

                /* 左侧红色区域 */
                .login-brand {
                    width: 360px;
                    background: linear-gradient(135deg, #C20C0C 0%, #8B0000 100%);
                    padding: 48px 40px;
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    text-align: center;
                    color: white;
                }

                .brand-logo {
                    width: 80px;
                    height: 80px;
                    border-radius: 50%;
                    object-fit: cover;
                    margin-bottom: 24px;
                    border: 3px solid rgba(255,255,255,0.3);
                }

                .brand-title {
                    font-size: 26px;
                    font-weight: 700;
                    margin: 0 0 8px;
                    letter-spacing: 2px;
                }

                .brand-desc {
                    font-size: 14px;
                    opacity: 0.9;
                    margin: 0 0 40px;
                }

                .brand-features {
                    display: flex;
                    flex-direction: column;
                    gap: 12px;
                    width: 100%;
                }

                .feature-item {
                    background: rgba(255,255,255,0.15);
                    padding: 14px 20px;
                    border-radius: 10px;
                    font-size: 14px;
                    font-weight: 500;
                }

                /* 右侧白色表单区域 */
                .login-form {
                    flex: 1;
                    background: white;
                    padding: 48px 48px;
                    display: flex;
                    flex-direction: column;
                    justify-content: center;
                }

                .form-title {
                    font-size: 26px;
                    font-weight: 600;
                    color: #333;
                    margin: 0 0 8px;
                }

                .form-subtitle {
                    font-size: 14px;
                    color: #999;
                    margin: 0 0 32px;
                }

                .auth-tabs {
                    display: flex;
                    gap: 32px;
                    border-bottom: 2px solid #f0f0f0;
                    margin-bottom: 28px;
                }

                .auth-tab {
                    background: none;
                    border: none;
                    padding: 12px 0;
                    font-size: 16px;
                    color: #999;
                    cursor: pointer;
                    position: relative;
                    transition: color 0.2s;
                }

                .auth-tab.active {
                    color: #C20C0C;
                    font-weight: 500;
                }

                .auth-tab.active::after {
                    content: '';
                    position: absolute;
                    bottom: -2px;
                    left: 0;
                    right: 0;
                    height: 2px;
                    background: #C20C0C;
                }

                .auth-form {
                    display: flex;
                    flex-direction: column;
                    gap: 16px;
                }

                .auth-field input {
                    width: 100%;
                    height: 48px;
                    border: 1px solid #e0e0e0;
                    border-radius: 10px;
                    padding: 0 16px;
                    font-size: 15px;
                    color: #333;
                    outline: none;
                    transition: border-color 0.2s;
                    box-sizing: border-box;
                }

                .auth-field input:focus {
                    border-color: #C20C0C;
                }

                .auth-field input::placeholder {
                    color: #bbb;
                }

                .auth-error {
                    padding: 12px 14px;
                    background: #fff1f0;
                    border: 1px solid #ffccc7;
                    border-radius: 8px;
                    color: #C20C0C;
                    font-size: 14px;
                }

                .auth-submit {
                    height: 50px;
                    background: #C20C0C;
                    color: white;
                    border: none;
                    border-radius: 10px;
                    font-size: 16px;
                    font-weight: 500;
                    cursor: pointer;
                    transition: background 0.2s;
                    margin-top: 8px;
                }

                .auth-submit:hover:not(:disabled) {
                    background: #a00a0a;
                }

                .auth-submit:disabled {
                    opacity: 0.7;
                    cursor: not-allowed;
                }

                @media (max-width: 768px) {
                    .login-card {
                        flex-direction: column;
                        min-height: auto;
                    }
                    .login-brand {
                        width: 100%;
                        padding: 32px 24px;
                    }
                    .brand-features {
                        display: none;
                    }
                    .login-form {
                        padding: 32px 24px;
                    }
                }
            `}</style>
        </div>
    );
}

export default LoginPage;
