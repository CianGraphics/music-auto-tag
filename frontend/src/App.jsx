/**
 * 音乐自动标签系统 - 主页面组件
 *
 * 功能说明：
 * - 整个应用的主页面
 * - 包含导航栏、侧边栏、内容区域、底部播放器
 * - 支持页面切换：主页、AI分析、喜欢的音乐等
 */

import React, { useState, useRef, useEffect } from 'react';
import HomePage from './pages/HomePage';
import AnalysisPage from './pages/AnalysisPage';
import UploadPage from './pages/UploadPage';
import LikedSongsPage from './pages/LikedSongsPage';
import LibraryPage from './pages/LibraryPage';
import LoginPage from './pages/LoginPage';
import PlaylistAnalysisPage from './pages/PlaylistAnalysisPage';
import RecommendPage from './pages/RecommendPage';
import PlayerBar from './components/PlayerBar';
import { PlayerProvider } from './context/PlayerContext';
import { FavoritesProvider } from './context/FavoritesContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import './style.css';

const API_BASE_URL = 'http://localhost:3000';

// 用户信息弹窗组件
function UserPopup({ user, onClose, onLogout }) {
    const popupRef = useRef(null);

    useEffect(() => {
        function handleClickOutside(event) {
            if (popupRef.current && !popupRef.current.contains(event.target)) {
                onClose();
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, [onClose]);

    return (
        <div className="user-popup" ref={popupRef}>
            <div className="user-popup-header">
                <div className="user-popup-avatar">
                    <img src="./src/assets/用户.svg" alt="用户" />
                </div>
                <div className="user-popup-info">
                    <div className="user-popup-name">{user?.nickname || user?.username}</div>
                    <div className="user-popup-email">{user?.email}</div>
                </div>
            </div>
            <div className="user-popup-divider"></div>
            <button className="user-popup-logout" onClick={onLogout}>
                <img src="./src/assets/设置.svg" alt="退出" />
                <span>退出登录</span>
            </button>
        </div>
    );
}

function AppContent() {
    const { isAuthenticated, loading, user, logout } = useAuth();
    const [currentPage, setCurrentPage] = useState('home');
    const [searchKeyword, setSearchKeyword] = useState('');
    const [showUserPopup, setShowUserPopup] = useState(false);

    // 监听导航事件
    useEffect(() => {
        const handleNavigate = (e) => {
            if (e.detail && e.detail.page) {
                setCurrentPage(e.detail.page);
            }
        };
        window.addEventListener('navigate', handleNavigate);
        return () => window.removeEventListener('navigate', handleNavigate);
    }, []);

    // 加载中显示
    if (loading) {
        return (
            <div className="app-loading">
                <div className="loading-spinner"></div>
                <p>加载中...</p>
                <style>{`
                    .app-loading {
                        position: fixed;
                        inset: 0;
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        justify-content: center;
                        background: #f5f5f5;
                        gap: 16px;
                    }
                    .app-loading .loading-spinner {
                        width: 40px;
                        height: 40px;
                        border: 3px solid #f0f0f0;
                        border-top-color: #C20C0C;
                        border-radius: 50%;
                        animation: spin 0.8s linear infinite;
                    }
                    .app-loading p {
                        color: #999;
                        font-size: 14px;
                    }
                    @keyframes spin {
                        to { transform: rotate(360deg); }
                    }
                `}</style>
            </div>
        );
    }

    // 未登录显示登录页面
    if (!isAuthenticated) {
        return <LoginPage />;
    }

    const handleNavClick = (page) => {
        setCurrentPage(page);
    };

    // 处理搜索提交
    const handleSearchSubmit = (e) => {
        if (e.key === 'Enter' && searchKeyword.trim()) {
            // 跳转到主页并显示搜索结果
            setCurrentPage('home');
            // 触发主页刷新搜索
            window.dispatchEvent(new CustomEvent('search-songs', { 
                detail: { keyword: searchKeyword.trim() } 
            }));
        }
    };

    const renderContent = () => {
        switch (currentPage) {
            case 'home':
                return <HomePage searchKeyword={searchKeyword} onSearchClear={() => setSearchKeyword('')} />;
            case 'analysis':
                return <AnalysisPage />;
            case 'liked':
                return <LikedSongsPage />;
            case 'upload':
                return <UploadPage />;
            case 'library':
                return <LibraryPage />;
            case 'playlist-analysis':
                return <PlaylistAnalysisPage />;
            case 'recommend':
                return <RecommendPage />;
            default:
                return <HomePage searchKeyword={searchKeyword} onSearchClear={() => setSearchKeyword('')} />;
        }
    };

    return (
        <div className="app">
            {/* 顶部导航栏 */}
            <nav className="navbar">
                <div className="navbar-left">
                    <img src="./src/assets/音乐标注系统.svg" alt="logo" className="logo-icon"/>
                    <span className="logo-text">音乐自动标签</span>
                    <div className="navbar-search">
                        <input
                            type="text"
                            className="navbar-search-input"
                            placeholder="搜索歌曲..."
                            value={searchKeyword}
                            onChange={(e) => setSearchKeyword(e.target.value)}
                            onKeyDown={handleSearchSubmit}
                        />
                        <div className="navbar-search-icon">
                            <img src="./src/assets/搜索.svg" alt="搜索" />
                        </div>
                    </div>
                </div>
                <div className="navbar-right">
                    {/* 用户信息 */}
                    <div className="navbar-user">
                        <button 
                            className="user-avatar-btn" 
                            onClick={() => setShowUserPopup(!showUserPopup)}
                            title="用户信息"
                        >
                            <img src="./src/assets/用户.svg" alt="用户" />
                        </button>
                        {showUserPopup && (
                            <UserPopup 
                                user={user} 
                                onClose={() => setShowUserPopup(false)}
                                onLogout={() => {
                                    setShowUserPopup(false);
                                    logout();
                                }}
                            />
                        )}
                        <button className="settings-btn" title="设置">
                            <img src="./src/assets/设置.svg" alt="设置" />
                        </button>
                    </div>
                </div>
            </nav>

            {/* 主体区域 */}
            <div className="main-container">
                {/* 侧边栏 */}
                <aside className="sidebar">
                    <ul className="sidebar-nav">
                        <li
                            className={`sidebar-item ${currentPage === 'home' ? 'active' : ''}`}
                            onClick={() => handleNavClick('home')}
                        >
                            <img src="./src/assets/主页.svg" alt="主页" />
                            <span>主页</span>
                        </li>
                        <li
                            className={`sidebar-item ${currentPage === 'liked' ? 'active' : ''}`}
                            onClick={() => handleNavClick('liked')}
                        >
                            <img src="./src/assets/喜欢like.svg" alt="喜欢" />
                            <span>喜欢的音乐</span>
                        </li>
                        <li
                            className={`sidebar-item ${currentPage === 'upload' ? 'active' : ''}`}
                            onClick={() => handleNavClick('upload')}
                        >
                            <img src="./src/assets/本地上传.svg" alt="上传" />
                            <span>本地上传</span>
                        </li>
                        <li
                            className={`sidebar-item ${currentPage === 'analysis' ? 'active' : ''}`}
                            onClick={() => handleNavClick('analysis')}
                        >
                            <img src="./src/assets/AI分析.svg" alt="AI分析" />
                            <span>AI分析</span>
                        </li>
                        <li
                            className={`sidebar-item ${currentPage === 'playlist-analysis' ? 'active' : ''}`}
                            onClick={() => handleNavClick('playlist-analysis')}
                        >
                            <img src="./src/assets/歌单分析.svg" alt="歌单分析" />
                            <span>歌单分析</span>
                        </li>
                        <li
                            className={`sidebar-item ${currentPage === 'recommend' ? 'active' : ''}`}
                            onClick={() => handleNavClick('recommend')}
                        >
                            <img src="./src/assets/个性推荐.svg" alt="个性推荐" />
                            <span>个性推荐</span>
                        </li>
                        <li
                            className={`sidebar-item ${currentPage === 'library' ? 'active' : ''}`}
                            onClick={() => handleNavClick('library')}
                        >
                            <img src="./src/assets/icon-曲库.svg" alt="曲库" />
                            <span>个人曲库</span>
                        </li>
                    </ul>
                </aside>

                {/* 主内容区域 */}
                <main className="content">
                    {renderContent()}
                </main>
            </div>

            {/* 底部播放器 */}
            <PlayerBar />
        </div>
    );
}

function App() {
    return (
        <AuthProvider>
            <PlayerProvider>
                <FavoritesProvider>
                    <AppContent />
                </FavoritesProvider>
            </PlayerProvider>
        </AuthProvider>
    );
}

export default App;
