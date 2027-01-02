import { extractDistinctiveSearchTitle } from '../utils/movieSuggestions.js';

const YOUTUBE_API_KEY = import.meta.env.VITE_YOUTUBE_API_KEY || '';
const BASE_URL = 'https://www.googleapis.com/youtube/v3';

export const LATEST_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const CHANNEL_META_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const MAX_PAGES_BY_TIMEFRAME = {
  '7d': 3,    // up to 150 videos
  '30d': 5,   // up to 250 videos
  '90d': 8,   // up to 400 videos
  '180d': 12, // up to 600 videos
  '360d': 20, // up to 1000 videos
};

const STORAGE_PREFIX = 'yt_latest_cache_v4:';
const CHANNEL_CACHE_PREFIX = 'yt_channel_meta_v1:';
const MOVIE_SEARCH_CACHE_PREFIX = 'yt_movie_album_search_v4:';
const MOVIE_SEARCH_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const memoryCache = new Map();
const channelMemoryCache = new Map();
const movieSearchMemoryCache = new Map();
const inFlightRequests = new Map();

export const TIMEFRAME_OPTIONS = [
  { value: '7d', label: 'Last 7 days', days: 7 },
  { value: '30d', label: 'Last 30 days', days: 30 },
  { value: '90d', label: 'Last 3 months', days: 90 },
  { value: '180d', label: 'Last 6 months', days: 180 },
  { value: '360d', label: 'Last 360 days', days: 360 },
];

export const QUALITY_OPTIONS = [
  { value: 'ALL', label: '8K & 4K' },
  { value: '8K', label: '8K Only' },
  { value: '4K', label: '4K Only' },
];

export const SORT_OPTIONS = [
  { value: 'date', label: 'Newest First' },
  { value: 'viewCount', label: 'Most Viewed' },
  { value: 'oldest', label: 'Oldest First' },
];

const EIGHT_K_REGEX = /(?:^|[^a-z0-9])(8k|4320p)(?:\s*(?:24|30|60|120)\s*fps|60|30|24|120|hdr)?(?=$|[^a-z0-9])/i;
const FOUR_K_REGEX = /(?:^|[^a-z0-9])(4k|2160p|ultra\s*hd|uhd)(?:\s*(?:24|30|60|120)\s*fps|60|30|24|120|hdr)?(?=$|[^a-z0-9])/i;
const SHORTS_REGEX = /#shorts\b|\bshorts\b/i;
const CHANNEL_ID_REGEX = /^UC[a-zA-Z0-9_-]{20,}$/;

export function hasYoutubeApiKey() {
  return Boolean(YOUTUBE_API_KEY);
}

/**
 * Parse a channel handle, channel ID, YouTube URL, or config object
 * into a normalized descriptor `{ raw, key, id, handle }`.
 */
export function parseChannelInput(entry) {
  const raw =
    typeof entry === 'string'
      ? entry.trim()
      : String(entry?.channelId || entry?.handle || entry?.id || '').trim();

  if (!raw) return null;

  // Direct channel ID (UC...)
  if (CHANNEL_ID_REGEX.test(raw)) {
    return { raw, key: raw, id: raw, handle: '' };
  }

  // Full YouTube URL
  if (/youtube\.com|youtu\.be/i.test(raw)) {
    const idMatch = raw.match(/\/channel\/(UC[a-zA-Z0-9_-]{20,})/);
    if (idMatch) {
      return { raw, key: idMatch[1], id: idMatch[1], handle: '' };
    }
    const handleMatch = raw.match(/\/@([a-zA-Z0-9._-]+)/);
    if (handleMatch) {
      const handle = handleMatch[1].toLowerCase();
      return { raw: handleMatch[1], key: `@${handle}`, id: '', handle };
    }
    const customMatch = raw.match(/\/(?:c|user)\/([a-zA-Z0-9._-]+)/);
    if (customMatch) {
      const handle = customMatch[1].toLowerCase();
      return { raw: customMatch[1], key: `@${handle}`, id: '', handle };
    }
  }

  // Plain handle with or without leading @
  const cleanHandle = raw.replace(/^@+/, '').trim();
  if (!cleanHandle) return null;
  const lower = cleanHandle.toLowerCase();
  return { raw: cleanHandle, key: `@${lower}`, id: '', handle: lower };
}

export function normalizeChannelList(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const result = [];
  for (const item of list) {
    const parsed = parseChannelInput(item);
    if (!parsed || seen.has(parsed.key)) continue;
    seen.add(parsed.key);
    result.push(parsed.id ? parsed.id : parsed.raw);
  }
  return result;
}

/** Parse ISO 8601 duration (e.g. PT3M45S) into seconds. */
function parseIsoDuration(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const hours = parseInt(match[1] || '0', 10);
  const mins = parseInt(match[2] || '0', 10);
  const secs = parseInt(match[3] || '0', 10);
  return hours * 3600 + mins * 60 + secs;
}

function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return '';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Strictly classify whether a video is 8K or 4K.
 * YouTube Data API v3 does not expose exact pixel height, so we require
 * `contentDetails.definition === 'hd'` AND explicit 8K/4K metadata signals.
 */
function detectUltraResolution(item) {
  const definition = item?.contentDetails?.definition;
  if (definition !== 'hd') return null;

  const title = item?.snippet?.title || '';
  const description = item?.snippet?.description || '';
  const tags = Array.isArray(item?.snippet?.tags) ? item.snippet.tags.join(' ') : '';
  const combined = `${title} ${tags} ${description.slice(0, 1500)}`;

  if (EIGHT_K_REGEX.test(title) || EIGHT_K_REGEX.test(tags) || EIGHT_K_REGEX.test(description.slice(0, 600))) {
    return '8K';
  }
  if (FOUR_K_REGEX.test(combined)) {
    return '4K';
  }
  return null;
}

function pickBestThumbnail(snippet, videoId) {
  const thumbs = snippet?.thumbnails;
  return (
    thumbs?.maxres?.url ||
    thumbs?.standard?.url ||
    thumbs?.high?.url ||
    thumbs?.medium?.url ||
    `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`
  );
}

function getPublishedAfterMs(timeframe) {
  const option = TIMEFRAME_OPTIONS.find((o) => o.value === timeframe);
  if (!option || option.days <= 0) return 0;
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - option.days);
  return d.getTime();
}

function readJsonCache(prefix, memMap, key, ttl) {
  const now = Date.now();
  const mem = memMap.get(key);
  if (mem && now - mem.fetchedAt < ttl) {
    return mem;
  }

  try {
    const raw = localStorage.getItem(`${prefix}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && now - parsed.fetchedAt < ttl) {
      memMap.set(key, parsed);
      return parsed;
    }
    localStorage.removeItem(`${prefix}${key}`);
  } catch {
    // Ignore storage access errors
  }
  return null;
}

function writeJsonCache(prefix, memMap, key, payload) {
  memMap.set(key, payload);
  try {
    localStorage.setItem(`${prefix}${key}`, JSON.stringify(payload));
  } catch {
    // Ignore quota errors
  }
}

export function clearLatestCache() {
  memoryCache.clear();
  try {
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage errors
  }
}

function buildApiErrorMessage(status, data) {
  const apiErr = data?.error;
  const reason = apiErr?.errors?.[0]?.reason || '';
  if (reason === 'quotaExceeded' || reason === 'dailyLimitExceeded') {
    return 'YouTube API daily quota exceeded. Try again later or use cached results.';
  }
  if (reason === 'keyInvalid' || status === 400) {
    return apiErr?.message || 'Invalid YouTube API key configuration.';
  }
  if (status === 403) {
    return apiErr?.message || 'Access denied by YouTube API. Check key restrictions and enabled APIs.';
  }
  return apiErr?.message || `YouTube API request failed (HTTP ${status}).`;
}

async function ytGet(endpoint, params) {
  const url = new URL(`${BASE_URL}/${endpoint}`);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') {
      url.searchParams.set(k, String(v));
    }
  });
  url.searchParams.set('key', YOUTUBE_API_KEY);

  const response = await fetch(url.toString());
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const err = new Error(buildApiErrorMessage(response.status, data));
    err.status = response.status;
    err.reason = data?.error?.errors?.[0]?.reason || '';
    throw err;
  }
  return data;
}

function formatChannelMeta(item, fallbackKey) {
  const uploadsPlaylistId = item?.contentDetails?.relatedPlaylists?.uploads || '';
  if (!item?.id || !uploadsPlaylistId) return null;
  return {
    key: fallbackKey,
    channelId: item.id,
    title: item?.snippet?.title || fallbackKey,
    customUrl: item?.snippet?.customUrl || '',
    avatar: item?.snippet?.thumbnails?.default?.url || item?.snippet?.thumbnails?.medium?.url || '',
    uploadsPlaylistId,
    fetchedAt: Date.now(),
  };
}

/**
 * Resolve a channel handle/URL/ID to `{ channelId, title, avatar, uploadsPlaylistId }`.
 * Cached for 7 days in localStorage so lookup costs 0 quota after the first time.
 */
export async function resolveChannel(entry) {
  const parsed = parseChannelInput(entry);
  if (!parsed) return null;

  const cached = readJsonCache(
    CHANNEL_CACHE_PREFIX,
    channelMemoryCache,
    parsed.key,
    CHANNEL_META_TTL_MS,
  );
  if (cached) return cached;

  let item = null;

  if (parsed.id) {
    const res = await ytGet('channels', { part: 'snippet,contentDetails', id: parsed.id });
    item = res?.items?.[0] || null;
  } else {
    // 1. Try official handle lookup (1 quota unit)
    const byHandle = await ytGet('channels', {
      part: 'snippet,contentDetails',
      forHandle: `@${parsed.handle}`,
    });
    item = byHandle?.items?.[0] || null;

    // 2. Try legacy username lookup (1 quota unit)
    if (!item) {
      const byUser = await ytGet('channels', {
        part: 'snippet,contentDetails',
        forUsername: parsed.handle,
      });
      item = byUser?.items?.[0] || null;
    }

    // 3. Fallback search (100 quota units, cached for 7 days)
    if (!item) {
      const searchRes = await ytGet('search', {
        part: 'id',
        type: 'channel',
        q: parsed.raw,
        maxResults: 1,
      });
      const foundId = searchRes?.items?.[0]?.id?.channelId;
      if (foundId) {
        const byId = await ytGet('channels', { part: 'snippet,contentDetails', id: foundId });
        item = byId?.items?.[0] || null;
      }
    }
  }

  const meta = formatChannelMeta(item, parsed.key);
  if (!meta) {
    throw new Error(`Channel not found: ${entry}`);
  }
  writeJsonCache(CHANNEL_CACHE_PREFIX, channelMemoryCache, parsed.key, meta);
  return meta;
}

async function fetchPlaylistUploadIds(playlistId, publishedAfterMs, maxPages) {
  const ids = [];
  let pageToken = '';
  let oldestPubMs = 0;

  for (let page = 0; page < maxPages; page++) {
    const res = await ytGet('playlistItems', {
      part: 'contentDetails',
      playlistId,
      maxResults: 50,
      pageToken,
    });

    const items = res?.items || [];
    if (items.length === 0) break;

    let olderCountOnPage = 0;
    let datedCountOnPage = 0;

    for (const item of items) {
      const videoId = item?.contentDetails?.videoId;
      if (!videoId) continue;

      const pubMs = item?.contentDetails?.videoPublishedAt
        ? new Date(item.contentDetails.videoPublishedAt).getTime()
        : 0;

      if (pubMs > 0) {
        datedCountOnPage += 1;
        if (oldestPubMs === 0 || pubMs < oldestPubMs) {
          oldestPubMs = pubMs;
        }
        if (publishedAfterMs > 0 && pubMs < publishedAfterMs) {
          olderCountOnPage += 1;
          continue;
        }
      }

      ids.push(videoId);
    }

    pageToken = res?.nextPageToken || '';
    // Stop early only when an entire page of dated uploads is older than the cutoff.
    // This avoids stopping prematurely on a single out-of-order premiere/re-release.
    const entirePageIsOlder =
      publishedAfterMs > 0 && datedCountOnPage > 0 && olderCountOnPage === datedCountOnPage;
    if (!pageToken || entirePageIsOlder) break;
  }

  return { ids, oldestPubMs };
}

async function fetchChannelUploadIds(channelMeta, publishedAfterMs, maxPages) {
  // Prefer YouTube's long-form Videos playlist (`UULF...`) so Shorts & live clips
  // don't consume pages/quota when scanning 3–12 months back.
  const longFormPlaylistId =
    channelMeta.channelId?.startsWith('UC')
      ? `UULF${channelMeta.channelId.slice(2)}`
      : '';

  if (longFormPlaylistId) {
    try {
      const result = await fetchPlaylistUploadIds(longFormPlaylistId, publishedAfterMs, maxPages);
      if (result.ids.length > 0 || result.oldestPubMs > 0) {
        return result;
      }
    } catch (err) {
      // Fall back to standard uploads playlist only if UULF is unavailable (404/not found)
      const isNotFound = err?.status === 404 || err?.reason === 'playlistNotFound';
      if (!isNotFound) throw err;
    }
  }

  return fetchPlaylistUploadIds(channelMeta.uploadsPlaylistId, publishedAfterMs, maxPages);
}

/**
 * Fetch latest 8K and/or 4K uploads strictly from the configured channel list.
 * Uses `channels.list` + `playlistItems.list` + `videos.list` (~2–4 quota units per channel).
 */
export async function fetchLatestFromChannels({
  channels = [],
  timeframe = '30d',
  forceRefresh = false,
} = {}) {
  if (!YOUTUBE_API_KEY) {
    throw new Error('Missing VITE_YOUTUBE_API_KEY in .env.local.');
  }

  const normalized = normalizeChannelList(channels);
  if (normalized.length === 0) {
    return {
      videos: [],
      channels: [],
      failedChannels: [],
      scannedCount: 0,
      fetchedAt: Date.now(),
      fromCache: false,
    };
  }

  const cacheKey = JSON.stringify({
    channels: normalized.map((c) => c.toLowerCase()).sort(),
    timeframe,
  });

  if (!forceRefresh) {
    const cached = readJsonCache(STORAGE_PREFIX, memoryCache, cacheKey, LATEST_CACHE_TTL_MS);
    if (cached) {
      return { ...cached, fromCache: true };
    }
  }

  if (inFlightRequests.has(cacheKey)) {
    return inFlightRequests.get(cacheKey);
  }

  const promise = (async () => {
    try {
      const publishedAfterMs = getPublishedAfterMs(timeframe);

      // Resolve all configured channels in parallel
      const resolvedResults = await Promise.allSettled(
        normalized.map((entry) => resolveChannel(entry)),
      );

      const resolvedChannels = [];
      const failedChannels = [];
      const seenChannelIds = new Set();

      resolvedResults.forEach((result, idx) => {
        if (result.status === 'fulfilled' && result.value) {
          if (!seenChannelIds.has(result.value.channelId)) {
            seenChannelIds.add(result.value.channelId);
            resolvedChannels.push(result.value);
          }
        } else {
          failedChannels.push({
            entry: normalized[idx],
            reason: result.reason?.message || 'Could not resolve channel',
          });
        }
      });

      if (resolvedChannels.length === 0) {
        const firstErr = failedChannels[0]?.reason || 'No channels could be resolved.';
        throw new Error(firstErr);
      }

      // Fetch recent upload IDs from each channel (preferring UULF long-form playlist)
      const maxPages = MAX_PAGES_BY_TIMEFRAME[timeframe] || 5;
      const uploadResults = await Promise.all(
        resolvedChannels.map((ch) => fetchChannelUploadIds(ch, publishedAfterMs, maxPages)),
      );

      const uniqueIds = [];
      const seenVideoIds = new Set();
      let oldestScannedMs = 0;
      for (const result of uploadResults) {
        if (result.oldestPubMs > 0 && (oldestScannedMs === 0 || result.oldestPubMs < oldestScannedMs)) {
          oldestScannedMs = result.oldestPubMs;
        }
        for (const id of result.ids) {
          if (!seenVideoIds.has(id)) {
            seenVideoIds.add(id);
            uniqueIds.push(id);
          }
        }
      }

      if (uniqueIds.length === 0) {
        const emptyPayload = {
          videos: [],
          channels: resolvedChannels,
          failedChannels,
          scannedCount: 0,
          oldestScannedDate: oldestScannedMs ? new Date(oldestScannedMs).toISOString() : '',
          fetchedAt: Date.now(),
        };
        writeJsonCache(STORAGE_PREFIX, memoryCache, cacheKey, emptyPayload);
        return { ...emptyPayload, fromCache: false };
      }

      // Batch-fetch video details (50 IDs per 1 quota unit call, max 5 concurrent)
      const chunks = [];
      for (let i = 0; i < uniqueIds.length; i += 50) {
        chunks.push(uniqueIds.slice(i, i + 50));
      }

      const detailResponses = [];
      for (let i = 0; i < chunks.length; i += 5) {
        const batch = chunks.slice(i, i + 5);
        const batchRes = await Promise.all(
          batch.map((ids) =>
            ytGet('videos', {
              part: 'snippet,contentDetails,statistics',
              id: ids.join(','),
            }),
          ),
        );
        detailResponses.push(...batchRes);
      }

      const videos = [];
      for (const res of detailResponses) {
        for (const item of res?.items || []) {
          const id = item?.id;
          const snippet = item?.snippet;
          if (!id || !snippet) continue;

          // Ensure video belongs to one of the resolved channels
          if (!seenChannelIds.has(snippet.channelId)) continue;

          // Enforce timeframe based on actual publishedAt timestamp
          const pubMs = snippet.publishedAt ? new Date(snippet.publishedAt).getTime() : 0;
          if (publishedAfterMs > 0 && pubMs > 0 && pubMs < publishedAfterMs) continue;

          // Exclude upcoming / live placeholders and Shorts
          const durationSec = parseIsoDuration(item?.contentDetails?.duration);
          if (durationSec < 61) continue;
          if (SHORTS_REGEX.test(snippet.title || '')) continue;

          // Strictly keep only 8K and 4K videos
          const resolution = detectUltraResolution(item);
          if (!resolution) continue;

          videos.push({
            youtubeLinkID: id,
            title: snippet.title || 'Untitled',
            thumbnail: pickBestThumbnail(snippet, id),
            duration: formatDuration(durationSec),
            durationSec,
            group: 'Latest',
            category: snippet.channelTitle || 'Channel',
            type: snippet.channelTitle || 'YouTube',
            channelId: snippet.channelId,
            channelTitle: snippet.channelTitle || '',
            date: snippet.publishedAt || '',
            resolution,
            viewCount: Number(item?.statistics?.viewCount || 0),
            likeCount: Number(item?.statistics?.likeCount || 0),
            isLatestExternal: true,
          });
        }
      }

      videos.sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0));

      const payload = {
        videos,
        channels: resolvedChannels,
        failedChannels,
        scannedCount: uniqueIds.length,
        oldestScannedDate: oldestScannedMs ? new Date(oldestScannedMs).toISOString() : '',
        fetchedAt: Date.now(),
      };
      writeJsonCache(STORAGE_PREFIX, memoryCache, cacheKey, payload);
      return { ...payload, fromCache: false };
    } finally {
      inFlightRequests.delete(cacheKey);
    }
  })();

  inFlightRequests.set(cacheKey, promise);
  return promise;
}

/**
 * Search YouTube strictly within the user's listed channels for 8K and/or 4K song
 * videos belonging to a specific movie.
 * Uses `search.list` (`part=snippet`, 100 quota units per quality query) + `videos.list`
 * (1 unit per 50 IDs). Results are cached for 7 days per movie + channel set.
 */
export async function searchMovieSongs4k8k({
  movieTitle,
  language = '',
  quality = 'ALL', // 'ALL' | '8K' | '4K'
  channels = [],
  maxResults = 50,
  forceRefresh = false,
} = {}) {
  if (!YOUTUBE_API_KEY) {
    throw new Error('Missing VITE_YOUTUBE_API_KEY in .env.local.');
  }
  const cleanTitle = String(movieTitle || '').trim();
  if (!cleanTitle) {
    return {
      videos: [],
      totalScanned: 0,
      excludedChannelCount: 0,
      channelCount: 0,
      resolvedChannelIds: [],
      queryCount: 0,
      fetchedAt: Date.now(),
      fromCache: false,
    };
  }

  const normalizedChannels = normalizeChannelList(channels);
  if (normalizedChannels.length === 0) {
    throw new Error('No listed channels found. Add channels in the Latest tab first.');
  }

  const normalizedQuality = quality === '8K' || quality === '4K' ? quality : 'ALL';
  const langSuffix = language && language !== 'all' ? ` ${language}` : '';
  const searchTerm = extractDistinctiveSearchTitle(cleanTitle) || cleanTitle;
  const queries = [
    // Always include a general video song query so official 4K/8K uploads that
    // omit "4K"/"8K" from their title (e.g. "Ala Bolelo - Video Song | Jailer 2")
    // are still discovered and can be resolution-verified.
    `${searchTerm}${langSuffix} video song`,
  ];
  if (normalizedQuality === 'ALL' || normalizedQuality === '8K') {
    queries.push(`${searchTerm}${langSuffix} 8K`);
  }
  if (normalizedQuality === 'ALL' || normalizedQuality === '4K') {
    queries.push(`${searchTerm}${langSuffix} 4K`);
  }

  const cacheKey = JSON.stringify({
    q: searchTerm.toLowerCase(),
    lang: (language || '').toLowerCase(),
    quality: normalizedQuality,
    channels: normalizedChannels.map((c) => c.toLowerCase()).sort(),
  });

  if (!forceRefresh) {
    const cached = readJsonCache(
      MOVIE_SEARCH_CACHE_PREFIX,
      movieSearchMemoryCache,
      cacheKey,
      MOVIE_SEARCH_TTL_MS,
    );
    if (cached) {
      return { ...cached, fromCache: true };
    }
  }

  if (inFlightRequests.has(`movie:${cacheKey}`)) {
    return inFlightRequests.get(`movie:${cacheKey}`);
  }

  const promise = (async () => {
    try {
      // Resolve all listed channels first (7-day cached -> 0 quota after first lookup)
      const resolvedResults = await Promise.allSettled(
        normalizedChannels.map((entry) => resolveChannel(entry)),
      );
      const allowedChannelIds = new Set();
      for (const result of resolvedResults) {
        if (result.status === 'fulfilled' && result.value?.channelId) {
          allowedChannelIds.add(result.value.channelId);
        }
      }

      if (allowedChannelIds.size === 0) {
        throw new Error('Could not resolve any of your listed channels.');
      }

      const searchResponses = await Promise.all(
        queries.map((q) =>
          ytGet('search', {
            part: 'snippet',
            type: 'video',
            videoDefinition: 'high',
            q,
            maxResults: Math.min(50, Math.max(5, maxResults)),
          }),
        ),
      );

      const uniqueIds = [];
      const seenAllIds = new Set();
      const seenAllowedIds = new Set();
      let excludedChannelCount = 0;

      for (const res of searchResponses) {
        for (const item of res?.items || []) {
          const vid = item?.id?.videoId;
          if (!vid || seenAllIds.has(vid)) continue;
          seenAllIds.add(vid);

          const chId = item?.snippet?.channelId || '';
          if (!allowedChannelIds.has(chId)) {
            excludedChannelCount += 1;
            continue;
          }

          if (!seenAllowedIds.has(vid)) {
            seenAllowedIds.add(vid);
            uniqueIds.push(vid);
          }
        }
      }

      if (uniqueIds.length === 0) {
        const emptyPayload = {
          videos: [],
          hdCandidates: [],
          totalScanned: seenAllIds.size,
          nonUltraCount: 0,
          excludedChannelCount,
          channelCount: allowedChannelIds.size,
          resolvedChannelIds: Array.from(allowedChannelIds),
          searchTerm,
          queryCount: queries.length,
          queries,
          fetchedAt: Date.now(),
        };
        writeJsonCache(MOVIE_SEARCH_CACHE_PREFIX, movieSearchMemoryCache, cacheKey, emptyPayload);
        return { ...emptyPayload, fromCache: false };
      }

      // Fetch full snippet/contentDetails/statistics ONLY for listed-channel IDs
      const chunks = [];
      for (let i = 0; i < uniqueIds.length; i += 50) {
        chunks.push(uniqueIds.slice(i, i + 50));
      }

      const detailResponses = await Promise.all(
        chunks.map((ids) =>
          ytGet('videos', {
            part: 'snippet,contentDetails,statistics',
            id: ids.join(','),
          }),
        ),
      );

      const videos = [];
      const hdCandidates = [];
      let nonUltraCount = 0;
      for (const res of detailResponses) {
        for (const item of res?.items || []) {
          const id = item?.id;
          const snippet = item?.snippet;
          if (!id || !snippet) continue;

          // Double-check strict listed-channel membership
          if (!allowedChannelIds.has(snippet.channelId)) continue;

          const durationSec = parseIsoDuration(item?.contentDetails?.duration);
          if (durationSec < 61) continue;
          if (SHORTS_REGEX.test(snippet.title || '')) continue;

          const baseVideo = {
            youtubeLinkID: id,
            title: snippet.title || 'Untitled',
            thumbnail: pickBestThumbnail(snippet, id),
            duration: formatDuration(durationSec),
            durationSec,
            group: 'Movies',
            category: language || '',
            type: cleanTitle,
            channelId: snippet.channelId || '',
            channelTitle: snippet.channelTitle || '',
            date: snippet.publishedAt || '',
            viewCount: Number(item?.statistics?.viewCount || 0),
            likeCount: Number(item?.statistics?.likeCount || 0),
            isLatestExternal: true,
            source: 'youtube',
          };

          // Strictly detect explicit 8K or 4K metadata tags first
          const resolution = detectUltraResolution(item);
          if (!resolution) {
            // Keep HD candidates so caller can check their real pixel height
            // (e.g. via library cache or local yt-dlp resolution check).
            if (item?.contentDetails?.definition === 'hd') {
              hdCandidates.push({ ...baseVideo, resolution: 'HD' });
            }
            nonUltraCount += 1;
            continue;
          }
          if (normalizedQuality !== 'ALL' && resolution !== normalizedQuality) continue;

          videos.push({ ...baseVideo, resolution });
        }
      }

      videos.sort((a, b) => {
        if (a.resolution !== b.resolution) return a.resolution === '8K' ? -1 : 1;
        return (Number(b.viewCount) || 0) - (Number(a.viewCount) || 0);
      });

      const payload = {
        videos,
        hdCandidates,
        totalScanned: seenAllIds.size,
        nonUltraCount,
        excludedChannelCount,
        channelCount: allowedChannelIds.size,
        resolvedChannelIds: Array.from(allowedChannelIds),
        searchTerm,
        queryCount: queries.length,
        queries,
        fetchedAt: Date.now(),
      };
      writeJsonCache(MOVIE_SEARCH_CACHE_PREFIX, movieSearchMemoryCache, cacheKey, payload);
      return { ...payload, fromCache: false };
    } finally {
      inFlightRequests.delete(`movie:${cacheKey}`);
    }
  })();

  inFlightRequests.set(`movie:${cacheKey}`, promise);
  return promise;
}
