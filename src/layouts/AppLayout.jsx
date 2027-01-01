import React, { useState, useEffect, useMemo, useCallback, useDeferredValue, lazy, Suspense } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams, useMatch } from 'react-router-dom';
import {
  useLibraryData,
  useUserLibrary,
  usePlayerState,
  usePlayerActions,
} from '../context/LibraryContext';
import { filterVideosBySearch, stripSearchPrefixes } from '../utils/videoFilters';

const Player = lazy(() => import('../components/Player'));
const AdvancedSearchPanel = lazy(() => import('../components/AdvancedSearchPanel'));

export default function AppLayout() {
  const { allVideos, availableResolutions } = useLibraryData();
  const { tags, ratings, availableRatings } = useUserLibrary();
  const { selectedVideo, isMiniPlayer, queue, autoplay, showAdvancedSearch } = usePlayerState();
  const {
    setIsMiniPlayer,
    handleVideoSelect,
    handleClosePlayer,
    handleAdvance,
    handleQueueReorder,
    handleQueueRemove,
    handleToggleAutoplay,
    setShowAdvancedSearch,
  } = usePlayerActions();

  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tagMatch = useMatch('/tags/:tagName');
  const activeTag = tagMatch?.params?.tagName ? decodeURIComponent(tagMatch.params.tagName) : null;

  const searchQuery = searchParams.get('search') || '';
  const [isMonitorSize, setIsMonitorSize] = useState(false);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [searchHighlight, setSearchHighlight] = useState(-1);

  useEffect(() => {
    document.documentElement.style.zoom = isMonitorSize ? '1.75' : '1';
  }, [isMonitorSize]);

  // ⌘K / Ctrl+K shortcut to focus search
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        document.getElementById('search-input')?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const deferredSearchQuery = useDeferredValue(searchQuery);

  const searchResults = useMemo(() => {
    if (!deferredSearchQuery.trim()) return [];
    return filterVideosBySearch(allVideos, deferredSearchQuery, ratings);
  }, [allVideos, deferredSearchQuery, ratings]);

  const isInSearchableRoute =
    location.pathname.startsWith('/videos') ||
    location.pathname.startsWith('/favorites') ||
    location.pathname.startsWith('/tags') ||
    location.pathname.startsWith('/movies') ||
    location.pathname.startsWith('/singers') ||
    location.pathname.startsWith('/latest') ||
    location.pathname.startsWith('/suggestions');

  const updateSearch = useCallback(
    (nextValue) => {
      setSearchHighlight(-1);
      if (isInSearchableRoute) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            if (nextValue) {
              next.set('search', nextValue);
            } else {
              next.delete('search');
            }
            return next;
          },
          { replace: true },
        );
      } else if (nextValue) {
        const next = new URLSearchParams();
        next.set('search', nextValue);
        navigate(`/videos?${next.toString()}`);
      }
    },
    [isInSearchableRoute, navigate, setSearchParams],
  );

  const handleTagChangeFromPanel = useCallback(
    (nextTag) => {
      if (nextTag) {
        navigate(`/tags/${encodeURIComponent(nextTag)}`);
      } else {
        navigate('/videos');
      }
    },
    [navigate],
  );

  const handleBrandClick = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handlePlayerClose = useCallback(() => {
    handleClosePlayer();
    if (location.pathname.startsWith('/watch/')) {
      navigate(location.state?.backTo || '/');
    }
  }, [handleClosePlayer, location.pathname, location.state, navigate]);

  const scriptsBackTo =
    location.pathname === '/scripts'
      ? location.state?.backTo || '/'
      : `${location.pathname}${location.search}`;

  return (
    <div className="app">
      <div className="sticky-nav">
        <header className="header">
          <div className="header__top-row">
            <Link
              to="/"
              className="header__brand"
              onClick={handleBrandClick}
              aria-label="YouTube Library Home"
            >
              <div className="header__play-btn">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="white">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </div>
              <div className="header__brand-text">
                <h1 className="header__logo">YouTube</h1>
                <span className="header__tagline">Library</span>
              </div>
            </Link>

            <div className="header__search">
              <svg
                className="header__search-icon"
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                id="search-input"
                type="text"
                className="header__search-input"
                placeholder="Search videos..."
                value={searchQuery}
                onChange={(e) => updateSearch(e.target.value)}
                onFocus={() => setIsSearchFocused(true)}
                onBlur={() => setTimeout(() => setIsSearchFocused(false), 250)}
                onKeyDown={(e) => {
                  const suggestions = searchResults.slice(0, 6);
                  if (!isSearchFocused || !searchQuery.trim() || suggestions.length === 0) {
                    return;
                  }
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setSearchHighlight((prev) =>
                      prev < suggestions.length - 1 ? prev + 1 : 0,
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setSearchHighlight((prev) =>
                      prev > 0 ? prev - 1 : suggestions.length - 1,
                    );
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    if (searchHighlight >= 0) {
                      const selected = suggestions[searchHighlight];
                      if (selected) {
                        handleVideoSelect(selected);
                        setIsSearchFocused(false);
                        document.getElementById('search-input')?.blur();
                      }
                    } else if (searchQuery.trim()) {
                      if (!isInSearchableRoute) {
                        const next = new URLSearchParams();
                        next.set('search', searchQuery);
                        navigate(`/videos?${next.toString()}`);
                      }
                      setIsSearchFocused(false);
                      document.getElementById('search-input')?.blur();
                    }
                  }
                }}
                autoComplete="off"
              />
              <div className="header__search-actions">
                <button
                  className="header__search-tips"
                  title="Advanced Search Filters"
                  onClick={() => setShowAdvancedSearch(true)}
                  aria-label="Advanced Search Filters"
                  style={{
                    background: 'transparent',
                    border: 'none',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="16" x2="12" y2="12"></line>
                    <line x1="12" y1="8" x2="12.01" y2="8"></line>
                  </svg>
                </button>

                {searchQuery ? (
                  <button
                    className="header__search-clear"
                    onClick={() => updateSearch('')}
                    aria-label="Clear search"
                  >
                    ✕
                  </button>
                ) : (
                  <kbd className="header__search-kbd">⌘K</kbd>
                )}
              </div>

              {isSearchFocused && searchQuery.trim() && (
                <div className="search-dropdown">
                  {searchResults.length > 0 ? (
                    <>
                      <div className="search-dropdown__header">
                        <span className="search-dropdown__section-title">Top Results</span>
                        <span className="search-dropdown__count">
                          {searchResults.length} found
                        </span>
                      </div>
                      <div className="search-dropdown__list">
                        {searchResults.slice(0, 6).map((v, idx) => {
                          const query = stripSearchPrefixes(searchQuery);
                          let titleParts = [v.title];
                          if (query) {
                            const regex = new RegExp(
                              `(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`,
                              'gi',
                            );
                            titleParts = v.title.split(regex);
                          }
                          return (
                            <div
                              key={v.youtubeLinkID || v.title}
                              className={`search-dropdown__item ${idx === searchHighlight ? 'search-dropdown__item--active' : ''}`}
                              onMouseDown={() => {
                                handleVideoSelect(v);
                                setIsSearchFocused(false);
                              }}
                              onMouseEnter={() => setSearchHighlight(idx)}
                            >
                              <div className="search-dropdown__thumb-wrap">
                                <img
                                  className="search-dropdown__thumb"
                                  src={v.thumbnail}
                                  alt=""
                                  loading="lazy"
                                />
                                {v.duration && (
                                  <span className="search-dropdown__duration">
                                    {v.duration}
                                  </span>
                                )}
                              </div>
                              <div className="search-dropdown__info">
                                <span className="search-dropdown__title">
                                  {titleParts.map((part, i) =>
                                    part.toLowerCase() === query.toLowerCase() ? (
                                      <mark key={i} className="search-dropdown__highlight">
                                        {part}
                                      </mark>
                                    ) : (
                                      <span key={i}>{part}</span>
                                    ),
                                  )}
                                </span>
                                <div className="search-dropdown__meta">
                                  {v.group && v.category && (
                                    <span className="search-dropdown__category">
                                      {v.group} › {v.category}
                                    </span>
                                  )}
                                  {v.resolution && (
                                    <span
                                      className={`search-dropdown__badge ${v.resolution === '8K' ? 'search-dropdown__badge--8k' : v.resolution === '4K' ? 'search-dropdown__badge--4k' : ''}`}
                                    >
                                      {v.resolution}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <div className="search-dropdown__action">
                                <svg
                                  width="14"
                                  height="14"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                >
                                  <polyline points="9 18 15 12 9 6" />
                                </svg>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {searchResults.length > 6 && (
                        <button
                          type="button"
                          className="search-dropdown__footer"
                          style={{ width: '100%', background: 'transparent', border: 'none', cursor: 'pointer' }}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            if (!isInSearchableRoute) {
                              const next = new URLSearchParams();
                              next.set('search', searchQuery);
                              navigate(`/videos?${next.toString()}`);
                            }
                            setIsSearchFocused(false);
                            document.getElementById('search-input')?.blur();
                          }}
                        >
                          <span>Show all {searchResults.length} results</span>
                          <kbd className="search-dropdown__footer-kbd">↵</kbd>
                        </button>
                      )}
                    </>
                  ) : (
                    <div className="search-dropdown__empty">
                      <svg
                        width="32"
                        height="32"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <circle cx="11" cy="11" r="8" />
                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
                        <line x1="8" y1="11" x2="14" y2="11" />
                      </svg>
                      <span className="search-dropdown__empty-title">No Results</span>
                      <span className="search-dropdown__empty-subtitle">
                        Try a different search term
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <nav className="header__right" aria-label="Main navigation">
              <NavLink
                to="/movies"
                className={({ isActive }) =>
                  `header__analytics-btn${isActive ? ' header__analytics-btn--active' : ''}`
                }
                title="Movies"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"></rect>
                  <line x1="7" y1="2" x2="7" y2="22"></line>
                  <line x1="17" y1="2" x2="17" y2="22"></line>
                  <line x1="2" y1="12" x2="22" y2="12"></line>
                  <line x1="2" y1="7" x2="7" y2="7"></line>
                  <line x1="2" y1="17" x2="7" y2="17"></line>
                  <line x1="17" y1="7" x2="22" y2="7"></line>
                  <line x1="17" y1="17" x2="22" y2="17"></line>
                </svg>
                <span>Movies</span>
              </NavLink>

              <NavLink
                to="/singers"
                className={({ isActive }) =>
                  `header__analytics-btn${isActive ? ' header__analytics-btn--active' : ''}`
                }
                title="Singers"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M9 18V5l12-2v13"></path>
                  <circle cx="6" cy="18" r="3"></circle>
                  <circle cx="18" cy="16" r="3"></circle>
                </svg>
                <span>Singers</span>
              </NavLink>

              <NavLink
                to="/latest"
                className={({ isActive }) =>
                  `header__analytics-btn${isActive ? ' header__analytics-btn--active' : ''}`
                }
                title="Latest 8K & 4K Releases"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon>
                </svg>
                <span>Latest</span>
              </NavLink>

              <NavLink
                to="/suggestions"
                className={({ isActive }) =>
                  `header__analytics-btn${isActive ? ' header__analytics-btn--active' : ''}`
                }
                title="Smart Movie Suggestions (TMDB + 8K/4K)"
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 3l1.9 5.8h6.1l-4.9 3.6 1.9 5.8L12 14.6 7 18.2l1.9-5.8L4 8.8h6.1z" />
                </svg>
                <span>Suggest</span>
              </NavLink>

              <button
                className="header__scripts-btn"
                onClick={() => setIsMonitorSize(!isMonitorSize)}
                title={
                  isMonitorSize
                    ? 'Switch to Laptop Size (100%)'
                    : 'Switch to Monitor Size (175%)'
                }
                style={{ padding: '8px' }}
              >
                {isMonitorSize ? (
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                    <path d="M8 21h8" />
                    <path d="M12 17v4" />
                  </svg>
                ) : (
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                    <path d="M2 20h20" />
                  </svg>
                )}
              </button>

              <NavLink
                to="/scripts"
                state={{ backTo: scriptsBackTo }}
                className={({ isActive }) =>
                  `header__scripts-btn${isActive ? ' header__scripts-btn--active' : ''}`
                }
                title="Scripts & Data"
                aria-label="Scripts & Data"
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="12" cy="12" r="3" />
                  <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
                </svg>
              </NavLink>
            </nav>
          </div>
        </header>
      </div>

      {/* Routed Page Content */}
      <Outlet />

      {/* Persistent Player Modal (stays mounted across route changes for mini-player) */}
      {selectedVideo && (
        <Suspense fallback={null}>
          <Player
            video={selectedVideo}
            allVideos={allVideos}
            onVideoSelect={handleVideoSelect}
            onClose={handlePlayerClose}
            isMiniPlayer={isMiniPlayer}
            onToggleMini={() => setIsMiniPlayer((prev) => !prev)}
            queue={queue}
            autoplay={autoplay}
            onAdvance={handleAdvance}
            onQueueReorder={handleQueueReorder}
            onQueueRemove={handleQueueRemove}
            onToggleAutoplay={handleToggleAutoplay}
          />
        </Suspense>
      )}

      {showAdvancedSearch && (
        <Suspense fallback={null}>
          <AdvancedSearchPanel
            isOpen={showAdvancedSearch}
            onClose={() => setShowAdvancedSearch(false)}
            searchQuery={searchQuery}
            onSearchChange={updateSearch}
            availableResolutions={availableResolutions}
            allVideos={allVideos}
            tags={tags}
            activeTag={activeTag}
            onTagChange={handleTagChangeFromPanel}
            availableRatings={availableRatings}
          />
        </Suspense>
      )}
    </div>
  );
}
