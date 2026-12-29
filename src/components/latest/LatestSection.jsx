import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Dropdown from '../Dropdown';
import VideoGrid from '../VideoGrid';
import defaultChannelsData from '../../data/channels.json';
import {
  fetchLatestFromChannels,
  hasYoutubeApiKey,
  normalizeChannelList,
  parseChannelInput,
  TIMEFRAME_OPTIONS,
  QUALITY_OPTIONS,
  SORT_OPTIONS,
} from '../../services/youtubeApi';

const CHANNELS_STORAGE_KEY = 'yt_tracked_channels_v1';
const API_CHANNELS_URL = 'http://localhost:3001/api/channels';

function formatRelativeTime(timestamp) {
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
  const [gridColumns, setGridColumns] = useState(3);
  const [filterText, setFilterText] = useState(initialSearch);

  const [rawVideos, setRawVideos] = useState([]);
  const [resolvedChannels, setResolvedChannels] = useState([]);
  const [failedChannels, setFailedChannels] = useState([]);
  const [scannedCount, setScannedCount] = useState(0);
  const [fetchedAt, setFetchedAt] = useState(null);
  const [fromCache, setFromCache] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Keep filter input in sync with header search bar on /latest
  useEffect(() => {
    setFilterText(initialSearch);
  }, [initialSearch]);

  // When running locally, pull latest list from src/data/channels.json via API server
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
      .catch(() => {
        // Local API server not running — keep bundled/localStorage channels
      });
    return () => {
      cancelled = true;
    };
  }, [isLocal]);

  // Build comprehensive Set of all YouTube video IDs already in user's library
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
          .catch(() => {
            // API server offline — localStorage already updated
          });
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

  // Exclude anything already in library (videos, movies, singers)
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

  // Filter by selected channel to compute accurate 8K/4K pill counts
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

  // Apply quality pill, live text filter, and sort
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

    const sorted = [...list];
    if (sortBy === 'viewCount') {
      sorted.sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0));
    } else if (sortBy === 'oldest') {
      sorted.sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));
    } else {
      sorted.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));
    }
    return sorted;
  }, [channelFilteredVideos, quality, filterText, sortBy]);

  const handleVideoSelect = useCallback(
    (video) => {
      onVideoSelect(video, visibleVideos);
    },
    [onVideoSelect, visibleVideos],
  );

  // Build display metadata map for tracked channel manager chips
  const metaByKey = useMemo(() => {
    const map = new Map();
    resolvedChannels.forEach((ch) => {
      map.set(ch.key, ch);
    });
    return map;
  }, [resolvedChannels]);

  return (
    <section className="latest-section">
      {/* Header */}
      <div className="latest-section__header">
        <span className="latest-section__icon" aria-hidden="true">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
          </svg>
        </span>
        <div className="latest-section__title-group">
          <h2 className="latest-section__title">Latest 8K &amp; 4K</h2>
          <span className="latest-section__subtitle">
            Only from your tracked channels · not in library
          </span>
        </div>
        <div className="latest-section__line" />
        <div className="latest-section__header-actions">
          <button
            type="button"
            className={`latest-section__manage-btn ${showChannelManager ? 'latest-section__manage-btn--active' : ''}`}
            onClick={() => setShowChannelManager((prev) => !prev)}
            title="Add or remove tracked YouTube channels"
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
              <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="8.5" cy="7" r="4" />
              <line x1="20" y1="8" x2="20" y2="14" />
              <line x1="23" y1="11" x2="17" y2="11" />
            </svg>
            <span>Channels ({channels.length})</span>
          </button>

          <button
            type="button"
            className="latest-section__refresh-btn"
            onClick={() => loadVideos(true)}
            disabled={loading}
            title="Fetch fresh uploads from tracked channels"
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
              className={loading ? 'latest-section__refresh-icon--spin' : ''}
            >
              <polyline points="23 4 23 10 17 10" />
              <polyline points="1 20 1 14 7 14" />
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
            </svg>
            <span>{loading ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {/* Collapsible Channel Manager */}
      {showChannelManager && (
        <div className="latest-channels-panel">
          <div className="latest-channels-panel__header">
            <span className="latest-channels-panel__title">Tracked Channels</span>
            <span className="latest-channels-panel__hint">
              {isLocal
                ? 'Synced with src/data/channels.json when API server is running'
                : 'Saved locally in this browser'}
            </span>
          </div>

          <form className="latest-channels-panel__form" onSubmit={handleAddChannel}>
            <input
              type="text"
              className="latest-channels-panel__input"
              placeholder="Add handle (@laharimusic), YouTube URL, or channel ID (UC...)"
              value={newChannelInput}
              onChange={(e) => {
                setNewChannelInput(e.target.value);
                if (channelInputError) setChannelInputError('');
              }}
              aria-label="Add YouTube channel"
            />
            <button type="submit" className="latest-channels-panel__add-btn">
              + Add Channel
            </button>
          </form>

          {channelInputError && (
            <p className="latest-channels-panel__error">{channelInputError}</p>
          )}

          <div className="latest-channels-panel__list">
            {channels.length === 0 ? (
              <span className="latest-channels-panel__empty">
                No channels tracked yet. Add one above (e.g. adityamusic).
              </span>
            ) : (
              channels.map((entry) => {
                const parsed = parseChannelInput(entry);
                const meta = parsed ? metaByKey.get(parsed.key) : null;
                return (
                  <div key={parsed?.key || entry} className="latest-channel-chip">
                    {meta?.avatar && (
                      <img
                        src={meta.avatar}
                        alt=""
                        className="latest-channel-chip__avatar"
                        loading="lazy"
                      />
                    )}
                    <span className="latest-channel-chip__name">
                      {meta?.title || entry}
                    </span>
                    <button
                      type="button"
                      className="latest-channel-chip__remove"
                      onClick={() => handleRemoveChannel(entry)}
                      title={`Remove ${meta?.title || entry}`}
                      aria-label={`Remove ${meta?.title || entry}`}
                    >
                      ✕
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Channel Filter Pills */}
      {resolvedChannels.length > 0 && (
        <div className="latest-section__channel-pills">
          <button
            type="button"
            className={`latest-channel-pill ${activeChannelId === 'ALL' ? 'latest-channel-pill--active' : ''}`}
            onClick={() => setActiveChannelId('ALL')}
          >
            <span>All Channels</span>
            <span className="latest-pill__count">{notInLibraryVideos.length}</span>
          </button>
          {resolvedChannels.map((ch) => (
            <button
              key={ch.channelId}
              type="button"
              className={`latest-channel-pill ${activeChannelId === ch.channelId ? 'latest-channel-pill--active' : ''}`}
              onClick={() => setActiveChannelId(ch.channelId)}
            >
              {ch.avatar && (
                <img
                  src={ch.avatar}
                  alt=""
                  className="latest-channel-pill__avatar"
                  loading="lazy"
                />
              )}
              <span>{ch.title}</span>
              <span className="latest-pill__count">
                {channelCounts.get(ch.channelId) || 0}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Partial Channel Warnings */}
      {failedChannels.length > 0 && (
        <div className="latest-section__warning">
          Could not resolve:{' '}
          {failedChannels.map((f) => `${f.entry} (${f.reason})`).join(', ')}
        </div>
      )}

      {/* Quick Quality Pills + Library Dedup Stats */}
      <div className="latest-section__stats">
        <div className="latest-section__pills">
          <button
            type="button"
            className={`latest-pill ${quality === 'ALL' ? 'latest-pill--active' : ''}`}
            onClick={() => setQuality('ALL')}
          >
            <span>All 8K/4K</span>
            <span className="latest-pill__count">{channelFilteredVideos.length}</span>
          </button>
          <button
            type="button"
            className={`latest-pill latest-pill--8k ${quality === '8K' ? 'latest-pill--active' : ''}`}
            onClick={() => setQuality('8K')}
          >
            <span>8K Ultra</span>
            <span className="latest-pill__count">{count8K}</span>
          </button>
          <button
            type="button"
            className={`latest-pill latest-pill--4k ${quality === '4K' ? 'latest-pill--active' : ''}`}
            onClick={() => setQuality('4K')}
          >
            <span>4K UHD</span>
            <span className="latest-pill__count">{count4K}</span>
          </button>
        </div>

        <div className="latest-section__meta-badges">
          {scannedCount > 0 && (
            <span className="latest-section__cache-badge">
              Scanned {scannedCount} uploads
            </span>
          )}
          {excludedCount > 0 && (
            <span
              className="latest-section__excluded-badge"
              title="Videos already saved in your library, movies, or singers are hidden"
            >
              ✓ {excludedCount} in library hidden
            </span>
          )}
          {fetchedAt && (
            <span className="latest-section__cache-badge">
              {fromCache ? 'Cached' : 'Updated'} {formatRelativeTime(fetchedAt)}
            </span>
          )}
        </div>
      </div>

      {/* Controls */}
      <div className="latest-section__controls">
        <div className="latest-section__filters">
          <div className="latest-section__control-group">
            <span className="latest-section__control-label">Quality:</span>
            <Dropdown
              id="latest-quality-select"
              value={quality}
              options={QUALITY_OPTIONS}
              onChange={setQuality}
              placeholder="8K & 4K"
            />
          </div>

          <div className="latest-section__control-group">
            <span className="latest-section__control-label">Released:</span>
            <Dropdown
              id="latest-timeframe-select"
              value={timeframe}
              options={TIMEFRAME_OPTIONS}
              onChange={setTimeframe}
              placeholder="Last 30 days"
            />
          </div>

          <div className="latest-section__control-group">
            <span className="latest-section__control-label">Sort:</span>
            <Dropdown
              id="latest-sort-select"
              value={sortBy}
              options={SORT_OPTIONS}
              onChange={setSortBy}
              placeholder="Newest First"
            />
          </div>

          <div className="latest-section__grid-toggle" aria-label="Grid columns">
            {[2, 3, 4].map((cols) => (
              <button
                key={cols}
                type="button"
                className={`latest-section__grid-btn ${gridColumns === cols ? 'latest-section__grid-btn--active' : ''}`}
                onClick={() => setGridColumns(cols)}
                title={`${cols} columns`}
              >
                {cols}
              </button>
            ))}
          </div>
        </div>

        <div className="latest-section__search-form">
          <input
            type="text"
            className="latest-section__search-input"
            placeholder="Filter by title or channel..."
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            aria-label="Filter loaded videos"
          />
          {filterText && (
            <button
              type="button"
              className="latest-section__search-clear"
              onClick={() => setFilterText('')}
              aria-label="Clear filter"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Content */}
      {channels.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state__icon">📺</div>
          <h2 className="empty-state__title">No channels tracked</h2>
          <p className="empty-state__subtitle">
            Click &ldquo;Channels&rdquo; above to add a YouTube channel like{' '}
            <strong>adityamusic</strong>.
          </p>
        </div>
      ) : loading && rawVideos.length === 0 ? (
        <div
          className="latest-skeleton-grid"
          style={{ gridTemplateColumns: `repeat(${gridColumns}, 1fr)` }}
        >
          {Array.from({ length: gridColumns * 3 }).map((_, idx) => (
            <div key={idx} className="latest-skeleton-card">
              <div className="latest-skeleton-thumb" />
              <div className="latest-skeleton-line" />
              <div className="latest-skeleton-line latest-skeleton-line--short" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="latest-section__error">
          <div className="latest-section__error-title">Could not load channel videos</div>
          <p className="latest-section__error-msg">{error}</p>
          <button
            type="button"
            className="latest-section__retry-btn"
            onClick={() => loadVideos(true)}
          >
            Try Again
          </button>
        </div>
      ) : visibleVideos.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state__icon">🎬</div>
          <h2 className="empty-state__title">No new 8K/4K videos found</h2>
          <p className="empty-state__subtitle">
            {timeframe !== 'all'
              ? 'Try expanding the Released timeframe (e.g. Last 3 months or All fetched) or switching quality.'
              : 'All recent 8K/4K uploads from these channels are already in your library or filtered out.'}
          </p>
        </div>
      ) : (
        <VideoGrid
          videos={visibleVideos}
          onVideoSelect={handleVideoSelect}
          gridColumns={gridColumns}
          isLocal={false}
        />
      )}
    </section>
  );
}
