import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import defaultChannelsData from '../data/channels.json';
import moviesConfigData from '../data/movies.json';
import { discoverIndianMovies, searchMovies, hasTmdbToken } from '../services/tmdbApi';
import {
  fetchLatestFromChannels,
  hasYoutubeApiKey,
  normalizeChannelList,
} from '../services/youtubeApi';
import {
  buildMovieSuggestions,
  buildMovieExcludedKeySet,
  extractMovieClustersFromVideos,
  pickBestTmdbMatch,
} from '../utils/movieSuggestions';
import { normalizeText } from '../utils/upgradeMatcher';

const CHANNELS_STORAGE_KEY = 'yt_tracked_channels_v1';
const LATEST_CACHE_PREFIX = 'yt_latest_cache_v4:';
const SCAN_STORAGE_KEY = 'yt_movie_suggestions_scan_v1';
const DISMISSED_STORAGE_KEY = 'yt_movie_suggestions_dismissed_v1';
const TMDB_LOOKUP_CACHE_KEY = 'yt_tmdb_movie_lookup_v1';
const TMDB_LOOKUP_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_ENRICH_CLUSTERS = 40;
const API_CHANNELS_URL = 'http://localhost:3001/api/channels';

const TIMEFRAME_DAYS = {
  '90d': 90,
  '180d': 180,
  '360d': 360,
};

function getSavedChannels() {
  try {
    const raw = localStorage.getItem(CHANNELS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const normalized = normalizeChannelList(parsed);
      if (normalized.length > 0) return normalized;
    }
  } catch {
    // ignore
  }
  return normalizeChannelList(defaultChannelsData);
}

function readCachedChannelScan(targetDays = 180) {
  let best = null;

  const consider = (entry, timeframe) => {
    if (!entry || !Array.isArray(entry.videos) || !entry.fetchedAt) return;
    if (!best || entry.fetchedAt > best.fetchedAt) {
      best = {
        videos: entry.videos.filter((v) => v?.resolution === '8K' || v?.resolution === '4K'),
        fetchedAt: entry.fetchedAt,
        timeframe: timeframe || '180d',
        scannedCount: entry.scannedCount || 0,
        channelCount: Array.isArray(entry.channels) ? entry.channels.length : entry.channelCount || 0,
        fromCache: true,
      };
    }
  };

  try {
    const raw = localStorage.getItem(SCAN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      consider(parsed, parsed?.timeframe);
    }
  } catch {
    // ignore
  }

  // Zero-quota reuse: pick up any cached 180d / 360d Latest tab scan
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(LATEST_CACHE_PREFIX)) continue;
      let timeframe = '';
      try {
        timeframe = JSON.parse(key.slice(LATEST_CACHE_PREFIX.length))?.timeframe || '';
      } catch {
        continue;
      }
      if ((TIMEFRAME_DAYS[timeframe] || 0) < targetDays) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      consider(parsed, timeframe);
    }
  } catch {
    // ignore
  }

  return best;
}

function readDismissedIds() {
  try {
    const raw = localStorage.getItem(DISMISSED_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function readLookupCache() {
  try {
    const raw = localStorage.getItem(TMDB_LOOKUP_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore
  }
  return {};
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

export function useMovieSuggestions({
  allVideos = [],
  allMovies = [],
  allSingers = [],
  isLocal = false,
} = {}) {
  const [timeframe, setTimeframe] = useState('180d');
  const [deepMode, setDeepMode] = useState(false);
  const [tmdbMovies, setTmdbMovies] = useState([]);
  const [tmdbLoading, setTmdbLoading] = useState(false);
  const [tmdbError, setTmdbError] = useState('');

  const [channelScan, setChannelScan] = useState(() => readCachedChannelScan(180));
  const [ytLoading, setYtLoading] = useState(false);
  const [ytError, setYtError] = useState('');

  const [enrichedChannelMovies, setEnrichedChannelMovies] = useState([]);
  const [enriching, setEnriching] = useState(false);
  const [dismissedIds, setDismissedIds] = useState(() => readDismissedIds());
  const lookupCacheRef = useRef(readLookupCache());

  // Sync saved channels from local server when available
  useEffect(() => {
    if (!isLocal) return;
    let cancelled = false;
    fetch(API_CHANNELS_URL)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !Array.isArray(data)) return;
        const normalized = normalizeChannelList(data);
        if (normalized.length > 0) {
          writeJson(CHANNELS_STORAGE_KEY, normalized);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isLocal]);

  // Fetch TMDB Indian movies whenever timeframe or depth changes
  useEffect(() => {
    if (!hasTmdbToken()) {
      setTmdbError('Missing VITE_TMDB_READ_ACCESS_TOKEN in .env.local.');
      return;
    }
    let cancelled = false;
    setTmdbLoading(true);
    setTmdbError('');
    const days = TIMEFRAME_DAYS[timeframe] || 180;

    discoverIndianMovies({
      language: 'all',
      days,
      futureDays: 120,
      pagesPerLanguage: deepMode ? 5 : 3,
      sortBy: 'popularity.desc',
      includeVoteSort: deepMode,
    })
      .then((movies) => {
        if (!cancelled) setTmdbMovies(movies);
      })
      .catch((err) => {
        if (!cancelled) {
          setTmdbError(err?.message || 'Failed to load Indian movies from TMDB.');
        }
      })
      .finally(() => {
        if (!cancelled) setTmdbLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [timeframe, deepMode]);

  // Filter cached channel videos to current timeframe
  const activeChannelVideos = useMemo(() => {
    const raw = channelScan?.videos || [];
    if (raw.length === 0) return [];
    const days = TIMEFRAME_DAYS[timeframe] || 180;
    const cutoffMs = Date.now() - days * 86400000;
    return raw.filter((v) => {
      if (!v?.date) return true;
      const ms = Date.parse(v.date);
      return Number.isNaN(ms) || ms >= cutoffMs;
    });
  }, [channelScan, timeframe]);

  // Exclude already-owned gallery movies from reverse discovery
  const excludedKeySet = useMemo(
    () => buildMovieExcludedKeySet(allMovies, moviesConfigData),
    [allMovies],
  );

  // Reverse-discover movie clusters straight from 8K/4K channel uploads
  const reverseClusters = useMemo(() => {
    if (activeChannelVideos.length === 0) return [];
    const combinedExcluded = new Set(excludedKeySet);
    for (const m of tmdbMovies) {
      const n = normalizeText(m?.title);
      if (n) combinedExcluded.add(n);
    }
    const maxCount = deepMode ? 60 : MAX_ENRICH_CLUSTERS;
    return extractMovieClustersFromVideos(activeChannelVideos, combinedExcluded).slice(0, maxCount);
  }, [activeChannelVideos, excludedKeySet, tmdbMovies, deepMode]);

  // Verify & enrich reverse-discovered clusters via TMDB /search/movie (cached 7 days)
  useEffect(() => {
    if (!hasTmdbToken() || reverseClusters.length === 0) {
      setEnrichedChannelMovies([]);
      return;
    }

    let cancelled = false;
    const now = Date.now();
    const cache = lookupCacheRef.current;

    const toFetch = [];
    const immediate = [];

    for (const cluster of reverseClusters) {
      const cached = cache[cluster.normKey];
      if (cached && now - cached.ts < TMDB_LOOKUP_TTL_MS) {
        if (cached.movie) {
          immediate.push({ cluster, movie: cached.movie });
        }
      } else {
        toFetch.push(cluster);
      }
    }

    if (immediate.length > 0) {
      setEnrichedChannelMovies(immediate);
    }

    if (toFetch.length === 0) {
      setEnriching(false);
      return;
    }

    setEnriching(true);

    (async () => {
      const resolved = [...immediate];
      const BATCH_SIZE = 5;
      for (let i = 0; i < toFetch.length; i += BATCH_SIZE) {
        if (cancelled) return;
        const batch = toFetch.slice(i, i + BATCH_SIZE);
        const batchResults = await Promise.all(
          batch.map(async (cluster) => {
            try {
              const results = await searchMovies(cluster.title, {
                language: cluster.inferredLangCode,
              });
              const match = pickBestTmdbMatch(cluster, results);
              return { cluster, movie: match };
            } catch {
              return { cluster, movie: null };
            }
          }),
        );

        for (const item of batchResults) {
          cache[item.cluster.normKey] = { ts: Date.now(), movie: item.movie };
          if (item.movie) resolved.push(item);
        }

        if (!cancelled) {
          setEnrichedChannelMovies([...resolved]);
        }
      }

      writeJson(TMDB_LOOKUP_CACHE_KEY, cache);
      if (!cancelled) setEnriching(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [reverseClusters]);

  const scanChannels = useCallback(
    async ({ forceRefresh = false, targetTimeframe } = {}) => {
      if (!hasYoutubeApiKey()) {
        setYtError('Missing VITE_YOUTUBE_API_KEY in .env.local.');
        return;
      }
      const tf = targetTimeframe || timeframe;
      const channels = getSavedChannels();
      if (channels.length === 0) {
        setYtError('No saved channels found. Add channels in the Latest tab.');
        return;
      }

      setYtLoading(true);
      setYtError('');
      try {
        const result = await fetchLatestFromChannels({
          channels,
          timeframe: tf,
          forceRefresh,
        });
        const filtered = (result.videos || []).filter(
          (v) => v?.resolution === '8K' || v?.resolution === '4K',
        );
        const nextScan = {
          videos: filtered,
          fetchedAt: result.fetchedAt || Date.now(),
          timeframe: tf,
          scannedCount: result.scannedCount || 0,
          channelCount: Array.isArray(result.channels) ? result.channels.length : channels.length,
          fromCache: Boolean(result.fromCache),
        };
        writeJson(SCAN_STORAGE_KEY, nextScan);
        setChannelScan(nextScan);
        setTimeframe(tf);
      } catch (err) {
        setYtError(err?.message || 'Failed to scan saved YouTube channels.');
      } finally {
        setYtLoading(false);
      }
    },
    [timeframe],
  );

  const libraryIdSet = useMemo(() => {
    const ids = new Set();
    for (const v of allVideos || []) {
      if (v?.youtubeLinkID) ids.add(v.youtubeLinkID);
    }
    for (const m of allMovies || []) {
      for (const v of m?.videos || []) {
        if (v?.youtubeLinkID) ids.add(v.youtubeLinkID);
      }
    }
    for (const s of allSingers || []) {
      for (const v of s?.videos || []) {
        if (v?.youtubeLinkID) ids.add(v.youtubeLinkID);
      }
      for (const v of s?.liveVideos || []) {
        if (v?.youtubeLinkID) ids.add(v.youtubeLinkID);
      }
    }
    return ids;
  }, [allVideos, allMovies, allSingers]);

  const dismissedSet = useMemo(() => new Set(dismissedIds.map(String)), [dismissedIds]);

  const result = useMemo(
    () =>
      buildMovieSuggestions({
        tmdbMovies,
        enrichedChannelMovies,
        existingMovies: allMovies,
        moviesConfig: moviesConfigData,
        channelVideos: activeChannelVideos,
        libraryIdSet,
        dismissedIds: dismissedSet,
        referenceDays: TIMEFRAME_DAYS[timeframe] || 180,
      }),
    [tmdbMovies, enrichedChannelMovies, allMovies, activeChannelVideos, libraryIdSet, dismissedSet, timeframe],
  );

  const dismissMovie = useCallback((tmdbId) => {
    const key = String(tmdbId);
    const current = readDismissedIds();
    if (current.includes(key)) return;
    const next = [...current, key];
    writeJson(DISMISSED_STORAGE_KEY, next);
    setDismissedIds(next);
  }, []);

  const resetDismissed = useCallback(() => {
    writeJson(DISMISSED_STORAGE_KEY, []);
    setDismissedIds([]);
  }, []);

  const scanMeta = useMemo(
    () =>
      channelScan
        ? {
            fetchedAt: channelScan.fetchedAt,
            timeframe: channelScan.timeframe,
            scannedCount: channelScan.scannedCount || 0,
            channelCount: channelScan.channelCount || 0,
            fromCache: Boolean(channelScan.fromCache),
            videoCount: activeChannelVideos.length,
            clusterCount: reverseClusters.length,
          }
        : null,
    [channelScan, activeChannelVideos.length, reverseClusters.length],
  );

  return {
    ...result,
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
    hasApiKey: hasYoutubeApiKey(),
    hasTmdb: hasTmdbToken(),
    channelVideos: channelScan?.videos || [],
    scanChannels,
    dismissMovie,
    resetDismissed,
    dismissedCount: dismissedIds.length,
  };
}
