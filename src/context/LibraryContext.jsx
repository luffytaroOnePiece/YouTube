import React, {
  createContext,
  useContext,
  useState,
  useMemo,
  useCallback,
} from 'react';
import videosData from '../data/videos.json';
import favData from '../data/fav.json';
import tagsData from '../data/tags.json';
import ratingsData from '../data/ratings.json';
import moviesData from '../data/moviesData.json';
import singersData from '../data/singersData.json';
import rawSingersData from '../data/singers.json';
import { mergeSingersData } from '../utils/slugs';

const LibraryContext = createContext(null);

export function LibraryProvider({ children }) {
  const isLocal =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1';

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

  // Player / Queue state — lives above routes so mini-player persists during navigation
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [isMiniPlayer, setIsMiniPlayer] = useState(false);
  const [queue, setQueue] = useState([]);
  const [autoplay, setAutoplay] = useState(true);
  const [currentPool, setCurrentPool] = useState(null);
  const [showAdvancedSearch, setShowAdvancedSearch] = useState(false);

  // Parse grouped video data
  const { allVideos, groups, groupMeta } = useMemo(() => {
    const grps = Object.keys(videosData.groups || {});
    const meta = {};
    const all = [];

    grps.forEach((groupName) => {
      const group = videosData.groups[groupName];
      const catNames = Object.keys(group.categories || {});
      const catMeta = {};

      catNames.forEach((catName) => {
        const playlists = Object.keys(group.categories[catName] || {});
        catMeta[catName] = { playlists };

        playlists.forEach((plName) => {
          const vids = group.categories[catName][plName] || [];
          vids.forEach((v) => all.push(v));
        });
      });

      meta[groupName] = {
        icon: group.icon || '',
        categories: catNames,
        catMeta,
      };
    });

    return { allVideos: all, groups: grps, groupMeta: meta };
  }, []);

  const allMovies = useMemo(() => {
    if (!moviesData?.movies) return [];
    return Object.values(moviesData.movies);
  }, []);

  const allSingers = useMemo(
    () => mergeSingersData(singersData, rawSingersData),
    [],
  );

  // Lookup any video by YouTube ID across library, movies, and singers
  const findVideoById = useCallback(
    (videoId) => {
      if (!videoId) return null;
      const libraryMatch = allVideos.find((v) => v.youtubeLinkID === videoId);
      if (libraryMatch) return { video: libraryMatch, pool: allVideos };

      for (const movie of allMovies) {
        const match = (movie.videos || []).find((v) => v.youtubeLinkID === videoId);
        if (match) {
          const enrich = (v) => ({
            ...v,
            group: 'Movies',
            category: movie.language || '',
            type: movie.title || '',
          });
          return {
            video: enrich(match),
            pool: (movie.videos || []).map(enrich),
          };
        }
      }

      for (const singer of allSingers) {
        const normal = (singer.videos || []).map((v) => ({ ...v, isLive: false }));
        const live = (singer.liveVideos || []).map((v) => ({ ...v, isLive: true }));
        const combined = [...normal, ...live];
        const match = combined.find((v) => v.youtubeLinkID === videoId);
        if (match) {
          const enrich = (v) => ({
            ...v,
            group: 'Singers',
            category: singer.category || '',
            type: v.isLive ? `${singer.name} (Live)` : singer.name || '',
          });
          return {
            video: enrich(match),
            pool: combined.map(enrich),
          };
        }
      }

      return null;
    },
    [allVideos, allMovies, allSingers],
  );

  const availableResolutions = useMemo(() => {
    const resSet = new Set();
    allVideos.forEach((v) => {
      if (v.resolution) resSet.add(v.resolution);
    });
    const order = ['8K', '4K', '2K', '1080p', '720p', '480p', '360p'];
    return order.filter((r) => resSet.has(r));
  }, [allVideos]);

  const availableRatings = useMemo(() => {
    const rSet = new Set();
    Object.values(ratings).forEach((r) => {
      if (r > 0) rSet.add(r);
    });
    return Array.from(rSet).sort((a, b) => b - a);
  }, [ratings]);

  const videoCounts = useMemo(() => {
    const counts = {
      total: allVideos.length,
      groups: {},
      categories: {},
      playlists: {},
    };

    groups.forEach((groupName) => {
      let groupTotal = 0;
      const group = videosData.groups[groupName];

      Object.entries(group.categories || {}).forEach(([catName, catPlaylists]) => {
        let catTotal = 0;

        Object.entries(catPlaylists || {}).forEach(([plName, vids]) => {
          counts.playlists[`${groupName}::${catName}::${plName}`] = vids.length;
          catTotal += vids.length;
        });

        counts.categories[`${groupName}::${catName}`] = catTotal;
        groupTotal += catTotal;
      });

      counts.groups[groupName] = groupTotal;
    });

    return counts;
  }, [allVideos, groups]);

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

  const buildQueue = useCallback((video, videos) => {
    if (!video || !videos) return [];
    const idx = videos.findIndex((v) => v.youtubeLinkID === video.youtubeLinkID);
    if (idx >= 0) {
      return [...videos.slice(idx + 1), ...videos.slice(0, idx)];
    }
    return videos.filter((v) => v.youtubeLinkID !== video.youtubeLinkID);
  }, []);

  const handleVideoSelect = useCallback(
    (video, customPool) => {
      setSelectedVideo(video);
      let nextPool = customPool;
      if (!customPool && currentPool) {
        const isFromCurrentPool = currentPool.some(
          (v) => v.youtubeLinkID === video.youtubeLinkID,
        );
        nextPool = isFromCurrentPool ? currentPool : null;
      } else if (!customPool) {
        nextPool = null;
      }
      setCurrentPool(nextPool);
      setQueue(buildQueue(video, nextPool || allVideos));
    },
    [allVideos, buildQueue, currentPool],
  );

  const handleClosePlayer = useCallback(() => {
    setSelectedVideo(null);
    setCurrentPool(null);
    setIsMiniPlayer(false);
    setQueue([]);
  }, []);

  const handleAdvance = useCallback(() => {
    if (queue.length === 0) return;
    const nextVideo = queue[0];
    const remainingQueue = queue.slice(1);
    const poolToUse = currentPool || allVideos;
    const usedIds = new Set([
      nextVideo.youtubeLinkID,
      ...remainingQueue.map((q) => q.youtubeLinkID),
    ]);
    const newRelated = poolToUse
      .filter((v) => !usedIds.has(v.youtubeLinkID))
      .slice(0, 5);
    setSelectedVideo(nextVideo);
    setQueue([...remainingQueue, ...newRelated].slice(0, 15));
  }, [queue, currentPool, allVideos]);

  const handleQueueReorder = useCallback((newQueue) => {
    setQueue(newQueue);
  }, []);

  const handleQueueRemove = useCallback((idx) => {
    setQueue((prev) => prev.filter((_, i) => i !== idx));
  }, []);

  const handleToggleAutoplay = useCallback(() => {
    setAutoplay((prev) => !prev);
  }, []);

  const value = useMemo(
    () => ({
      videosData,
      allVideos,
      groups,
      groupMeta,
      availableResolutions,
      availableRatings,
      videoCounts,
      moviesData,
      allMovies,
      singersData,
      allSingers,
      findVideoById,
      isLocal,
      favorites,
      handleToggleFav,
      tags,
      handleToggleTag,
      ratings,
      handleSetRating,
      selectedVideo,
      isMiniPlayer,
      setIsMiniPlayer,
      queue,
      autoplay,
      handleVideoSelect,
      handleClosePlayer,
      handleAdvance,
      handleQueueReorder,
      handleQueueRemove,
      handleToggleAutoplay,
      showAdvancedSearch,
      setShowAdvancedSearch,
    }),
    [
      allVideos,
      groups,
      groupMeta,
      availableResolutions,
      availableRatings,
      videoCounts,
      allMovies,
      allSingers,
      findVideoById,
      isLocal,
      favorites,
      handleToggleFav,
      tags,
      handleToggleTag,
      ratings,
      handleSetRating,
      selectedVideo,
      isMiniPlayer,
      queue,
      autoplay,
      handleVideoSelect,
      handleClosePlayer,
      handleAdvance,
      handleQueueReorder,
      handleQueueRemove,
      handleToggleAutoplay,
      showAdvancedSearch,
    ],
  );

  return (
    <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLibrary() {
  const ctx = useContext(LibraryContext);
  if (!ctx) {
    throw new Error('useLibrary must be used within a LibraryProvider');
  }
  return ctx;
}
