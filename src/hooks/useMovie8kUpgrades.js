import { useState, useEffect, useMemo, useCallback } from 'react';
import defaultChannelsData from '../data/channels.json';
import {
  fetchLatestFromChannels,
  hasYoutubeApiKey,
  normalizeChannelList,
} from '../services/youtubeApi';
import { findMovie8kUpgrades } from '../utils/upgradeMatcher';

const CHANNELS_STORAGE_KEY = 'yt_tracked_channels_v1';
const LATEST_CACHE_PREFIX = 'yt_latest_cache_v4:';
const SCAN_STORAGE_KEY = 'yt_movie_8k_scan_v1';
const DISMISSED_STORAGE_KEY = 'yt_movie_8k_dismissed_v1';
const API_CHANNELS_URL = 'http://localhost:3001/api/channels';
const SYNC_EVENT = 'yt-movie-8k-upgrades-updated';

function getSavedChannels() {
  try {
    const raw = localStorage.getItem(CHANNELS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const normalized = normalizeChannelList(parsed);
      if (normalized.length > 0) return normalized;
    }
  } catch {
    // ignore storage errors
  }
  return normalizeChannelList(defaultChannelsData);
}

function readScanState() {
  let latestScan = null;
  try {
    const raw = localStorage.getItem(SCAN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.videos)) {
        latestScan = parsed;
      }
    }
  } catch {
    // ignore
  }

  // Zero-quota reuse: inspect any cached Latest tab scan and use it if newer
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(LATEST_CACHE_PREFIX)) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.videos) || !parsed.fetchedAt) continue;
      if (!latestScan || parsed.fetchedAt > latestScan.fetchedAt) {
        const only8k = parsed.videos.filter((v) => v?.resolution === '8K');
        let timeframe = '30d';
        try {
          const parsedKey = JSON.parse(key.slice(LATEST_CACHE_PREFIX.length));
          if (parsedKey?.timeframe) timeframe = parsedKey.timeframe;
        } catch {
          // ignore
        }
        latestScan = {
          videos: only8k,
          fetchedAt: parsed.fetchedAt,
          timeframe,
          scannedCount: parsed.scannedCount || 0,
          channelCount: Array.isArray(parsed.channels) ? parsed.channels.length : 0,
          fromCache: true,
        };
      }
    }
  } catch {
    // ignore
  }

  return latestScan;
}

function readDismissed() {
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

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

function broadcastSync() {
  window.dispatchEvent(new Event(SYNC_EVENT));
}

export function useMovie8kUpgrades(allMovies = [], isLocal = false) {
  const [scanData, setScanData] = useState(() => readScanState());
  const [dismissedList, setDismissedList] = useState(() => readDismissed());
  const [timeframe, setTimeframe] = useState(() => readScanState()?.timeframe || '90d');
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState('');

  // Keep multiple mounted views (MoviesSection & MovieDetailRoute) in sync
  useEffect(() => {
    const onSync = () => {
      setScanData(readScanState());
      setDismissedList(readDismissed());
    };
    window.addEventListener(SYNC_EVENT, onSync);
    window.addEventListener('storage', onSync);
    return () => {
      window.removeEventListener(SYNC_EVENT, onSync);
      window.removeEventListener('storage', onSync);
    };
  }, []);

  // Refresh saved channel list from local API when available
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

  const dismissedSet = useMemo(() => new Set(dismissedList), [dismissedList]);

  const upgrades = useMemo(
    () => findMovie8kUpgrades(allMovies, scanData?.videos || [], dismissedSet),
    [allMovies, scanData, dismissedSet],
  );

  const runScan = useCallback(
    async ({ forceRefresh = false, targetTimeframe } = {}) => {
      if (!hasYoutubeApiKey()) {
        setError('Missing VITE_YOUTUBE_API_KEY in .env.local.');
        return;
      }
      const tf = targetTimeframe || timeframe;
      const channels = getSavedChannels();
      if (channels.length === 0) {
        setError('No saved channels configured. Add channels in the Latest tab.');
        return;
      }

      setScanning(true);
      setError('');
      try {
        const result = await fetchLatestFromChannels({
          channels,
          timeframe: tf,
          forceRefresh,
        });
        const only8k = (result.videos || []).filter((v) => v?.resolution === '8K');
        const nextScan = {
          videos: only8k,
          fetchedAt: result.fetchedAt || Date.now(),
          timeframe: tf,
          scannedCount: result.scannedCount || 0,
          channelCount: Array.isArray(result.channels) ? result.channels.length : channels.length,
          fromCache: Boolean(result.fromCache),
        };
        writeJson(SCAN_STORAGE_KEY, nextScan);
        setScanData(nextScan);
        setTimeframe(tf);
        broadcastSync();
      } catch (err) {
        setError(err?.message || 'Failed to scan saved channels for 8K upgrades.');
      } finally {
        setScanning(false);
      }
    },
    [timeframe],
  );

  const dismissMatch = useCallback((key) => {
    if (!key) return;
    const current = readDismissed();
    if (current.includes(key)) return;
    const next = [...current, key];
    writeJson(DISMISSED_STORAGE_KEY, next);
    setDismissedList(next);
    broadcastSync();
  }, []);

  const resetDismissed = useCallback(() => {
    writeJson(DISMISSED_STORAGE_KEY, []);
    setDismissedList([]);
    broadcastSync();
  }, []);

  const scanMeta = useMemo(
    () =>
      scanData
        ? {
            fetchedAt: scanData.fetchedAt,
            timeframe: scanData.timeframe,
            scannedCount: scanData.scannedCount || 0,
            channelCount: scanData.channelCount || 0,
            fromCache: Boolean(scanData.fromCache),
            candidate8kCount: scanData.videos?.length || 0,
          }
        : null,
    [scanData],
  );

  return {
    upgrades,
    scanMeta,
    timeframe,
    setTimeframe,
    scanning,
    error,
    hasApiKey: hasYoutubeApiKey(),
    runScan,
    dismissMatch,
    resetDismissed,
    dismissedCount: dismissedList.length,
  };
}
