import React, {
  createContext,
  useContext,
  useState,
  useMemo,
  useCallback,
  useRef,
  useEffect,
} from 'react';
import videosData from '../data/videos.json';
import favData from '../data/fav.json';
import tagsData from '../data/tags.json';
import ratingsData from '../data/ratings.json';
import moviesData from '../data/moviesData.json';
import singersData from '../data/singersData.json';
import rawSingersData from '../data/singers.json';
import { mergeSingersData } from '../utils/slugs';

const LibraryDataContext = createContext(null);
const UserLibraryContext = createContext(null);
const PlayerStateContext = createContext(null);
const PlayerActionsContext = createContext(null);

function buildQueue(video, videos) {
  if (!video || !videos) return [];
  const idx = videos.findIndex((v) => v.youtubeLinkID === video.youtubeLinkID);
  if (idx >= 0) {
    return [...videos.slice(idx + 1), ...videos.slice(0, idx)];
  }
  return videos.filter((v) => v.youtubeLinkID !== video.youtubeLinkID);
}

function LibraryDataProvider({ children }) {
  const isLocal =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

  // Parse grouped video data once
  const { allVideos, groups, groupMeta, videoCounts, availableResolutions } = useMemo(() => {
    const grps = Object.keys(videosData.groups || {});
    const meta = {};
    const all = [];
    const resSet = new Set();
    const counts = {
      total: 0,
      groups: {},
      categories: {},
      playlists: {},
    };

    grps.forEach((groupName) => {
      const group = videosData.groups[groupName];
      const catNames = Object.keys(group.categories || {});
      const catMeta = {};
      let groupTotal = 0;

      catNames.forEach((catName) => {
        const catPlaylists = group.categories[catName] || {};
        const playlists = Object.keys(catPlaylists);
        catMeta[catName] = { playlists };
        let catTotal = 0;

        playlists.forEach((plName) => {
          const vids = catPlaylists[plName] || [];
          counts.playlists[`${groupName}::${catName}::${plName}`] = vids.length;
          catTotal += vids.length;
          vids.forEach((v) => {
            all.push(v);
            if (v.resolution) resSet.add(v.resolution);
          });
        });

        counts.categories[`${groupName}::${catName}`] = catTotal;
        groupTotal += catTotal;
      });

      counts.groups[groupName] = groupTotal;
      meta[groupName] = {
        icon: group.icon || '',
        categories: catNames,
        catMeta,
      };
    });

    counts.total = all.length;
    const order = ['8K', '4K', '2K', '1080p', '720p', '480p', '360p'];
    const resolutions = order.filter((r) => resSet.has(r));

    return {
      allVideos: all,
      groups: grps,
      groupMeta: meta,
      videoCounts: counts,
      availableResolutions: resolutions,
    };
  }, []);

  const allMovies = useMemo(() => {
    if (!moviesData?.movies) return [];
    return Object.values(moviesData.movies);
  }, []);

  const allSingers = useMemo(
    () => mergeSingersData(singersData, rawSingersData),
    [],
  );

  // O(1) lookup index across library, movies, and singers
  const videoIndex = useMemo(() => {
    const map = new Map();

    for (const v of allVideos) {
      if (v?.youtubeLinkID && !map.has(v.youtubeLinkID)) {
        map.set(v.youtubeLinkID, { video: v, pool: allVideos });
      }
    }

    for (const movie of allMovies) {
      const movieVideos = movie.videos || [];
      if (movieVideos.length === 0) continue;
      let enrichedPool = null;
      for (const v of movieVideos) {
        if (!v?.youtubeLinkID || map.has(v.youtubeLinkID)) continue;
        if (!enrichedPool) {
          enrichedPool = movieVideos.map((mv) => ({
            ...mv,
            group: 'Movies',
            category: movie.language || '',
            type: movie.title || '',
          }));
        }
        const match = enrichedPool.find((mv) => mv.youtubeLinkID === v.youtubeLinkID);
        if (match) {
          map.set(v.youtubeLinkID, { video: match, pool: enrichedPool });
        }
      }
    }

    for (const singer of allSingers) {
      const normal = (singer.videos || []).map((v) => ({ ...v, isLive: false }));
      const live = (singer.liveVideos || []).map((v) => ({ ...v, isLive: true }));
      const combined = [...normal, ...live];
      if (combined.length === 0) continue;
      let enrichedPool = null;
      for (const v of combined) {
        if (!v?.youtubeLinkID || map.has(v.youtubeLinkID)) continue;
        if (!enrichedPool) {
          enrichedPool = combined.map((sv) => ({
            ...sv,
            group: 'Singers',
            category: singer.category || '',
            type: sv.isLive ? `${singer.name} (Live)` : singer.name || '',
          }));
        }
        const match = enrichedPool.find((sv) => sv.youtubeLinkID === v.youtubeLinkID);
        if (match) {
          map.set(v.youtubeLinkID, { video: match, pool: enrichedPool });
        }
      }
    }

    return map;
  }, [allVideos, allMovies, allSingers]);

  const findVideoById = useCallback(
    (videoId) => {
      if (!videoId) return null;
      return videoIndex.get(videoId) || null;
    },
    [videoIndex],
  );

  const value = useMemo(
    () => ({
      videosData,
      allVideos,
      groups,
      groupMeta,
      availableResolutions,
      videoCounts,
      moviesData,
      allMovies,
      singersData,
      allSingers,
      findVideoById,
      isLocal,
    }),
    [
      allVideos,
      groups,
      groupMeta,
      availableResolutions,
      videoCounts,
      allMovies,
      allSingers,
      findVideoById,
      isLocal,
    ],
  );

  return (
    <LibraryDataContext.Provider value={value}>
      {children}
    </LibraryDataContext.Provider>
  );
}

function UserLibraryProvider({ children }) {
  const { isLocal } = useLibraryData();

  const [favorites, setFavorites] = useState(
    Array.isArray(favData) ? favData : [],
  );

  const [tags, setTags] = useState(
    tagsData && typeof tagsData === 'object' && !Array.isArray(tagsData)
      ? tagsData
      : {},
  );

  const [ratings, setRatings] = useState(
    ratingsData &&
      typeof ratingsData === 'object' &&
      !Array.isArray(ratingsData)
      ? ratingsData
      : {},
  );

  const availableRatings = useMemo(() => {
    const rSet = new Set();
    Object.values(ratings).forEach((r) => {
      if (r > 0) rSet.add(r);
    });
    return Array.from(rSet).sort((a, b) => b - a);
  }, [ratings]);

  const handleToggleFav = useCallback(
    (video) => {
      if (!isLocal) return;
      const videoId = video.youtubeLinkID;

      setFavorites((prev) =>
        prev.includes(videoId)
          ? prev.filter((id) => id !== videoId)
          : [...prev, videoId],
      );

      fetch('http://localhost:3001/api/fav', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId }),
      })
        .then((res) => res.json())
        .then((data) => setFavorites(Array.isArray(data) ? data : []))
        .catch(console.error);
    },
    [isLocal],
  );

  const handleToggleTag = useCallback(
    (tag, videoId) => {
      if (!isLocal) return;
      const tagKey = tag.trim().toLowerCase();
      if (!tagKey) return;

      setTags((prev) => {
        const updated = { ...prev };
        if (!updated[tagKey]) updated[tagKey] = [];
        if (videoId) {
          if (updated[tagKey].includes(videoId)) {
            updated[tagKey] = updated[tagKey].filter((id) => id !== videoId);
          } else {
            updated[tagKey] = [...updated[tagKey], videoId];
          }
        }
        return updated;
      });

      fetch('http://localhost:3001/api/tags', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tag: tagKey, videoId }),
      })
        .then((res) => res.json())
        .then((data) => {
          if (data && typeof data === 'object' && !data.error) setTags(data);
        })
        .catch(console.error);
    },
    [isLocal],
  );

  const handleSetRating = useCallback(
    (videoId, rating) => {
      if (!isLocal) return;

      setRatings((prev) => {
        const updated = { ...prev };
        if (rating === null || rating === 0) {
          delete updated[videoId];
        } else {
          updated[videoId] = rating;
        }
        return updated;
      });

      fetch('http://localhost:3001/api/ratings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoId, rating }),
      })
        .then((res) => res.json())
        .then((data) => {
          if (data && typeof data === 'object' && !data.error) setRatings(data);
        })
        .catch(console.error);
    },
    [isLocal],
  );

  const value = useMemo(
    () => ({
      favorites,
      handleToggleFav,
      tags,
      handleToggleTag,
      ratings,
      handleSetRating,
      availableRatings,
    }),
    [
      favorites,
      handleToggleFav,
      tags,
      handleToggleTag,
      ratings,
      handleSetRating,
      availableRatings,
    ],
  );

  return (
    <UserLibraryContext.Provider value={value}>
      {children}
    </UserLibraryContext.Provider>
  );
}

function PlayerProvider({ children }) {
  const { allVideos } = useLibraryData();

  const [selectedVideo, setSelectedVideo] = useState(null);
  const [isMiniPlayer, setIsMiniPlayer] = useState(false);
  const [queue, setQueue] = useState([]);
  const [autoplay, setAutoplay] = useState(true);
  const [showAdvancedSearch, setShowAdvancedSearch] = useState(false);

  const currentPoolRef = useRef(null);
  const queueRef = useRef(queue);
  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  const handleVideoSelect = useCallback(
    (video, customPool) => {
      setSelectedVideo(video);
      let nextPool = customPool;
      const existingPool = currentPoolRef.current;
      if (!customPool && existingPool) {
        const isFromCurrentPool = existingPool.some(
          (v) => v.youtubeLinkID === video.youtubeLinkID,
        );
        nextPool = isFromCurrentPool ? existingPool : null;
      } else if (!customPool) {
        nextPool = null;
      }
      currentPoolRef.current = nextPool;
      setQueue(buildQueue(video, nextPool || allVideos));
    },
    [allVideos],
  );

  const handleClosePlayer = useCallback(() => {
    setSelectedVideo(null);
    currentPoolRef.current = null;
    setIsMiniPlayer(false);
    setQueue([]);
  }, []);

  const handleAdvance = useCallback(() => {
    const currentQueue = queueRef.current;
    if (currentQueue.length === 0) return;
    const nextVideo = currentQueue[0];
    const remainingQueue = currentQueue.slice(1);
    const poolToUse = currentPoolRef.current || allVideos;
    const usedIds = new Set([
      nextVideo.youtubeLinkID,
      ...remainingQueue.map((q) => q.youtubeLinkID),
    ]);
    const newRelated = poolToUse
      .filter((v) => !usedIds.has(v.youtubeLinkID))
      .slice(0, 5);
    setSelectedVideo(nextVideo);
    setQueue([...remainingQueue, ...newRelated].slice(0, 15));
  }, [allVideos]);

  const handleQueueReorder = useCallback((newQueue) => {
    setQueue(newQueue);
  }, []);

  const handleQueueRemove = useCallback((idx) => {
    setQueue((prev) => prev.filter((_, i) => i !== idx));
  }, []);

  const handleToggleAutoplay = useCallback(() => {
    setAutoplay((prev) => !prev);
  }, []);

  const actionsValue = useMemo(
    () => ({
      setIsMiniPlayer,
      handleVideoSelect,
      handleClosePlayer,
      handleAdvance,
      handleQueueReorder,
      handleQueueRemove,
      handleToggleAutoplay,
      setShowAdvancedSearch,
    }),
    [
      handleVideoSelect,
      handleClosePlayer,
      handleAdvance,
      handleQueueReorder,
      handleQueueRemove,
      handleToggleAutoplay,
    ],
  );

  const stateValue = useMemo(
    () => ({
      selectedVideo,
      isMiniPlayer,
      queue,
      autoplay,
      showAdvancedSearch,
    }),
    [selectedVideo, isMiniPlayer, queue, autoplay, showAdvancedSearch],
  );

  return (
    <PlayerActionsContext.Provider value={actionsValue}>
      <PlayerStateContext.Provider value={stateValue}>
        {children}
      </PlayerStateContext.Provider>
    </PlayerActionsContext.Provider>
  );
}

export function LibraryProvider({ children }) {
  return (
    <LibraryDataProvider>
      <UserLibraryProvider>
        <PlayerProvider>{children}</PlayerProvider>
      </UserLibraryProvider>
    </LibraryDataProvider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLibraryData() {
  const ctx = useContext(LibraryDataContext);
  if (!ctx) {
    throw new Error('useLibraryData must be used within a LibraryProvider');
  }
  return ctx;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useUserLibrary() {
  const ctx = useContext(UserLibraryContext);
  if (!ctx) {
    throw new Error('useUserLibrary must be used within a LibraryProvider');
  }
  return ctx;
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePlayerState() {
  const ctx = useContext(PlayerStateContext);
  if (!ctx) {
    throw new Error('usePlayerState must be used within a LibraryProvider');
  }
  return ctx;
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePlayerActions() {
  const ctx = useContext(PlayerActionsContext);
  if (!ctx) {
    throw new Error('usePlayerActions must be used within a LibraryProvider');
  }
  return ctx;
}

// Backwards-compatible combined hook
// eslint-disable-next-line react-refresh/only-export-components
export function useLibrary() {
  const data = useLibraryData();
  const user = useUserLibrary();
  const playerState = usePlayerState();
  const playerActions = usePlayerActions();

  return useMemo(
    () => ({ ...data, ...user, ...playerState, ...playerActions }),
    [data, user, playerState, playerActions],
  );
}
