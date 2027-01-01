import React, { useState, useMemo, useCallback, lazy, Suspense } from 'react';
import MovieCard from './MovieCard';
import VideoGrid from '../VideoGrid';
import Dropdown from '../Dropdown';
import { useMovie8kUpgrades } from '../../hooks/useMovie8kUpgrades';
import { formatRelativeDate } from '../../utils/latestFormatters';
import '../../styles/movies/Movies.css';

const MovieDetail = lazy(() => import('./MovieDetail'));

const SORT_OPTIONS = [
  { value: 'Date (Newest)', label: 'Date (Newest)' },
  { value: 'Date (Oldest)', label: 'Date (Oldest)' },
  { value: 'Rating (Highest)', label: 'Rating (Highest)' },
  { value: 'Rating (Lowest)', label: 'Rating (Lowest)' }
];

const VIEW_OPTIONS = [
  { value: 'Albums', label: 'Albums' },
  { value: 'Flat', label: 'Flat' }
];

const RESOLUTION_OPTIONS = [
  { value: 'All Quality', label: 'All Quality' },
  { value: '8K', label: '8K Ultra' },
  { value: '4K', label: '4K' }
];

const UPGRADE_TIMEFRAME_OPTIONS = [
  { value: '30d', label: '30d' },
  { value: '90d', label: '90d' },
  { value: '180d', label: '180d' },
  { value: '360d', label: '360d' }
];

function formatRelativeChecked(timestamp) {
  if (!timestamp) return '';
  const diffMin = Math.floor((Date.now() - timestamp) / 60000);
  if (diffMin < 1) return 'just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

export default function MoviesSection({ moviesData, onVideoSelect, onOpenMovie, searchQuery = '', isLocal = false }) {
  const [activeLanguage, setActiveLanguage] = useState('All');
  const [activeSort, setActiveSort] = useState('Date (Newest)');
  const [viewMode, setViewMode] = useState('Albums');
  const [activeResolution, setActiveResolution] = useState('All Quality');
  const [selectedMovie, setSelectedMovie] = useState(null);
  const [onlyWithUpgrades, setOnlyWithUpgrades] = useState(false);
  const [showUpgradePanel, setShowUpgradePanel] = useState(false);
  const [copiedId, setCopiedId] = useState('');

  // Parse movies from data
  const allMovies = useMemo(() => {
    if (!moviesData?.movies) return [];
    return Object.values(moviesData.movies);
  }, [moviesData]);

  const {
    upgrades,
    scanMeta,
    timeframe: upgradeTimeframe,
    setTimeframe: setUpgradeTimeframe,
    scanning: checkingUpgrades,
    error: upgradeError,
    hasApiKey,
    runScan,
    dismissMatch,
    resetDismissed,
    dismissedCount,
  } = useMovie8kUpgrades(allMovies, isLocal);

  // Extract unique languages with counts
  const languages = useMemo(() => {
    const langMap = {};
    allMovies.forEach((m) => {
      const lang = m.language || 'Other';
      langMap[lang] = (langMap[lang] || 0) + 1;
    });
    return Object.entries(langMap).sort((a, b) => b[1] - a[1]);
  }, [allMovies]);

  // Filter by language and search query, then sort
  const filteredMovies = useMemo(() => {
    let result = allMovies;

    if (onlyWithUpgrades) {
      result = result.filter((m) => (upgrades.byMovieId[m.tmdbId]?.length || 0) > 0);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(m => 
        (m.title && m.title.toLowerCase().includes(q)) || 
        (m.originalTitle && m.originalTitle.toLowerCase().includes(q))
      );
    }

    if (activeLanguage !== 'All') {
      result = result.filter((m) => (m.language || 'Other') === activeLanguage);
    }

    // Sort a shallow copy so allMovies is never mutated in place
    return [...result].sort((a, b) => {
      if (activeSort.startsWith('Date')) {
        const dateA = a.releaseDate || `${a.year || '1970'}-01-01`;
        const dateB = b.releaseDate || `${b.year || '1970'}-01-01`;
        if (activeSort === 'Date (Newest)') {
          return dateB.localeCompare(dateA);
        } else {
          return dateA.localeCompare(dateB);
        }
      } else {
        const valA = parseFloat(a.voteAverage) || 0;
        const valB = parseFloat(b.voteAverage) || 0;
        if (activeSort === 'Rating (Highest)') {
          return valB - valA;
        } else {
          return valA - valB;
        }
      }
    });
  }, [allMovies, onlyWithUpgrades, upgrades.byMovieId, activeLanguage, searchQuery, activeSort]);

  const flattenedVideos = useMemo(() => {
    if (viewMode !== 'Flat') return [];
    
    const videos = [];
    filteredMovies.forEach(movie => {
      if (movie.videos && movie.videos.length > 0) {
        movie.videos.forEach(v => {
          const is8K = v.resolution === '8K';
          const is4K = v.resolution === '4K';
          const res = is8K ? '8K' : is4K ? '4K' : 'Other';

          if (activeResolution === 'All Quality' || activeResolution === res) {
            videos.push({
              ...v,
              group: 'Movies',
              category: movie.language || '',
              type: movie.title || '',
              resolution: v.resolution || ''
            });
          }
        });
      }
    });
    return videos;
  }, [filteredMovies, viewMode, activeResolution]);

  const handleMovieClick = useCallback((movie) => {
    if (onOpenMovie) {
      onOpenMovie(movie);
    } else {
      setSelectedMovie(movie);
    }
  }, [onOpenMovie]);

  const handleCloseDetail = useCallback(() => {
    setSelectedMovie(null);
  }, []);

  const handleVideoSelect = useCallback((video) => {
    if (!selectedMovie) return;

    // Enrich video with movie context for player display
    const enrich = (v) => ({
      ...v,
      group: 'Movies',
      category: selectedMovie.language || '',
      type: selectedMovie.title || '',
    });

    const enrichedVideo = enrich(video);
    const enrichedAlbum = (selectedMovie.videos || []).map(enrich);
    
    setSelectedMovie(null);
    onVideoSelect(enrichedVideo, enrichedAlbum);
  }, [selectedMovie, onVideoSelect]);

  const handleFlatVideoSelect = useCallback((video) => {
    onVideoSelect(video, flattenedVideos);
  }, [onVideoSelect, flattenedVideos]);

  const languageOptions = useMemo(() => [
    { value: 'All', label: 'All Languages', count: allMovies.length },
    ...languages.map(([lang, count]) => ({
      value: lang,
      label: lang,
      count
    }))
  ], [allMovies.length, languages]);

  const handlePlayUpgrade = useCallback((match) => {
    const candidate = {
      ...match.candidateVideo,
      group: 'Movies',
      category: match.movieLanguage || '',
      type: `${match.movieTitle} (8K Upgrade)`,
    };
    onVideoSelect(candidate, [candidate]);
  }, [onVideoSelect]);

  const handleCopyUpgradeUrl = useCallback((videoId) => {
    const url = `https://www.youtube.com/watch?v=${videoId}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedId(videoId);
    setTimeout(() => setCopiedId((prev) => (prev === videoId ? '' : prev)), 1800);
  }, []);

  const handleCheckUpgrades = useCallback(async () => {
    await runScan({
      forceRefresh: Boolean(scanMeta && scanMeta.timeframe === upgradeTimeframe),
      targetTimeframe: upgradeTimeframe,
    });
    setShowUpgradePanel(true);
  }, [runScan, scanMeta, upgradeTimeframe]);

  if (allMovies.length === 0) return null;

  return (
    <section className="movies-section">
      {/* Header */}
      <div className="movies-section__header">
        <span className="movies-section__icon">🎬</span>
        <span className="movies-section__title">Movies</span>
        <div className="movies-section__line" />
        <div className="movies-upgrade-bar">
          {upgrades.songCount > 0 && (
            <button
              type="button"
              className={`movies-upgrade-pill ${showUpgradePanel ? 'movies-upgrade-pill--active' : ''}`}
              onClick={() => setShowUpgradePanel((prev) => !prev)}
              title="Toggle 8K upgrade suggestions"
            >
              ↑ {upgrades.songCount} 8K {upgrades.songCount === 1 ? 'upgrade' : 'upgrades'}
            </button>
          )}
          <select
            className="movies-upgrade-timeframe"
            value={upgradeTimeframe}
            onChange={(e) => setUpgradeTimeframe(e.target.value)}
            aria-label="8K scan timeframe"
            title="How far back to scan saved channels"
          >
            {UPGRADE_TIMEFRAME_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
          <button
            type="button"
            className="movies-upgrade-scan-btn"
            onClick={handleCheckUpgrades}
            disabled={checkingUpgrades || !hasApiKey}
            title={
              hasApiKey
                ? 'Scan your saved channels for newly uploaded 8K versions of non-8K movie songs'
                : 'Add VITE_YOUTUBE_API_KEY in .env.local to scan saved channels'
            }
          >
            {checkingUpgrades ? 'Scanning…' : 'Check 8K'}
          </button>
        </div>
      </div>

      {/* Upgrade Error / Status Panel */}
      {upgradeError && (
        <div className="movies-upgrade-alert">{upgradeError}</div>
      )}

      {showUpgradePanel && (
        <div className="movies-upgrade-panel">
          <div className="movies-upgrade-panel__header">
            <div>
              <h3 className="movies-upgrade-panel__title">
                {upgrades.songCount > 0
                  ? `${upgrades.songCount} potential 8K upgrade${upgrades.songCount === 1 ? '' : 's'} across ${upgrades.movieCount} movie${upgrades.movieCount === 1 ? '' : 's'}`
                  : 'No new 8K upgrades found yet'}
              </h3>
              {scanMeta && (
                <p className="movies-upgrade-panel__meta">
                  Checked {formatRelativeChecked(scanMeta.fetchedAt)} · {scanMeta.channelCount} saved channels · {scanMeta.scannedCount} uploads scanned ({scanMeta.candidate8kCount} in 8K, {scanMeta.timeframe})
                  {scanMeta.fromCache ? ' · cached' : ''}
                </p>
              )}
            </div>
            <div className="movies-upgrade-panel__actions">
              {upgrades.movieCount > 0 && (
                <button
                  type="button"
                  className={`movies-upgrade-chip ${onlyWithUpgrades ? 'movies-upgrade-chip--active' : ''}`}
                  onClick={() => setOnlyWithUpgrades((prev) => !prev)}
                >
                  {onlyWithUpgrades ? 'Showing Upgrade Movies' : 'Filter Grid'}
                </button>
              )}
              {dismissedCount > 0 && (
                <button
                  type="button"
                  className="movies-upgrade-chip"
                  onClick={resetDismissed}
                >
                  Restore {dismissedCount} dismissed
                </button>
              )}
              <button
                type="button"
                className="movies-upgrade-chip"
                onClick={() => setShowUpgradePanel(false)}
                aria-label="Close upgrades panel"
              >
                ✕
              </button>
            </div>
          </div>

          {upgrades.allMatches.length > 0 && (
            <div className="movies-upgrade-list">
              {upgrades.allMatches.map((match) => {
                const cand = match.candidateVideo;
                const orig = match.originalVideo;
                const ytUrl = `https://www.youtube.com/watch?v=${cand.youtubeLinkID}`;
                const targetMovie = allMovies.find((m) => m.tmdbId === match.movieId);
                return (
                  <div key={match.key} className="movies-upgrade-item">
                    <img
                      src={cand.thumbnail || `https://img.youtube.com/vi/${cand.youtubeLinkID}/hqdefault.jpg`}
                      alt=""
                      className="movies-upgrade-item__thumb"
                      loading="lazy"
                    />
                    <div className="movies-upgrade-item__body">
                      <div className="movies-upgrade-item__top">
                        <button
                          type="button"
                          className="movies-upgrade-item__movie"
                          onClick={() => targetMovie && handleMovieClick(targetMovie)}
                        >
                          {match.movieTitle}
                        </button>
                        <span className="movies-upgrade-item__res">
                          {orig.resolution || 'SD'} → <strong>8K</strong>
                        </span>
                        <span className={`movies-upgrade-item__conf movies-upgrade-item__conf--${match.confidence}`}>
                          {match.confidence === 'high' ? 'High match' : 'Possible'}
                        </span>
                      </div>
                      <div className="movies-upgrade-item__title" title={cand.title}>
                        {cand.title}
                      </div>
                      <div className="movies-upgrade-item__meta">
                        {cand.channelTitle && <span>{cand.channelTitle}</span>}
                        {cand.date && <span>{formatRelativeDate(cand.date)}</span>}
                        {match.reasons.length > 0 && <span>{match.reasons.join(' · ')}</span>}
                      </div>
                    </div>
                    <div className="movies-upgrade-item__btns">
                      <button
                        type="button"
                        className="movies-upgrade-btn movies-upgrade-btn--primary"
                        onClick={() => handlePlayUpgrade(match)}
                      >
                        ▶ Play 8K
                      </button>
                      <button
                        type="button"
                        className="movies-upgrade-btn"
                        onClick={() => handleCopyUpgradeUrl(cand.youtubeLinkID)}
                      >
                        {copiedId === cand.youtubeLinkID ? '✓ Copied' : 'Copy'}
                      </button>
                      <a
                        href={ytUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="movies-upgrade-btn"
                        title="Open on YouTube"
                      >
                        ↗
                      </a>
                      <button
                        type="button"
                        className="movies-upgrade-btn movies-upgrade-btn--ghost"
                        onClick={() => dismissMatch(match.key)}
                        title="Dismiss this suggestion"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Controls row */}
      <div className="movies-section__controls">
        {/* Language dropdown */}
        {languages.length > 1 && (
          <div className="movies-section__lang-dropdown">
            <Dropdown
              id="language-select"
              value={activeLanguage}
              options={languageOptions}
              onChange={setActiveLanguage}
              placeholder="All Languages"
            />
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
          
          {/* Resolution Filter (only in Flat view) */}
          {viewMode === 'Flat' && (
            <div className="movies-section__sort">
              <span className="movies-section__sort-label">Quality:</span>
              <Dropdown
                id="res-select"
                value={activeResolution}
                options={RESOLUTION_OPTIONS}
                onChange={setActiveResolution}
                placeholder="All Quality"
              />
            </div>
          )}
          {/* Sort Controls */}
          <div className="movies-section__sort">
            <span className="movies-section__sort-label">Sort by:</span>
            <Dropdown
              id="sort-select"
              value={activeSort}
              options={SORT_OPTIONS}
              onChange={setActiveSort}
              placeholder="Sort by"
            />
          </div>

          {/* View Toggle */}
          <div className="movies-section__sort">
            <span className="movies-section__sort-label">View:</span>
            <Dropdown
              id="view-select"
              value={viewMode}
              options={VIEW_OPTIONS}
              onChange={setViewMode}
              placeholder="View Mode"
            />
          </div>
        </div>
      </div>

      {/* Content Grid */}
      {viewMode === 'Albums' ? (
        filteredMovies.length > 0 ? (
          <div className="movies-section__grid">
            {filteredMovies.map((movie, index) => (
              <MovieCard
                key={movie.tmdbId}
                movie={movie}
                onClick={handleMovieClick}
                index={index}
                upgradeCount={upgrades.byMovieId[movie.tmdbId]?.length || 0}
              />
            ))}
          </div>
        ) : (
          <div className="movies-section__empty">
            <div className="movies-section__empty-icon">🎬</div>
            <p className="movies-section__empty-text">No movies found for this filter.</p>
          </div>
        )
      ) : (
        <VideoGrid 
          videos={flattenedVideos}
          onVideoSelect={handleFlatVideoSelect}
        />
      )}

      {/* Movie Detail Modal */}
      {selectedMovie && (
        <Suspense fallback={null}>
          <MovieDetail
            key={selectedMovie.tmdbId}
            movie={selectedMovie}
            allMovies={allMovies}
            onClose={handleCloseDetail}
            onVideoSelect={handleVideoSelect}
            onMovieClick={handleMovieClick}
            movieUpgrades={upgrades.byMovieId[selectedMovie.tmdbId] || []}
            upgradesBySongId={upgrades.bySongId}
            onDismissUpgrade={dismissMatch}
          />
        </Suspense>
      )}
    </section>
  );
}
