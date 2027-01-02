import { useState, useMemo, useCallback } from 'react';
import defaultChannelsData from '../data/channels.json';
import { searchMovies, getDetails, hasTmdbToken } from '../services/tmdbApi';
import {
  searchMovieSongs4k8k,
  hasYoutubeApiKey,
  normalizeChannelList,
} from '../services/youtubeApi';
import {
  matchAlbumVideosForMovie,
  buildMovieAlbumPayload,
} from '../utils/movieSuggestions';

const CHANNELS_STORAGE_KEY = 'yt_tracked_channels_v1';
const SAVED_ALBUMS_KEY = 'yt_built_movie_albums_v1';
const RES_CACHE_KEY = 'yt_resolved_res_cache_v1';
const RES_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const API_SAVE_ALBUM_URL = 'http://localhost:3001/api/movies/album';
const VITE_RESOLVE_RES_URL = `${import.meta.env.BASE_URL || '/'}__yt_resolve_resolutions`;
const INDIAN_LANG_CODES = new Set(['te', 'hi', 'ta', 'ml', 'kn']);

function readResolutionCache() {
  try {
    const raw = localStorage.getItem(RES_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const now = Date.now();
    const valid = {};
    for (const [id, entry] of Object.entries(parsed)) {
      if (entry?.res && entry?.ts && now - entry.ts < RES_CACHE_TTL_MS) {
        valid[id] = entry.res;
      }
    }
    return valid;
  } catch {
    return {};
  }
}

function writeResolutionCache(updates) {
  if (!updates || Object.keys(updates).length === 0) return;
  try {
    const raw = localStorage.getItem(RES_CACHE_KEY);
    const current = raw ? JSON.parse(raw) : {};
    const now = Date.now();
    for (const [id, res] of Object.entries(updates)) {
      if (res) current[id] = { res, ts: now };
    }
    localStorage.setItem(RES_CACHE_KEY, JSON.stringify(current));
  } catch {
    // ignore quota errors
  }
}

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

function readSavedAlbums() {
  try {
    const raw = localStorage.getItem(SAVED_ALBUMS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

function writeSavedAlbums(list) {
  try {
    localStorage.setItem(SAVED_ALBUMS_KEY, JSON.stringify(list));
  } catch {
    // ignore quota errors
  }
}

function pickDefaultTmdbCandidate(candidates, preferredLang) {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const scored = candidates.map((m, idx) => {
    let score = Math.max(0, 12 - idx);
    if (INDIAN_LANG_CODES.has(m.languageCode)) score += 20;
    if (preferredLang && preferredLang !== 'all' && m.languageCode === preferredLang) {
      score += 18;
    }
    if (m.posterUrl) score += 6;
    if (m.popularity > 1) score += Math.min(8, Math.log10(m.popularity + 1) * 4);
    return { m, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.m || candidates[0];
}

export function useMovieAlbumBuilder({
  allVideos = [],
  allMovies = [],
  allSingers = [],
  channelVideos = [],
  isLocal = false,
} = {}) {
  const [query, setQuery] = useState('');
  const [language, setLanguage] = useState('all'); // 'all' | 'Telugu' | 'Hindi' | 'Tamil' | 'Malayalam' | 'Kannada'
  const [targetQuality, setTargetQuality] = useState('ALL'); // 'ALL' | '8K' | '4K'

  const [activeQuery, setActiveQuery] = useState('');
  const [tmdbCandidates, setTmdbCandidates] = useState([]);
  const [selectedMovie, setSelectedMovie] = useState(null);
  const [youtubeVideos, setYoutubeVideos] = useState([]);
  const [resolvedChannelIds, setResolvedChannelIds] = useState([]);
  const [searchMeta, setSearchMeta] = useState(null);

  const [loadingTmdb, setLoadingTmdb] = useState(false);
  const [loadingYt, setLoadingYt] = useState(false);
  const [verifyingRes, setVerifyingRes] = useState(false);
  const [resolvedResMap, setResolvedResMap] = useState(() => readResolutionCache());
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [savingToServer, setSavingToServer] = useState(false);

  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [savedAlbums, setSavedAlbums] = useState(() => readSavedAlbums());

  const listedChannelCount = useMemo(() => getSavedChannels().length, []);

  // Derive allowed channel IDs strictly from resolved listed channels (and cached listed-channel scan)
  const allowedChannelIdSet = useMemo(() => {
    const ids = new Set();
    for (const id of resolvedChannelIds) {
      if (id) ids.add(id);
    }
    if (ids.size === 0) {
      for (const v of channelVideos || []) {
        if (v?.channelId) ids.add(v.channelId);
      }
    }
    return ids;
  }, [resolvedChannelIds, channelVideos]);

  const libraryResolutionMap = useMemo(() => {
    const map = new Map();
    const record = (v) => {
      if (!v?.youtubeLinkID || !v?.resolution) return;
      const existing = map.get(v.youtubeLinkID);
      if (!existing || (v.resolution === '8K' && existing !== '8K') || (v.resolution === '4K' && existing !== '8K' && existing !== '4K')) {
        map.set(v.youtubeLinkID, v.resolution);
      }
    };
    for (const v of allVideos || []) record(v);
    for (const m of allMovies || []) {
      for (const v of m?.videos || []) record(v);
    }
    for (const s of allSingers || []) {
      for (const v of s?.videos || []) record(v);
      for (const v of s?.liveVideos || []) record(v);
    }
    return map;
  }, [allVideos, allMovies, allSingers]);

  const libraryIdSet = useMemo(() => new Set(libraryResolutionMap.keys()), [libraryResolutionMap]);

  const existingMovieIdSet = useMemo(() => {
    const set = new Set();
    for (const m of allMovies || []) {
      if (m?.tmdbId !== undefined && m?.tmdbId !== null) set.add(String(m.tmdbId));
    }
    return set;
  }, [allMovies]);

  const matchedTracks = useMemo(() => {
    if (!activeQuery && !selectedMovie) return [];
    const base = matchAlbumVideosForMovie({
      movie: selectedMovie,
      movieQuery: activeQuery || selectedMovie?.title || '',
      preferredLanguage: language !== 'all' ? language : selectedMovie?.language || '',
      channelVideos,
      youtubeVideos,
      libraryVideos: [],
      libraryIdSet,
      allowedChannelIds: allowedChannelIdSet.size > 0 ? allowedChannelIdSet : null,
      allowPendingResolution: true,
    });
    // Overlay exact resolutions resolved by catalog or Vite yt-dlp middleware
    const upgraded = base.map((track) => {
      const exactRes =
        resolvedResMap[track.youtubeLinkID] || libraryResolutionMap.get(track.youtubeLinkID);
      if (exactRes && track.resolution !== exactRes) {
        // Keep metadata-confirmed 8K/4K if resolver returned a lower label on transient error
        if (
          (track.resolution === '8K' && exactRes !== '8K') ||
          (track.resolution === '4K' && exactRes !== '8K' && exactRes !== '4K')
        ) {
          return track;
        }
        return { ...track, resolution: exactRes, resolutionVerified: true };
      }
      return track;
    });
    // Respect explicit 8K Only / 4K Only filter after resolution upgrades
    if (targetQuality === '8K') return upgraded.filter((t) => t.resolution === '8K');
    if (targetQuality === '4K') return upgraded.filter((t) => t.resolution === '4K');
    return upgraded;
  }, [
    selectedMovie,
    activeQuery,
    language,
    targetQuality,
    channelVideos,
    youtubeVideos,
    libraryIdSet,
    libraryResolutionMap,
    resolvedResMap,
    allowedChannelIdSet,
  ]);

  // Combine explicit 8K/4K results with untagged HD listed-channel uploads,
  // upgrading any video whose real resolution is already known in the catalog or cache.
  const mergeWithHdCandidates = useCallback(
    (taggedVideos = [], rawHdCandidates = [], effQuality = 'ALL') => {
      const seen = new Set();
      const merged = [];

      for (const v of taggedVideos || []) {
        if (!v?.youtubeLinkID || seen.has(v.youtubeLinkID)) continue;
        seen.add(v.youtubeLinkID);
        merged.push(v);
      }

      let upgradedCount = 0;
      let hdAddedCount = 0;

      for (const v of rawHdCandidates || []) {
        if (!v?.youtubeLinkID || seen.has(v.youtubeLinkID)) continue;
        const knownRes =
          resolvedResMap[v.youtubeLinkID] || libraryResolutionMap.get(v.youtubeLinkID);
        if (knownRes === '8K' || knownRes === '4K') {
          if (effQuality === 'ALL' || knownRes === effQuality) {
            seen.add(v.youtubeLinkID);
            merged.push({ ...v, resolution: knownRes, resolutionVerified: true });
            upgradedCount += 1;
          }
          continue;
        }
        // Keep untagged HD songs even without "4K"/"8K" in title;
        // when user explicitly picks "8K Only" or "4K Only", keep only candidates
        // not yet known so the dev middleware can verify them if running.
        if (effQuality === 'ALL' || !knownRes) {
          seen.add(v.youtubeLinkID);
          merged.push({ ...v, resolution: knownRes || 'HD' });
          hdAddedCount += 1;
        }
      }

      return { merged, upgradedCount, hdAddedCount };
    },
    [libraryResolutionMap, resolvedResMap],
  );

  // In Vite dev mode (`npm run dev`), automatically check exact stream resolution
  // via the built-in yt-dlp middleware — no separate `npm run api` needed.
  const resolveExactResolutionsInBackground = useCallback(
    async (tracksToCheck = []) => {
      if (!import.meta.env.DEV) return;
      const ids = Array.from(
        new Set(
          tracksToCheck
            .filter(
              (t) =>
                t?.youtubeLinkID &&
                t.resolution === 'HD' &&
                !resolvedResMap[t.youtubeLinkID] &&
                !libraryResolutionMap.has(t.youtubeLinkID),
            )
            .map((t) => t.youtubeLinkID),
        ),
      ).slice(0, 25);

      if (ids.length === 0) return;

      setVerifyingRes(true);
      try {
        const res = await fetch(VITE_RESOLVE_RES_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ videoIds: ids }),
        });
        if (!res.ok) return;
        const data = await res.json();
        const updates = data?.resolutions || {};
        if (Object.keys(updates).length > 0) {
          writeResolutionCache(updates);
          setResolvedResMap((prev) => ({ ...prev, ...updates }));
          const ultraCount = Object.values(updates).filter(
            (r) => r === '8K' || r === '4K',
          ).length;
          if (ultraCount > 0) {
            setSearchMeta((prev) =>
              prev
                ? { ...prev, verifiedUltraCount: (prev.verifiedUltraCount || 0) + ultraCount }
                : prev,
            );
          }
        }
      } catch {
        // Silent fallback: keep instant HD tracks cleanly
      } finally {
        setVerifyingRes(false);
      }
    },
    [resolvedResMap, libraryResolutionMap],
  );

  const autoSelectTracks = useCallback((tracks) => {
    const next = new Set();
    for (const t of tracks) {
      if (!t.isNonSong && t.isStrongMatch) {
        next.add(t.youtubeLinkID);
      }
    }
    // If nothing qualified as strong match, fall back to any non-nonSong track
    if (next.size === 0) {
      for (const t of tracks) {
        if (!t.isNonSong) next.add(t.youtubeLinkID);
      }
    }
    setSelectedIds(next);
  }, []);

  const searchAndBuild = useCallback(
    async ({
      movieName,
      lang,
      quality,
      forceRefreshYt = false,
      skipYoutube = false,
    } = {}) => {
      const cleanName = String(movieName ?? query).trim();
      if (!cleanName) {
        setError('Enter a movie name to search and build its 4K / 8K album.');
        return;
      }

      const listedChannels = getSavedChannels();
      const effLang = lang ?? language;
      const effQuality = quality ?? targetQuality;
      const langCodeMap = {
        Telugu: 'te',
        Hindi: 'hi',
        Tamil: 'ta',
        Malayalam: 'ml',
        Kannada: 'kn',
      };
      const langCode = langCodeMap[effLang] || '';

      setQuery(cleanName);
      setActiveQuery(cleanName);
      setError('');
      setNotice('');
      setSearchMeta(null);

      let chosenMovie = null;
      let nextYoutubeVideos = [];
      let nextHdCandidates = [];
      let nextAllowedIds = new Set();

      const tmdbPromise = hasTmdbToken()
        ? (async () => {
            setLoadingTmdb(true);
            try {
              const results = await searchMovies(cleanName, { language: langCode });
              setTmdbCandidates(results.slice(0, 8));
              chosenMovie = pickDefaultTmdbCandidate(results, langCode);
              setSelectedMovie(chosenMovie);
              return chosenMovie;
            } catch {
              setTmdbCandidates([]);
              setSelectedMovie(null);
              return null;
            } finally {
              setLoadingTmdb(false);
            }
          })()
        : (async () => {
            setTmdbCandidates([]);
            setSelectedMovie(null);
            return null;
          })();

      const ytPromise =
        !skipYoutube && hasYoutubeApiKey() && listedChannels.length > 0
          ? (async () => {
              setLoadingYt(true);
              try {
                const res = await searchMovieSongs4k8k({
                  movieTitle: cleanName,
                  language: effLang === 'all' ? '' : effLang,
                  quality: effQuality,
                  channels: listedChannels,
                  forceRefresh: forceRefreshYt,
                });
                nextYoutubeVideos = res.videos || [];
                nextHdCandidates = res.hdCandidates || [];
                const ids = Array.isArray(res.resolvedChannelIds) ? res.resolvedChannelIds : [];
                nextAllowedIds = new Set(ids);
                setResolvedChannelIds(ids);
                setYoutubeVideos(nextYoutubeVideos);
                setSearchMeta({
                  fetchedAt: res.fetchedAt || Date.now(),
                  fromCache: Boolean(res.fromCache),
                  totalScanned: res.totalScanned || 0,
                  nonUltraCount: res.nonUltraCount || 0,
                  excludedChannelCount: res.excludedChannelCount || 0,
                  channelCount: res.channelCount || listedChannels.length,
                  searchTerm: res.searchTerm || cleanName,
                  queryCount: res.queryCount || 0,
                  foundCount: nextYoutubeVideos.length,
                  hdCandidateCount: nextHdCandidates.length,
                  quality: effQuality,
                });
                return { videos: nextYoutubeVideos, hdCandidates: nextHdCandidates };
              } catch (err) {
                setError(err?.message || 'YouTube 4K/8K search failed.');
                setYoutubeVideos([]);
                return { videos: [], hdCandidates: [] };
              } finally {
                setLoadingYt(false);
              }
            })()
          : (async () => {
              setYoutubeVideos([]);
              return { videos: [], hdCandidates: [] };
            })();

      const [resolvedMovie, resolvedYtResult] = await Promise.all([tmdbPromise, ytPromise]);
      const resolvedYt = resolvedYtResult?.videos || [];
      const hdCandidates = resolvedYtResult?.hdCandidates || [];
      const effLangName = effLang !== 'all' ? effLang : resolvedMovie?.language || '';

      const { merged: combinedYt, upgradedCount } = mergeWithHdCandidates(
        resolvedYt,
        hdCandidates,
        effQuality,
      );

      if (combinedYt.length !== resolvedYt.length) {
        setYoutubeVideos(combinedYt);
        setSearchMeta((prev) =>
          prev
            ? {
                ...prev,
                foundCount: combinedYt.length,
                upgradedCount,
              }
            : prev,
        );
      }

      const built = matchAlbumVideosForMovie({
        movie: resolvedMovie,
        movieQuery: cleanName,
        preferredLanguage: effLangName,
        channelVideos,
        youtubeVideos: combinedYt,
        libraryVideos: [],
        libraryIdSet,
        allowedChannelIds: nextAllowedIds.size > 0 ? nextAllowedIds : null,
        allowPendingResolution: true,
      });
      autoSelectTracks(built);
      if (!skipYoutube) {
        resolveExactResolutionsInBackground(built);
      }

      if (!skipYoutube && !hasYoutubeApiKey()) {
        setNotice(
          'Showing instant matches from your cached listed channels. Add VITE_YOUTUBE_API_KEY to also search YouTube within your listed channels.',
        );
      } else if (!skipYoutube && listedChannels.length === 0) {
        setError('No listed channels found. Add channels in the Latest tab first.');
      }
    },
    [query, language, targetQuality, channelVideos, libraryIdSet, autoSelectTracks, mergeWithHdCandidates, resolveExactResolutionsInBackground],
  );

  const searchYoutubeForCurrent = useCallback(
    async ({ forceRefresh = false } = {}) => {
      const targetName = selectedMovie?.title || activeQuery || query;
      if (!targetName.trim()) return;
      if (!hasYoutubeApiKey()) {
        setError('Missing VITE_YOUTUBE_API_KEY in .env.local.');
        return;
      }

      const listedChannels = getSavedChannels();
      if (listedChannels.length === 0) {
        setError('No listed channels found. Add channels in the Latest tab first.');
        return;
      }

      const effLang = language !== 'all' ? language : selectedMovie?.language || '';
      setLoadingYt(true);
      setError('');
      setNotice('');
      try {
        const res = await searchMovieSongs4k8k({
          movieTitle: targetName,
          language: effLang,
          quality: targetQuality,
          channels: listedChannels,
          forceRefresh,
        });
        const ytVids = res.videos || [];
        const hdCandidates = res.hdCandidates || [];
        const ids = Array.isArray(res.resolvedChannelIds) ? res.resolvedChannelIds : [];
        const allowedSet = new Set(ids);
        const { merged: combinedYt, upgradedCount } = mergeWithHdCandidates(
          ytVids,
          hdCandidates,
          targetQuality,
        );

        setResolvedChannelIds(ids);
        setYoutubeVideos(combinedYt);
        setSearchMeta({
          fetchedAt: res.fetchedAt || Date.now(),
          fromCache: Boolean(res.fromCache),
          totalScanned: res.totalScanned || 0,
          nonUltraCount: res.nonUltraCount || 0,
          excludedChannelCount: res.excludedChannelCount || 0,
          channelCount: res.channelCount || listedChannels.length,
          searchTerm: res.searchTerm || targetName,
          queryCount: res.queryCount || 0,
          foundCount: combinedYt.length,
          upgradedCount,
          quality: targetQuality,
        });

        const built = matchAlbumVideosForMovie({
          movie: selectedMovie,
          movieQuery: activeQuery || targetName,
          preferredLanguage: effLang,
          channelVideos,
          youtubeVideos: combinedYt,
          libraryVideos: [],
          libraryIdSet,
          allowedChannelIds: allowedSet.size > 0 ? allowedSet : null,
          allowPendingResolution: true,
        });
        autoSelectTracks(built);
        resolveExactResolutionsInBackground(built);
      } catch (err) {
        setError(err?.message || 'YouTube 4K/8K search failed.');
      } finally {
        setLoadingYt(false);
      }
    },
    [selectedMovie, activeQuery, query, language, targetQuality, channelVideos, libraryIdSet, autoSelectTracks, mergeWithHdCandidates, resolveExactResolutionsInBackground],
  );

  const selectTmdbCandidate = useCallback(
    (movie) => {
      setSelectedMovie(movie);
      setNotice('');
      const built = matchAlbumVideosForMovie({
        movie,
        movieQuery: activeQuery || movie?.title || '',
        preferredLanguage: language !== 'all' ? language : movie?.language || '',
        channelVideos,
        youtubeVideos,
        libraryVideos: [],
        libraryIdSet,
        allowedChannelIds: allowedChannelIdSet.size > 0 ? allowedChannelIdSet : null,
        allowPendingResolution: true,
      });
      autoSelectTracks(built);
    },
    [activeQuery, language, channelVideos, youtubeVideos, libraryIdSet, allowedChannelIdSet, autoSelectTracks],
  );

  const loadFromSuggestion = useCallback(
    (movie) => {
      if (!movie) return;
      setError('');
      setNotice(
        `Loaded "${movie.title}" from your listed channels. Click "Search Listed Channels" to find older 8K / 4K uploads.`,
      );
      setQuery(movie.title || '');
      setActiveQuery(movie.title || '');
      setLanguage(movie.language || 'all');
      setTmdbCandidates([movie]);
      setSelectedMovie(movie);
      setYoutubeVideos([]);
      setSearchMeta(null);

      const seededIds = new Set((movie.matchedVideos || []).map((v) => v.youtubeLinkID));
      const built = matchAlbumVideosForMovie({
        movie,
        movieQuery: movie.title || '',
        preferredLanguage: movie.language || '',
        channelVideos: [...channelVideos, ...(movie.matchedVideos || [])],
        youtubeVideos: [],
        libraryVideos: [],
        libraryIdSet,
        allowedChannelIds: allowedChannelIdSet.size > 0 ? allowedChannelIdSet : null,
      });
      if (seededIds.size > 0) {
        setSelectedIds(seededIds);
      } else {
        autoSelectTracks(built);
      }
    },
    [channelVideos, libraryIdSet, allowedChannelIdSet, autoSelectTracks],
  );

  const loadSavedAlbum = useCallback((album) => {
    if (!album?.movie) return;
    setError('');
    setNotice(`Opened saved album "${album.movie.title}".`);
    setQuery(album.movie.title || '');
    setActiveQuery(album.movie.title || '');
    setLanguage(album.movie.language || 'all');
    setTmdbCandidates([album.movie]);
    setSelectedMovie(album.movie);
    setYoutubeVideos(album.movie.videos || []);
    setResolvedChannelIds([]);
    setSearchMeta(null);
    setSelectedIds(new Set((album.movie.videos || []).map((v) => v.youtubeLinkID)));
  }, []);

  const clearBuilder = useCallback(() => {
    setQuery('');
    setActiveQuery('');
    setTmdbCandidates([]);
    setSelectedMovie(null);
    setYoutubeVideos([]);
    setResolvedChannelIds([]);
    setSearchMeta(null);
    setSelectedIds(new Set());
    setError('');
    setNotice('');
  }, []);

  const toggleTrack = useCallback((videoId) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(videoId)) next.delete(videoId);
      else next.add(videoId);
      return next;
    });
  }, []);

  const selectTracksBatch = useCallback((ids) => {
    setSelectedIds(new Set(ids));
  }, []);

  const selectedTracks = useMemo(
    () => matchedTracks.filter((t) => selectedIds.has(t.youtubeLinkID)),
    [matchedTracks, selectedIds],
  );

  const saveAlbumLocally = useCallback(() => {
    const tracks = selectedTracks.length > 0 ? selectedTracks : matchedTracks.filter((t) => !t.isNonSong);
    if (tracks.length === 0) {
      setError('Select at least one 4K or 8K song to save this album.');
      return null;
    }
    const payload = buildMovieAlbumPayload(selectedMovie, tracks, activeQuery || query);
    const entry = {
      ...payload,
      savedAt: Date.now(),
      count8k: tracks.filter((t) => t.resolution === '8K').length,
      count4k: tracks.filter((t) => t.resolution === '4K').length,
    };
    const current = readSavedAlbums().filter((a) => String(a.key) !== String(entry.key));
    const next = [entry, ...current];
    writeSavedAlbums(next);
    setSavedAlbums(next);
    setError('');
    setNotice(`Saved "${entry.movie.title}" (${entry.movie.videos.length} tracks) to your Built Albums.`);
    return entry;
  }, [selectedTracks, matchedTracks, selectedMovie, activeQuery, query]);

  const deleteSavedAlbum = useCallback((key) => {
    const next = readSavedAlbums().filter((a) => String(a.key) !== String(key));
    writeSavedAlbums(next);
    setSavedAlbums(next);
  }, []);

  const saveAlbumToLibrary = useCallback(async () => {
    if (!isLocal) return false;
    const tracks = selectedTracks.length > 0 ? selectedTracks : matchedTracks.filter((t) => !t.isNonSong);
    if (tracks.length === 0) {
      setError('Select at least one 4K or 8K song to save to Movies library.');
      return false;
    }

    setSavingToServer(true);
    setError('');
    setNotice('');

    try {
      let enrichedMovie = selectedMovie;
      if (selectedMovie?.tmdbId && /^\d+$/.test(String(selectedMovie.tmdbId)) && hasTmdbToken()) {
        const details = await getDetails(selectedMovie.tmdbId, 'movie');
        if (details) {
          enrichedMovie = {
            ...selectedMovie,
            title: details.title || selectedMovie.title,
            originalTitle: details.original_title || selectedMovie.originalTitle,
            releaseDate: details.release_date || selectedMovie.releaseDate,
            year: details.release_date
              ? new Date(details.release_date).getFullYear()
              : selectedMovie.year,
            overview: details.overview || selectedMovie.overview,
            genres: Array.isArray(details.genres) ? details.genres.map((g) => g.name) : selectedMovie.genres,
            runtime: details.runtime || selectedMovie.runtime || 0,
            voteAverage: details.vote_average ?? selectedMovie.voteAverage,
            voteCount: details.vote_count ?? selectedMovie.voteCount,
            posterPath: details.poster_path || selectedMovie.posterPath,
            backdropPath: details.backdrop_path || selectedMovie.backdropPath,
          };
        }
      }

      const payload = buildMovieAlbumPayload(enrichedMovie, tracks, activeQuery || query);
      if (language !== 'all' && !payload.movie.language) {
        payload.movie.language = language;
      }

      const res = await fetch(API_SAVE_ALBUM_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `Server returned HTTP ${res.status}`);
      }

      setNotice(
        `Saved "${payload.movie.title}" (${data.videoCount} songs) to movies.json & moviesData.json!`,
      );
      return true;
    } catch (err) {
      setError(
        err?.message ||
          'Could not save to local API server. Make sure `npm run api` is running.',
      );
      return false;
    } finally {
      setSavingToServer(false);
    }
  }, [isLocal, selectedTracks, matchedTracks, selectedMovie, activeQuery, query, language]);

  const buildCurrentPayload = useCallback(() => {
    const tracks = selectedTracks.length > 0 ? selectedTracks : matchedTracks.filter((t) => !t.isNonSong);
    return buildMovieAlbumPayload(selectedMovie, tracks, activeQuery || query);
  }, [selectedTracks, matchedTracks, selectedMovie, activeQuery, query]);

  return {
    query,
    setQuery,
    language,
    setLanguage,
    targetQuality,
    setTargetQuality,
    activeQuery,
    tmdbCandidates,
    selectedMovie,
    matchedTracks,
    selectedIds,
    selectedTracks,
    searchMeta,
    loadingTmdb,
    loadingYt,
    verifyingRes,
    savingToServer,
    error,
    notice,
    savedAlbums,
    hasApiKey: hasYoutubeApiKey(),
    hasTmdb: hasTmdbToken(),
    listedChannelCount,
    existingMovieIdSet,
    searchAndBuild,
    searchYoutubeForCurrent,
    selectTmdbCandidate,
    loadFromSuggestion,
    loadSavedAlbum,
    clearBuilder,
    toggleTrack,
    selectTracksBatch,
    saveAlbumLocally,
    deleteSavedAlbum,
    saveAlbumToLibrary,
    buildCurrentPayload,
  };
}
