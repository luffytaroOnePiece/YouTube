import React, { useState, useMemo, useCallback, useRef } from 'react';
import Dropdown from '../Dropdown';
import MovieAlbumBuilder from './MovieAlbumBuilder';
import { INDIAN_LANGUAGE_OPTIONS } from '../../services/tmdbApi';
import { useMovieSuggestions } from '../../hooks/useMovieSuggestions';
import { useMovieAlbumBuilder } from '../../hooks/useMovieAlbumBuilder';
import { buildMovieConfigSnippet } from '../../utils/movieSuggestions';
import { formatViews, formatRelativeDate, formatFullDate } from '../../utils/latestFormatters';
import '../../styles/suggestions/Suggestions.css';

const FALLBACK_POSTER =
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450" viewBox="0 0 300 450">
      <rect width="300" height="450" fill="#18181b"/>
      <text x="150" y="220" text-anchor="middle" fill="#52525b" font-family="sans-serif" font-size="44">🎬</text>
      <text x="150" y="262" text-anchor="middle" fill="#52525b" font-family="sans-serif" font-size="13">No Poster</text>
    </svg>`,
  );

const TIMEFRAME_SELECT_OPTIONS = [
  { value: '90d', label: 'Last 90 days' },
  { value: '180d', label: 'Last 180 days' },
  { value: '360d', label: 'Last 360 days' },
];

const MODE_OPTIONS = [
  { value: 'with-songs', label: 'With 8K / 4K' },
  { value: 'high', label: 'High Match' },
  { value: '8k-only', label: '8K Only' },
  { value: 'remasters', label: 'Remasters' },
  { value: 'all', label: 'All TMDB' },
];

const SORT_OPTIONS = [
  { value: 'score', label: 'Best Match' },
  { value: 'songs', label: 'Most 8K / 4K' },
  { value: 'newest', label: 'Newest Release' },
  { value: 'rating', label: 'Highest Rated' },
  { value: 'popularity', label: 'Most Popular' },
];

function formatCheckedAgo(ts) {
  if (!ts) return '';
  const mins = Math.floor((Date.now() - ts) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function SmartMoviesSection({
  allVideos,
  allMovies,
  allSingers,
  isLocal = false,
  onVideoSelect,
  searchQuery = '',
}) {
  const {
    suggestions,
    stats,
    timeframe,
    setTimeframe,
    deepMode,
    setDeepMode,
    tmdbLoading,
    tmdbError,
    ytLoading,
    ytError,
    enriching,
    scanMeta,
    hasApiKey,
    hasTmdb,
    channelVideos,
    scanChannels,
    dismissMovie,
    resetDismissed,
    dismissedCount,
  } = useMovieSuggestions({ allVideos, allMovies, allSingers, isLocal });

  const albumBuilderRef = useRef(null);
  const albumBuilder = useMovieAlbumBuilder({
    allVideos,
    allMovies,
    allSingers,
    channelVideos,
    isLocal,
  });

  const handleBuildFromCard = useCallback(
    (movie) => {
      albumBuilder.loadFromSuggestion(movie);
      albumBuilderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    [albumBuilder],
  );

  const [languageFilter, setLanguageFilter] = useState('all');
  const [viewFilter, setViewFilter] = useState('with-songs');
  const [sortBy, setSortBy] = useState('score');
  const [expandedIds, setExpandedIds] = useState(() => new Set());
  const [copiedKey, setCopiedKey] = useState('');

  // Auto-fall back to showing all TMDB if user hasn't scanned YouTube yet
  const effectiveViewFilter =
    !scanMeta && viewFilter !== 'all' && stats.moviesWithSongs === 0 ? 'all' : viewFilter;

  const languageCounts = useMemo(() => {
    const base =
      effectiveViewFilter === 'with-songs'
        ? suggestions.filter((m) => m.hasCollection)
        : effectiveViewFilter === 'high'
          ? suggestions.filter((m) => m.confidence === 'high')
          : effectiveViewFilter === '8k-only'
            ? suggestions.filter((m) => m.count8k > 0)
            : effectiveViewFilter === 'remasters'
              ? suggestions.filter((m) => m.isRemaster)
              : suggestions;
    const map = { all: base.length };
    for (const m of base) {
      map[m.languageCode] = (map[m.languageCode] || 0) + 1;
    }
    return map;
  }, [suggestions, effectiveViewFilter]);

  const filteredMovies = useMemo(() => {
    let list = suggestions;

    if (effectiveViewFilter === 'with-songs') {
      list = list.filter((m) => m.hasCollection);
    } else if (effectiveViewFilter === 'high') {
      list = list.filter((m) => m.confidence === 'high');
    } else if (effectiveViewFilter === '8k-only') {
      list = list.filter((m) => m.count8k > 0);
    } else if (effectiveViewFilter === 'remasters') {
      list = list.filter((m) => m.isRemaster);
    }

    if (languageFilter !== 'all') {
      list = list.filter((m) => m.languageCode === languageFilter);
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (m) =>
          (m.title || '').toLowerCase().includes(q) ||
          (m.originalTitle || '').toLowerCase().includes(q) ||
          (m.language || '').toLowerCase().includes(q) ||
          m.matchedVideos.some((v) => (v.title || '').toLowerCase().includes(q)),
      );
    }

    const sorted = [...list];
    if (sortBy === 'songs') {
      sorted.sort((a, b) => b.count8k - a.count8k || b.totalMatched - a.totalMatched || b.popularity - a.popularity);
    } else if (sortBy === 'newest') {
      sorted.sort((a, b) => (Date.parse(b.releaseDate || '') || 0) - (Date.parse(a.releaseDate || '') || 0));
    } else if (sortBy === 'rating') {
      sorted.sort((a, b) => b.voteAverage - a.voteAverage || b.voteCount - a.voteCount);
    } else if (sortBy === 'popularity') {
      sorted.sort((a, b) => b.popularity - a.popularity);
    }
    return sorted;
  }, [suggestions, effectiveViewFilter, languageFilter, searchQuery, sortBy]);

  const toggleExpanded = useCallback((tmdbId) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(tmdbId)) next.delete(tmdbId);
      else next.add(tmdbId);
      return next;
    });
  }, []);

  const handlePlayMovieSong = useCallback(
    (movie, song) => {
      const enrich = (v) => ({
        ...v,
        group: 'Movies',
        category: movie.language || '',
        type: movie.title || '',
      });
      const pool = movie.matchedVideos.map(enrich);
      onVideoSelect(enrich(song), pool);
    },
    [onVideoSelect],
  );

  const handlePlayAll = useCallback(
    (movie) => {
      if (!movie.matchedVideos?.length) return;
      handlePlayMovieSong(movie, movie.matchedVideos[0]);
    },
    [handlePlayMovieSong],
  );

  const handleCopySnippet = useCallback((movie) => {
    const snippet = buildMovieConfigSnippet(movie);
    navigator.clipboard?.writeText(snippet).catch(() => {});
    const key = `cfg:${movie.tmdbId}`;
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1800);
  }, []);

  const handleCopyLink = useCallback((videoId) => {
    const url = `https://www.youtube.com/watch?v=${videoId}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    const key = `vid:${videoId}`;
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1800);
  }, []);

  const handleScan = useCallback(() => {
    scanChannels({
      forceRefresh: Boolean(scanMeta && scanMeta.timeframe === timeframe),
      targetTimeframe: timeframe,
    });
  }, [scanChannels, scanMeta, timeframe]);

  const handleTimeframeChange = useCallback(
    (nextTf) => {
      setTimeframe(nextTf);
    },
    [setTimeframe],
  );

  return (
    <section className="suggest-section">
      {/* Header */}
      <div className="suggest-hero">
        <div className="suggest-hero__left">
          <div className="suggest-hero__eyebrow">TMDB × Saved Channels</div>
          <h2 className="suggest-hero__title">Smart Movie Suggestions</h2>
          <p className="suggest-hero__subtitle">
            Indian releases from the last {timeframe.replace('d', ' days')} not yet in your gallery,
            matched with 8K &amp; 4K songs from your saved YouTube channels.
          </p>
        </div>

        <div className="suggest-hero__actions">
          <button
            type="button"
            className={`suggest-depth-btn ${deepMode ? 'suggest-depth-btn--active' : ''}`}
            onClick={() => setDeepMode((prev) => !prev)}
            title="Deep mode pulls more TMDB pages + vote-sorted releases + extra reverse-discovered movies"
          >
            {deepMode ? 'Deep Discovery: ON' : 'Deep Discovery'}
          </button>
          <Dropdown
            id="suggest-timeframe"
            value={timeframe}
            options={TIMEFRAME_SELECT_OPTIONS}
            onChange={handleTimeframeChange}
            placeholder="Timeframe"
          />
          <button
            type="button"
            className="suggest-scan-btn"
            onClick={handleScan}
            disabled={ytLoading || !hasApiKey}
            title={
              hasApiKey
                ? 'Scan saved channels for 8K & 4K songs (reuses cached scans when available)'
                : 'Add VITE_YOUTUBE_API_KEY in .env.local'
            }
          >
            {ytLoading ? 'Scanning Channels…' : scanMeta ? 'Rescan 8K / 4K' : 'Scan 8K / 4K Channels'}
          </button>
        </div>
      </div>

      {/* Search Movie & Build 4K / 8K Album */}
      <MovieAlbumBuilder
        builder={albumBuilder}
        isLocal={isLocal}
        onVideoSelect={onVideoSelect}
        sectionRef={albumBuilderRef}
      />

      {/* Scan meta / warnings */}
      {(!hasTmdb || tmdbError) && (
        <div className="suggest-banner suggest-banner--error">
          {tmdbError || 'Missing VITE_TMDB_READ_ACCESS_TOKEN in .env.local.'}
        </div>
      )}
      {ytError && (
        <div className="suggest-banner suggest-banner--error">{ytError}</div>
      )}
      {!scanMeta && !ytLoading && hasApiKey && (
        <div className="suggest-banner suggest-banner--info">
          <span>
            Showing TMDB Indian releases not in your gallery. Click{' '}
            <strong>Scan 8K / 4K Channels</strong> to match available 8K/4K song collections
            (or visit the Latest tab first to reuse its cache for 0 quota).
          </span>
        </div>
      )}

      {/* KPI strip */}
      <div className="suggest-stats">
        <div className="suggest-stat">
          <span className="suggest-stat__value suggest-stat__value--accent">
            {stats.moviesWithSongs}
          </span>
          <span className="suggest-stat__label">Potential Collections</span>
        </div>
        <div className="suggest-stat">
          <span className="suggest-stat__value suggest-stat__value--8k">{stats.total8kSongs}</span>
          <span className="suggest-stat__label">8K Songs Matched</span>
        </div>
        <div className="suggest-stat">
          <span className="suggest-stat__value suggest-stat__value--4k">{stats.total4kSongs}</span>
          <span className="suggest-stat__label">4K Songs Matched</span>
        </div>
        <div className="suggest-stat">
          <span className="suggest-stat__value">{stats.totalMovies}</span>
          <span className="suggest-stat__label">New TMDB Movies</span>
        </div>
      </div>

      {scanMeta && (
        <div className="suggest-scan-meta">
          <span>
            Last channel scan: <strong>{formatCheckedAgo(scanMeta.fetchedAt)}</strong> ·{' '}
            {scanMeta.channelCount} saved channels · {scanMeta.scannedCount} uploads scanned ·{' '}
            {scanMeta.videoCount} 8K/4K candidates ({scanMeta.timeframe})
            {stats.highConfidenceCount > 0 ? ` · ${stats.highConfidenceCount} high match` : ''}
            {stats.remasterCount > 0 ? ` · ${stats.remasterCount} remasters` : ''}
            {scanMeta.fromCache ? ' · cached' : ''}
            {enriching ? ' · Verifying channel hits on TMDB…' : ''}
          </span>
          {dismissedCount > 0 && (
            <button type="button" className="suggest-link-btn" onClick={resetDismissed}>
              Restore {dismissedCount} dismissed
            </button>
          )}
        </div>
      )}

      {/* Filters */}
      <div className="suggest-controls">
        <div className="suggest-pills" role="tablist" aria-label="Filter by language">
          {INDIAN_LANGUAGE_OPTIONS.map((lang) => {
            const count = languageCounts[lang.code] || 0;
            return (
              <button
                key={lang.code}
                type="button"
                className={`suggest-pill ${languageFilter === lang.code ? 'suggest-pill--active' : ''}`}
                onClick={() => setLanguageFilter(lang.code)}
              >
                {lang.label}
                <span className="suggest-pill__count">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="suggest-controls__right">
          <div className="suggest-segment">
            {MODE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`suggest-segment__btn ${effectiveViewFilter === opt.value ? 'suggest-segment__btn--active' : ''}`}
                onClick={() => setViewFilter(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <Dropdown
            id="suggest-sort"
            value={sortBy}
            options={SORT_OPTIONS}
            onChange={setSortBy}
            placeholder="Sort"
          />
        </div>
      </div>

      {/* Results */}
      {tmdbLoading && suggestions.length === 0 ? (
        <div className="suggest-state">
          <div className="suggest-state__icon">⏳</div>
          <h3 className="suggest-state__title">Discovering Indian movies from TMDB…</h3>
          <p className="suggest-state__subtitle">
            Checking Telugu, Hindi, Tamil, Malayalam, and Kannada releases.
          </p>
        </div>
      ) : filteredMovies.length === 0 ? (
        <div className="suggest-state">
          <div className="suggest-state__icon">🎬</div>
          <h3 className="suggest-state__title">No matching movie suggestions</h3>
          <p className="suggest-state__subtitle">
            {effectiveViewFilter !== 'all'
              ? 'Try switching to "All TMDB", widening the timeframe, or clicking Scan 8K / 4K Channels.'
              : 'Try clearing filters or selecting a wider timeframe.'}
          </p>
          {effectiveViewFilter !== 'all' && (
            <button
              type="button"
              className="suggest-scan-btn"
              onClick={() => setViewFilter('all')}
            >
              Show All TMDB ({stats.totalMovies})
            </button>
          )}
        </div>
      ) : (
        <div className="suggest-grid">
          {filteredMovies.map((movie) => {
            const isExpanded = expandedIds.has(movie.tmdbId);
            const songsToShow = isExpanded
              ? movie.matchedVideos
              : movie.matchedVideos.slice(0, 3);
            const hiddenCount = movie.matchedVideos.length - songsToShow.length;
            const tmdbUrl = `https://www.themoviedb.org/movie/${movie.tmdbId}`;
            const cfgCopied = copiedKey === `cfg:${movie.tmdbId}`;

            return (
              <article
                key={movie.tmdbId}
                className={`suggest-card ${movie.count8k > 0 ? 'suggest-card--8k' : movie.count4k > 0 ? 'suggest-card--4k' : ''}`}
              >
                <div className="suggest-card__main">
                  <div className="suggest-card__poster-wrap">
                    <img
                      src={movie.posterUrl || FALLBACK_POSTER}
                      alt={movie.title}
                      className="suggest-card__poster"
                      loading="lazy"
                      decoding="async"
                    />
                    <span className="suggest-card__lang">{movie.language}</span>
                    {movie.voteAverage > 0 && (
                      <span className="suggest-card__rating">
                        ★ {movie.voteAverage.toFixed(1)}
                      </span>
                    )}
                  </div>

                  <div className="suggest-card__info">
                    <div className="suggest-card__badges">
                      {movie.count8k > 0 && (
                        <span className="suggest-badge suggest-badge--8k">
                          8K × {movie.count8k}
                        </span>
                      )}
                      {movie.count4k > 0 && (
                        <span className="suggest-badge suggest-badge--4k">
                          4K × {movie.count4k}
                        </span>
                      )}
                      {movie.confidence === 'high' && (
                        <span className="suggest-badge suggest-badge--high">
                          High match
                        </span>
                      )}
                      {movie.confidence === 'medium' && (
                        <span className="suggest-badge suggest-badge--medium">
                          Check match
                        </span>
                      )}
                      {movie.isRemaster && (
                        <span className="suggest-badge suggest-badge--remaster">
                          Remaster
                        </span>
                      )}
                      {movie.totalMatched === 0 && (
                        <span className="suggest-badge suggest-badge--neutral">
                          No matched uploads yet
                        </span>
                      )}
                    </div>

                    {movie.matchReasons?.length > 0 && (
                      <div className="suggest-card__reasons">
                        {movie.matchReasons.slice(0, 4).map((reason) => (
                          <span key={reason} className="suggest-reason-chip">{reason}</span>
                        ))}
                      </div>
                    )}

                    <h3 className="suggest-card__title" title={movie.title}>
                      {movie.title}
                    </h3>
                    {movie.originalTitle &&
                      movie.originalTitle.toLowerCase() !== movie.title.toLowerCase() && (
                        <div className="suggest-card__orig">{movie.originalTitle}</div>
                      )}

                    <div className="suggest-card__meta">
                      {movie.releaseDate && <span>{formatFullDate(movie.releaseDate)}</span>}
                      <span>TMDB #{movie.tmdbId}</span>
                    </div>

                    {movie.overview && (
                      <p className="suggest-card__overview">{movie.overview}</p>
                    )}

                    <div className="suggest-card__actions">
                      {movie.matchedVideos.length > 0 && (
                        <button
                          type="button"
                          className="suggest-btn suggest-btn--primary"
                          onClick={() => handlePlayAll(movie)}
                        >
                          ▶ Play All ({movie.matchedVideos.length})
                        </button>
                      )}
                      <button
                        type="button"
                        className="suggest-btn album-btn--save-lib"
                        onClick={() => handleBuildFromCard(movie)}
                        title="Open in Album Builder to search YouTube for more 8K & 4K songs and save"
                      >
                        + Build Album
                      </button>
                      <button
                        type="button"
                        className="suggest-btn"
                        onClick={() => handleCopySnippet(movie)}
                        title="Copy movies.json entry snippet"
                      >
                        {cfgCopied ? '✓ Copied JSON' : 'Copy JSON'}
                      </button>
                      <a
                        href={tmdbUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="suggest-btn"
                        title="Open on TMDB"
                      >
                        TMDB ↗
                      </a>
                      <button
                        type="button"
                        className="suggest-btn suggest-btn--ghost"
                        onClick={() => dismissMovie(movie.tmdbId)}
                        title="Dismiss suggestion"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                </div>

                {movie.matchedVideos.length > 0 && (
                  <div className="suggest-songs">
                    {songsToShow.map((song) => {
                      const ytUrl = `https://www.youtube.com/watch?v=${song.youtubeLinkID}`;
                      const vidCopied = copiedKey === `vid:${song.youtubeLinkID}`;
                      return (
                        <div key={song.youtubeLinkID} className="suggest-song">
                          <img
                            src={
                              song.thumbnail ||
                              `https://img.youtube.com/vi/${song.youtubeLinkID}/mqdefault.jpg`
                            }
                            alt=""
                            className="suggest-song__thumb"
                            loading="lazy"
                          />
                          <div className="suggest-song__info">
                            <div className="suggest-song__title" title={song.title}>
                              {song.title}
                            </div>
                            <div className="suggest-song__meta">
                              <span
                                className={`suggest-song__res suggest-song__res--${song.resolution.toLowerCase()}`}
                              >
                                {song.resolution}
                              </span>
                              {song.duration && <span>{song.duration}</span>}
                              {song.channelTitle && <span>{song.channelTitle}</span>}
                              {song.viewCount > 0 && <span>{formatViews(song.viewCount)}</span>}
                              {song.date && <span>{formatRelativeDate(song.date)}</span>}
                              {song.inLibrary && (
                                <span className="suggest-song__in-lib">In library</span>
                              )}
                            </div>
                          </div>
                          <div className="suggest-song__btns">
                            <button
                              type="button"
                              className="suggest-song__btn suggest-song__btn--play"
                              onClick={() => handlePlayMovieSong(movie, song)}
                              title="Play"
                            >
                              ▶
                            </button>
                            <button
                              type="button"
                              className="suggest-song__btn"
                              onClick={() => handleCopyLink(song.youtubeLinkID)}
                              title="Copy YouTube URL"
                            >
                              {vidCopied ? '✓' : '⎘'}
                            </button>
                            <a
                              href={ytUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="suggest-song__btn"
                              title="Open on YouTube"
                            >
                              ↗
                            </a>
                          </div>
                        </div>
                      );
                    })}

                    {(hiddenCount > 0 || isExpanded) && movie.matchedVideos.length > 3 && (
                      <button
                        type="button"
                        className="suggest-songs__toggle"
                        onClick={() => toggleExpanded(movie.tmdbId)}
                      >
                        {isExpanded
                          ? 'Show fewer songs'
                          : `Show ${hiddenCount} more song${hiddenCount === 1 ? '' : 's'}`}
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
