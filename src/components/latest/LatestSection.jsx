import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Dropdown from '../Dropdown';
import LatestVideoCard from './LatestVideoCard';
import '../../styles/latest/Latest.css';
import {
  formatViews,
  formatRelativeDate,
  formatFullDate,
} from '../../utils/latestFormatters';
import defaultChannelsData from '../../data/channels.json';
import {
  fetchLatestFromChannels,
  hasYoutubeApiKey,
  normalizeChannelList,
  parseChannelInput,
  TIMEFRAME_OPTIONS,
  SORT_OPTIONS,
} from '../../services/youtubeApi';

const CHANNELS_STORAGE_KEY = 'yt_tracked_channels_v1';
const API_CHANNELS_URL = 'http://localhost:3001/api/channels';
const PAGE_SIZE = 24;

// Seeded PRNG for stable shuffling across re-renders
function pseudoRandom(seed) {
  let value = seed;
  return function next() {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

function formatRelativeSync(timestamp) {
  if (!timestamp) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}

function getInitialChannels() {
  const bundled = normalizeChannelList(defaultChannelsData);
  try {
    const saved = localStorage.getItem(CHANNELS_STORAGE_KEY);
    if (saved) {
      const parsed = normalizeChannelList(JSON.parse(saved));
      if (parsed.length > 0) return parsed;
    }
  } catch {
    // Ignore storage errors
  }
  return bundled;
}

function saveLocalStorageChannels(list) {
  try {
    localStorage.setItem(CHANNELS_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage errors
  }
}

function GridIcon({ cols }) {
  if (cols === 2) {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <rect x="1" y="2" width="6" height="5" rx="1" />
        <rect x="9" y="2" width="6" height="5" rx="1" />
        <rect x="1" y="9" width="6" height="5" rx="1" />
        <rect x="9" y="9" width="6" height="5" rx="1" />
      </svg>
    );
  }
  if (cols === 3) {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
        <rect x="1" y="2" width="4" height="5" rx="1" />
        <rect x="6" y="2" width="4" height="5" rx="1" />
        <rect x="11" y="2" width="4" height="5" rx="1" />
        <rect x="1" y="9" width="4" height="5" rx="1" />
        <rect x="6" y="9" width="4" height="5" rx="1" />
        <rect x="11" y="9" width="4" height="5" rx="1" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <rect x="0.5" y="2" width="3" height="5" rx="0.7" />
      <rect x="4.5" y="2" width="3" height="5" rx="0.7" />
      <rect x="8.5" y="2" width="3" height="5" rx="0.7" />
      <rect x="12.5" y="2" width="3" height="5" rx="0.7" />
      <rect x="0.5" y="9" width="3" height="5" rx="0.7" />
      <rect x="4.5" y="9" width="3" height="5" rx="0.7" />
      <rect x="8.5" y="9" width="3" height="5" rx="0.7" />
      <rect x="12.5" y="9" width="3" height="5" rx="0.7" />
    </svg>
  );
}

export default function LatestSection({
  allVideos,
  allMovies,
  allSingers,
  isLocal = false,
  onVideoSelect,
  initialSearch = '',
}) {
  const [channels, setChannels] = useState(() => getInitialChannels());
  const [activeChannelId, setActiveChannelId] = useState('ALL');
  const [showChannelManager, setShowChannelManager] = useState(false);
  const [newChannelInput, setNewChannelInput] = useState('');
  const [channelInputError, setChannelInputError] = useState('');

  const [quality, setQuality] = useState('ALL');
  const [timeframe, setTimeframe] = useState('30d');
  const [sortBy, setSortBy] = useState('date');
  const [shuffleActive, setShuffleActive] = useState(false);
  const [shuffleSeed, setShuffleSeed] = useState(1);
  const [gridColumns, setGridColumns] = useState(3);
  const [filterText, setFilterText] = useState(initialSearch);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const [rawVideos, setRawVideos] = useState([]);
  const [resolvedChannels, setResolvedChannels] = useState([]);
  const [failedChannels, setFailedChannels] = useState([]);
  const [scannedCount, setScannedCount] = useState(0);
  const [oldestScannedDate, setOldestScannedDate] = useState('');
  const [fetchedAt, setFetchedAt] = useState(null);
  const [fromCache, setFromCache] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setFilterText(initialSearch);
  }, [initialSearch]);

  // Reset pagination when filters change so switching feels snappy
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [activeChannelId, quality, timeframe, sortBy, filterText, shuffleActive, shuffleSeed]);

  useEffect(() => {
    if (!isLocal) return;
    let cancelled = false;
    fetch(API_CHANNELS_URL)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !Array.isArray(data)) return;
        const normalized = normalizeChannelList(data);
        if (normalized.length > 0) {
          setChannels(normalized);
          saveLocalStorageChannels(normalized);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isLocal]);

  // All YouTube video IDs already in user's library
  const libraryIdSet = useMemo(() => {
    const ids = new Set();
    (allVideos || []).forEach((v) => {
      if (v?.youtubeLinkID) ids.add(v.youtubeLinkID);
    });
    (allMovies || []).forEach((movie) => {
      (movie?.videos || []).forEach((v) => {
        if (v?.youtubeLinkID) ids.add(v.youtubeLinkID);
      });
    });
    (allSingers || []).forEach((singer) => {
      (singer?.videos || []).forEach((v) => {
        if (v?.youtubeLinkID) ids.add(v.youtubeLinkID);
      });
      (singer?.liveVideos || []).forEach((v) => {
        if (v?.youtubeLinkID) ids.add(v.youtubeLinkID);
      });
    });
    return ids;
  }, [allVideos, allMovies, allSingers]);

  const loadVideos = useCallback(
    async (forceRefresh = false) => {
      if (!hasYoutubeApiKey()) {
        setError('Missing VITE_YOUTUBE_API_KEY in .env.local.');
        return;
      }

      if (channels.length === 0) {
        setRawVideos([]);
        setResolvedChannels([]);
        setFailedChannels([]);
        setScannedCount(0);
        setError('');
        return;
      }

      setLoading(true);
      setError('');

      try {
        const result = await fetchLatestFromChannels({
          channels,
          timeframe,
          forceRefresh,
        });
        setRawVideos(result.videos || []);
        setResolvedChannels(result.channels || []);
        setFailedChannels(result.failedChannels || []);
        setScannedCount(result.scannedCount || 0);
        setOldestScannedDate(result.oldestScannedDate || '');
        setFetchedAt(result.fetchedAt || Date.now());
        setFromCache(Boolean(result.fromCache));
      } catch (err) {
        setError(err?.message || 'Failed to load latest videos from tracked channels.');
      } finally {
        setLoading(false);
      }
    },
    [channels, timeframe],
  );

  useEffect(() => {
    loadVideos(false);
  }, [loadVideos]);

  const persistChannels = useCallback(
    (nextList, apiBody) => {
      setChannels(nextList);
      saveLocalStorageChannels(nextList);

      if (isLocal) {
        fetch(API_CHANNELS_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(apiBody),
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (Array.isArray(data)) {
              const normalized = normalizeChannelList(data);
              setChannels(normalized);
              saveLocalStorageChannels(normalized);
            }
          })
          .catch(() => {});
      }
    },
    [isLocal],
  );

  const handleAddChannel = (e) => {
    e.preventDefault();
    const parsed = parseChannelInput(newChannelInput);
    if (!parsed) {
      setChannelInputError('Enter a channel handle (e.g. adityamusic), URL, or UC... ID.');
      return;
    }

    const exists = channels.some((c) => {
      const existing = parseChannelInput(c);
      return existing && existing.key === parsed.key;
    });
    if (exists) {
      setChannelInputError('That channel is already in your list.');
      return;
    }

    const valueToStore = parsed.id ? parsed.id : parsed.raw;
    const nextList = [...channels, valueToStore];
    setChannelInputError('');
    setNewChannelInput('');
    persistChannels(nextList, { action: 'add', channel: valueToStore });
  };

  const handleRemoveChannel = (entry) => {
    const target = parseChannelInput(entry);
    const nextList = channels.filter((c) => {
      const p = parseChannelInput(c);
      return p && (!target || p.key !== target.key);
    });

    const removedMeta = resolvedChannels.find((ch) => ch.key === target?.key);
    if (removedMeta && activeChannelId === removedMeta.channelId) {
      setActiveChannelId('ALL');
    }

    persistChannels(nextList, { action: 'remove', channel: entry });
  };

  // Channel avatar lookup & key lookup
  const { avatarByChannelId, metaByKey } = useMemo(() => {
    const avatars = new Map();
    const byKey = new Map();
    resolvedChannels.forEach((ch) => {
      avatars.set(ch.channelId, ch.avatar);
      byKey.set(ch.key, ch);
    });
    return { avatarByChannelId: avatars, metaByKey: byKey };
  }, [resolvedChannels]);

  // Exclude anything already in library
  const { notInLibraryVideos, excludedCount, channelCounts } = useMemo(() => {
    const fresh = [];
    let excluded = 0;
    const chCounts = new Map();

    for (const v of rawVideos) {
      if (libraryIdSet.has(v.youtubeLinkID)) {
        excluded += 1;
        continue;
      }
      fresh.push(v);
      chCounts.set(v.channelId, (chCounts.get(v.channelId) || 0) + 1);
    }

    return {
      notInLibraryVideos: fresh,
      excludedCount: excluded,
      channelCounts: chCounts,
    };
  }, [rawVideos, libraryIdSet]);

  const channelFilteredVideos = useMemo(() => {
    if (activeChannelId === 'ALL') return notInLibraryVideos;
    return notInLibraryVideos.filter((v) => v.channelId === activeChannelId);
  }, [notInLibraryVideos, activeChannelId]);

  const { count8K, count4K } = useMemo(() => {
    let c8k = 0;
    let c4k = 0;
    for (const v of channelFilteredVideos) {
      if (v.resolution === '8K') c8k += 1;
      else if (v.resolution === '4K') c4k += 1;
    }
    return { count8K: c8k, count4K: c4k };
  }, [channelFilteredVideos]);

  const visibleVideos = useMemo(() => {
    let list = channelFilteredVideos;

    if (quality !== 'ALL') {
      list = list.filter((v) => v.resolution === quality);
    }

    const q = filterText.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (v) =>
          v.title.toLowerCase().includes(q) ||
          v.channelTitle.toLowerCase().includes(q),
      );
    }

    if (shuffleActive) {
      const rng = pseudoRandom(shuffleSeed);
      const shuffled = [...list];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      return shuffled;
    }

    const sorted = [...list];
    if (sortBy === 'viewCount') {
      sorted.sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0));
    } else if (sortBy === 'oldest') {
      sorted.sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));
    } else {
      sorted.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
    }
    return sorted;
  }, [channelFilteredVideos, quality, filterText, sortBy, shuffleActive, shuffleSeed]);

  const handleToggleShuffle = useCallback(() => {
    setShuffleActive((prev) => {
      if (!prev) {
        setShuffleSeed(Date.now());
      }
      return !prev;
    });
  }, []);

  const handleSortChange = useCallback((nextSort) => {
    setShuffleActive(false);
    setSortBy(nextSort);
  }, []);

  // Featured release for the spotlight hero (hidden while filtering by text)
  const featuredVideo = !filterText.trim() && visibleVideos.length > 0 ? visibleVideos[0] : null;
  const gridVideos = featuredVideo ? visibleVideos.slice(1) : visibleVideos;
  const displayedGridVideos = gridVideos.slice(0, visibleCount);
  const remainingCount = Math.max(0, gridVideos.length - displayedGridVideos.length);

  const handleVideoSelect = useCallback(
    (video) => {
      onVideoSelect(video, visibleVideos);
    },
    [onVideoSelect, visibleVideos],
  );

  const featuredAvatar = featuredVideo ? avatarByChannelId.get(featuredVideo.channelId) : '';
  const featuredIs8K = featuredVideo?.resolution === '8K';

  return (
    <section className="latest-page">
      {/* ── Cinematic Spotlight Hero ── */}
      {featuredVideo ? (
        <div className="latest-hero">
          <div className="latest-hero__backdrop-wrap" aria-hidden="true">
            <img
              src={featuredVideo.thumbnail}
              alt=""
              className="latest-hero__backdrop"
            />
            <div className="latest-hero__scrim" />
          </div>

          <div className="latest-hero__inner">
            <div className="latest-hero__content">
              <div className="latest-hero__eyebrow-row">
                <span className="latest-hero__eyebrow">
                  <span className="latest-hero__live-dot" />
                  {shuffleActive
                    ? 'SHUFFLED PICK'
                    : sortBy === 'viewCount'
                      ? 'TOP TRENDING'
                      : 'LATEST RELEASE'}
                </span>
                <span
                  className={`latest-hero__quality ${featuredIs8K ? 'latest-hero__quality--8k' : 'latest-hero__quality--4k'}`}
                >
                  {featuredVideo.resolution} {featuredIs8K ? 'ULTRA' : 'UHD'}
                </span>
                <span className="latest-hero__fresh-pill">Not in Library</span>
              </div>

              <h1 className="latest-hero__title">{featuredVideo.title}</h1>

              <div className="latest-hero__meta">
                <div className="latest-hero__channel">
                  {featuredAvatar ? (
                    <img src={featuredAvatar} alt="" className="latest-hero__avatar" />
                  ) : (
                    <span className="latest-hero__avatar-fallback">
                      {(featuredVideo.channelTitle || 'Y').charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span className="latest-hero__channel-name">{featuredVideo.channelTitle}</span>
                </div>
                {featuredVideo.date && (
                  <>
                    <span className="latest-hero__sep">•</span>
                    <span title={formatFullDate(featuredVideo.date)}>
                      {formatRelativeDate(featuredVideo.date)}
                    </span>
                  </>
                )}
                {featuredVideo.viewCount > 0 && (
                  <>
                    <span className="latest-hero__sep">•</span>
                    <span>{formatViews(featuredVideo.viewCount)}</span>
                  </>
                )}
                {featuredVideo.duration && (
                  <>
                    <span className="latest-hero__sep">•</span>
                    <span>{featuredVideo.duration}</span>
                  </>
                )}
              </div>

              <div className="latest-hero__cta">
                <button
                  type="button"
                  className="latest-hero__play-btn"
                  onClick={() => handleVideoSelect(featuredVideo)}
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                  <span>Play Now</span>
                </button>
                <a
                  href={`https://www.youtube.com/watch?v=${featuredVideo.youtubeLinkID}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="latest-hero__yt-btn"
                >
                  <span>Open on YouTube</span>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    <polyline points="15 3 21 3 21 9" />
                    <line x1="10" y1="14" x2="21" y2="3" />
                  </svg>
                </a>
              </div>
            </div>

            <button
              type="button"
              className="latest-hero__preview-card"
              onClick={() => handleVideoSelect(featuredVideo)}
              aria-label={`Play ${featuredVideo.title}`}
            >
              <img
                src={featuredVideo.thumbnail}
                alt={featuredVideo.title}
                className="latest-hero__preview-img"
              />
              <span className="latest-hero__preview-play">
                <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
              {featuredVideo.duration && (
                <span className="latest-hero__preview-dur">{featuredVideo.duration}</span>
              )}
            </button>
          </div>

          {/* Subtle bottom summary bar inside hero */}
          <div className="latest-hero__stats-bar">
            <div className="latest-hero__stats-left">
              <span className="latest-stat-chip">
                <strong>{channelFilteredVideos.length}</strong> new releases
              </span>
              <span className="latest-stat-chip latest-stat-chip--8k">
                <strong>{count8K}</strong> 8K
              </span>
              <span className="latest-stat-chip latest-stat-chip--4k">
                <strong>{count4K}</strong> 4K
              </span>
              {excludedCount > 0 && (
                <span
                  className="latest-stat-chip latest-stat-chip--hidden"
                  title="Already present in your library, movies, or singers"
                >
                  ✓ {excludedCount} in library hidden
                </span>
              )}
            </div>
            <div className="latest-hero__stats-right">
              {loading && <span className="latest-hero__syncing">Loading timeframe... · </span>}
              {scannedCount > 0 && (
                <span>
                  Scanned {scannedCount} uploads
                  {oldestScannedDate ? ` (back to ${formatFullDate(oldestScannedDate)})` : ''}
                </span>
              )}
              {fetchedAt && (
                <span>
                  {scannedCount > 0 ? ' · ' : ''}
                  {fromCache ? 'Cached' : 'Synced'} {formatRelativeSync(fetchedAt)}
                </span>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="latest-compact-head">
          <div className="latest-compact-head__title-wrap">
            <h1 className="latest-compact-head__title">Latest 8K &amp; 4K</h1>
            <span className="latest-compact-head__subtitle">
              Fresh uploads from your tracked channels · excluding library
            </span>
          </div>
          {excludedCount > 0 && (
            <span className="latest-stat-chip latest-stat-chip--hidden">
              ✓ {excludedCount} in library hidden
            </span>
          )}
        </div>
      )}

      {/* ── Streamlined Single Glass Toolbar ── */}
      <div className="latest-toolbar">
        <div className="latest-toolbar__row">
          {/* Segmented Quality Switch */}
          <div className="latest-seg" role="group" aria-label="Filter by quality">
            <button
              type="button"
              className={`latest-seg__btn ${quality === 'ALL' ? 'latest-seg__btn--active' : ''}`}
              onClick={() => setQuality('ALL')}
            >
              <span>All</span>
              <span className="latest-seg__count">{channelFilteredVideos.length}</span>
            </button>
            <button
              type="button"
              className={`latest-seg__btn latest-seg__btn--8k ${quality === '8K' ? 'latest-seg__btn--active' : ''}`}
              onClick={() => setQuality('8K')}
            >
              <span>8K</span>
              <span className="latest-seg__count">{count8K}</span>
            </button>
            <button
              type="button"
              className={`latest-seg__btn latest-seg__btn--4k ${quality === '4K' ? 'latest-seg__btn--active' : ''}`}
              onClick={() => setQuality('4K')}
            >
              <span>4K</span>
              <span className="latest-seg__count">{count4K}</span>
            </button>
          </div>

          {/* Right Action Cluster */}
          <div className="latest-toolbar__controls">
            <div className="latest-toolbar__search">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <input
                type="text"
                className="latest-toolbar__search-input"
                placeholder="Filter titles..."
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                aria-label="Filter loaded videos"
              />
              {filterText && (
                <button
                  type="button"
                  className="latest-toolbar__search-clear"
                  onClick={() => setFilterText('')}
                  aria-label="Clear filter"
                >
                  ✕
                </button>
              )}
            </div>

            <Dropdown
              id="latest-timeframe-select"
              value={timeframe}
              options={TIMEFRAME_OPTIONS}
              onChange={setTimeframe}
              placeholder="Last 30 days"
            />

            <Dropdown
              id="latest-sort-select"
              value={sortBy}
              options={SORT_OPTIONS}
              onChange={handleSortChange}
              placeholder="Newest First"
            />

            <button
              type="button"
              className={`latest-icon-btn latest-icon-btn--labeled ${shuffleActive ? 'latest-icon-btn--active' : ''}`}
              onClick={handleToggleShuffle}
              title={shuffleActive ? 'Turn off shuffle' : 'Shuffle videos'}
              aria-label={shuffleActive ? 'Turn off shuffle' : 'Shuffle videos'}
              aria-pressed={shuffleActive}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <polyline points="16 3 21 3 21 8" />
                <line x1="4" y1="20" x2="21" y2="3" />
                <polyline points="21 16 21 21 16 21" />
                <line x1="15" y1="15" x2="21" y2="21" />
                <line x1="4" y1="4" x2="9" y2="9" />
              </svg>
              <span>Shuffle</span>
            </button>

            <div className="latest-grid-switch" role="group" aria-label="Grid columns">
              {[2, 3, 4].map((cols) => (
                <button
                  key={cols}
                  type="button"
                  className={`latest-grid-switch__btn ${gridColumns === cols ? 'latest-grid-switch__btn--active' : ''}`}
                  onClick={() => setGridColumns(cols)}
                  title={`${cols} columns`}
                  aria-label={`${cols} columns`}
                >
                  <GridIcon cols={cols} />
                </button>
              ))}
            </div>

            <button
              type="button"
              className={`latest-icon-btn latest-icon-btn--labeled ${showChannelManager ? 'latest-icon-btn--active' : ''}`}
              onClick={() => setShowChannelManager((prev) => !prev)}
              title="Manage tracked YouTube channels"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                <circle cx="8.5" cy="7" r="4" />
                <line x1="20" y1="8" x2="20" y2="14" />
                <line x1="23" y1="11" x2="17" y2="11" />
              </svg>
              <span>Channels</span>
              <span className="latest-icon-btn__badge">{channels.length}</span>
            </button>

            <button
              type="button"
              className="latest-icon-btn"
              onClick={() => loadVideos(true)}
              disabled={loading}
              title="Refresh uploads from YouTube"
              aria-label="Refresh uploads"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
                className={loading ? 'latest-spin' : ''}
              >
                <polyline points="23 4 23 10 17 10" />
                <polyline points="1 20 1 14 7 14" />
                <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
              </svg>
            </button>
          </div>
        </div>

        {/* Channel Filter Rail */}
        {resolvedChannels.length > 0 && (
          <div className="latest-channels-rail">
            <button
              type="button"
              className={`latest-cpill ${activeChannelId === 'ALL' ? 'latest-cpill--active' : ''}`}
              onClick={() => setActiveChannelId('ALL')}
            >
              <span>All Channels</span>
              <span className="latest-cpill__count">{notInLibraryVideos.length}</span>
            </button>
            {resolvedChannels.map((ch) => (
              <button
                key={ch.channelId}
                type="button"
                className={`latest-cpill ${activeChannelId === ch.channelId ? 'latest-cpill--active' : ''}`}
                onClick={() => setActiveChannelId(ch.channelId)}
              >
                {ch.avatar ? (
                  <img src={ch.avatar} alt="" className="latest-cpill__avatar" loading="lazy" />
                ) : (
                  <span className="latest-cpill__avatar-fallback">
                    {(ch.title || 'C').charAt(0).toUpperCase()}
                  </span>
                )}
                <span>{ch.title}</span>
                <span className="latest-cpill__count">
                  {channelCounts.get(ch.channelId) || 0}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* ── Collapsible Tracked Channels Drawer ── */}
      {showChannelManager && (
        <div className="latest-drawer">
          <div className="latest-drawer__head">
            <div>
              <h3 className="latest-drawer__title">Tracked Channels</h3>
              <p className="latest-drawer__hint">
                {isLocal
                  ? 'Synced with src/data/channels.json when local API server is running.'
                  : 'Saved locally in this browser.'}
              </p>
            </div>
            <button
              type="button"
              className="latest-drawer__close"
              onClick={() => setShowChannelManager(false)}
              aria-label="Close channel manager"
            >
              ✕
            </button>
          </div>

          <form className="latest-drawer__form" onSubmit={handleAddChannel}>
            <input
              type="text"
              className="latest-drawer__input"
              placeholder="Paste handle (@laharimusic), YouTube URL, or channel ID (UC...)"
              value={newChannelInput}
              onChange={(e) => {
                setNewChannelInput(e.target.value);
                if (channelInputError) setChannelInputError('');
              }}
              aria-label="Add YouTube channel"
            />
            <button type="submit" className="latest-drawer__add-btn">
              + Add Channel
            </button>
          </form>

          {channelInputError && <p className="latest-drawer__error">{channelInputError}</p>}

          <div className="latest-drawer__grid">
            {channels.length === 0 ? (
              <div className="latest-drawer__empty">
                No channels tracked yet. Add <strong>adityamusic</strong> or another channel above.
              </div>
            ) : (
              channels.map((entry) => {
                const parsed = parseChannelInput(entry);
                const meta = parsed ? metaByKey.get(parsed.key) : null;
                const count = meta ? channelCounts.get(meta.channelId) || 0 : null;
                const ytUrl = meta
                  ? `https://www.youtube.com/channel/${meta.channelId}`
                  : null;

                return (
                  <div key={parsed?.key || entry} className="latest-chcard">
                    <div className="latest-chcard__avatar-wrap">
                      {meta?.avatar ? (
                        <img src={meta.avatar} alt="" className="latest-chcard__avatar" loading="lazy" />
                      ) : (
                        <span className="latest-chcard__avatar-fallback">
                          {(meta?.title || entry).replace(/^@/, '').charAt(0).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="latest-chcard__info">
                      <span className="latest-chcard__name">{meta?.title || entry}</span>
                      <span className="latest-chcard__sub">
                        {meta?.customUrl || (parsed?.id ? 'Channel ID' : `@${parsed?.handle || entry}`)}
                        {count !== null && ` · ${count} new`}
                      </span>
                    </div>
                    <div className="latest-chcard__actions">
                      {ytUrl && (
                        <a
                          href={ytUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="latest-chcard__ext"
                          title="Open channel on YouTube"
                          aria-label={`Open ${meta?.title || entry} on YouTube`}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                            <polyline points="15 3 21 3 21 9" />
                            <line x1="10" y1="14" x2="21" y2="3" />
                          </svg>
                        </a>
                      )}
                      <button
                        type="button"
                        className="latest-chcard__remove"
                        onClick={() => handleRemoveChannel(entry)}
                        title={`Remove ${meta?.title || entry}`}
                        aria-label={`Remove ${meta?.title || entry}`}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Partial Channel Warnings */}
      {failedChannels.length > 0 && (
        <div className="latest-warning">
          Could not resolve:{' '}
          {failedChannels.map((f) => `${f.entry} (${f.reason})`).join(', ')}
        </div>
      )}

      {/* ── Content Area ── */}
      {channels.length === 0 ? (
        <div className="latest-state">
          <div className="latest-state__icon">📺</div>
          <h2 className="latest-state__title">No channels tracked yet</h2>
          <p className="latest-state__subtitle">
            Add channels like <strong>adityamusic</strong> to start tracking their newest 8K &amp; 4K releases.
          </p>
          <button
            type="button"
            className="latest-state__btn"
            onClick={() => setShowChannelManager(true)}
          >
            + Add Channel
          </button>
        </div>
      ) : loading && rawVideos.length === 0 ? (
        <>
          <div className="latest-hero-skeleton" />
          <div
            className="latest-skeleton-grid"
            style={{ gridTemplateColumns: `repeat(${gridColumns}, 1fr)` }}
          >
            {Array.from({ length: gridColumns * 2 }).map((_, idx) => (
              <div key={idx} className="latest-skeleton-card">
                <div className="latest-skeleton-thumb" />
                <div className="latest-skeleton-meta">
                  <div className="latest-skeleton-avatar" />
                  <div className="latest-skeleton-lines">
                    <div className="latest-skeleton-line" />
                    <div className="latest-skeleton-line latest-skeleton-line--short" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      ) : error ? (
        <div className="latest-state latest-state--error">
          <div className="latest-state__icon">⚠️</div>
          <h2 className="latest-state__title">Could not load releases</h2>
          <p className="latest-state__subtitle">{error}</p>
          <button
            type="button"
            className="latest-state__btn"
            onClick={() => loadVideos(true)}
          >
            Try Again
          </button>
        </div>
      ) : visibleVideos.length === 0 ? (
        <div className="latest-state">
          <div className="latest-state__icon">🎬</div>
          <h2 className="latest-state__title">No new 8K or 4K releases</h2>
          <p className="latest-state__subtitle">
            {timeframe !== '360d'
              ? 'Try widening the timeframe (e.g. Last 6 months or 360 days) or switching quality.'
              : 'All 8K/4K uploads from the last 360 days are already in your library.'}
          </p>
          {timeframe !== '360d' && (
            <button
              type="button"
              className="latest-state__btn"
              onClick={() => setTimeframe('360d')}
            >
              Show Last 360 Days
            </button>
          )}
        </div>
      ) : (
        <>
          {featuredVideo && gridVideos.length > 0 && (
            <div className="latest-grid-head">
              <h2 className="latest-grid-head__title">More Releases</h2>
              <span className="latest-grid-head__count">{gridVideos.length} videos</span>
              <div className="latest-grid-head__line" />
            </div>
          )}

          {displayedGridVideos.length > 0 && (
            <div
              className={`latest-grid ${loading ? 'latest-grid--loading' : ''}`}
              style={{ gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))` }}
            >
              {displayedGridVideos.map((video, idx) => (
                <LatestVideoCard
                  key={video.youtubeLinkID}
                  video={video}
                  channelAvatar={avatarByChannelId.get(video.channelId)}
                  index={idx}
                  onPlay={handleVideoSelect}
                />
              ))}
            </div>
          )}

          {remainingCount > 0 && (
            <div className="latest-load-more">
              <button
                type="button"
                className="latest-load-more__btn"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
              >
                Show {Math.min(remainingCount, PAGE_SIZE)} more ({remainingCount} left)
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
