import React, { useState, useMemo, useCallback, useDeferredValue } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import FilterBar from '../components/FilterBar';
import VideoGrid from '../components/VideoGrid';
import { useLibraryData, useUserLibrary, usePlayerActions } from '../context/LibraryContext';
import { useVideoFilters, INITIAL_VIDEO_FILTERS } from '../hooks/useVideoFilters';
import { filterVideosBySearch } from '../utils/videoFilters';

// Seeded PRNG for stable shuffling
function pseudoRandom(seed) {
  let value = seed;
  return function () {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

export default function VideosPage({ mode = 'all' }) {
  const {
    videosData,
    allVideos,
    groups,
    groupMeta,
    availableResolutions,
    videoCounts,
    isLocal,
  } = useLibraryData();
  const {
    favorites,
    handleToggleFav,
    tags,
    handleToggleTag,
    ratings,
    handleSetRating,
  } = useUserLibrary();
  const { handleVideoSelect } = usePlayerActions();

  const navigate = useNavigate();
  const { tagName } = useParams();
  const activeTag = mode === 'tag' && tagName ? decodeURIComponent(tagName) : null;
  const isFavoritesMode = mode === 'favorites';

  const [filters, setFilters] = useVideoFilters();
  const {
    group: activeGroup,
    category: activeCategory,
    playlist: activePlaylist,
    resolution: activeResolution,
    search: searchQuery,
    sort: activeSort,
  } = filters;
  const deferredSearchQuery = useDeferredValue(searchQuery);

  const [gridColumns, setGridColumns] = useState(3);
  const [shuffleActive, setShuffleActive] = useState(false);
  const [shuffleSeed, setShuffleSeed] = useState(1);

  const activeCategories = useMemo(() => {
    if (activeGroup === 'All') return [];
    return groupMeta[activeGroup]?.categories || [];
  }, [activeGroup, groupMeta]);

  const activePlaylists = useMemo(() => {
    if (activeGroup === 'All' || activeCategory === 'All') return [];
    return groupMeta[activeGroup]?.catMeta?.[activeCategory]?.playlists || [];
  }, [activeGroup, activeCategory, groupMeta]);

  const favoritesSet = useMemo(() => new Set(favorites), [favorites]);

  const filteredVideos = useMemo(() => {
    let videos;

    if (activeTag) {
      const tagIds = tags[activeTag];
      if (Array.isArray(tagIds) && tagIds.length > 0) {
        const tagIdSet = new Set(tagIds);
        videos = allVideos.filter((v) => tagIdSet.has(v.youtubeLinkID));
      } else {
        videos = [];
      }
    } else if (activeGroup === 'All' || !videosData.groups[activeGroup]) {
      videos = allVideos;
    } else {
      const group = videosData.groups[activeGroup];

      if (activeCategory === 'All') {
        videos = [];
        Object.values(group.categories || {}).forEach((cat) => {
          Object.values(cat || {}).forEach((vids) => {
            vids.forEach((v) => videos.push(v));
          });
        });
      } else if (activePlaylist === 'All') {
        videos = [];
        const cat = group.categories[activeCategory] || {};
        Object.values(cat).forEach((vids) => {
          vids.forEach((v) => videos.push(v));
        });
      } else {
        videos = group.categories?.[activeCategory]?.[activePlaylist] || [];
      }
    }

    if (isFavoritesMode) {
      videos = videos.filter((v) => favoritesSet.has(v.youtubeLinkID));
    }

    videos = filterVideosBySearch(videos, deferredSearchQuery, ratings);

    if (activeResolution !== 'All') {
      videos = videos.filter((v) => v.resolution === activeResolution);
    }

    if (shuffleActive) {
      const rng = pseudoRandom(shuffleSeed);
      const shuffled = [...videos];
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      return shuffled;
    }

    if (activeSort === 'Highest Rated') {
      const sorted = [...videos];
      sorted.sort((a, b) => (ratings[b.youtubeLinkID] || 0) - (ratings[a.youtubeLinkID] || 0));
      return sorted;
    }
    if (activeSort === 'Lowest Rated') {
      const sorted = [...videos];
      sorted.sort((a, b) => (ratings[a.youtubeLinkID] || 0) - (ratings[b.youtubeLinkID] || 0));
      return sorted;
    }
    if (activeSort === 'Newest First' || activeSort === 'Oldest First') {
      const dir = activeSort === 'Newest First' ? -1 : 1;
      return videos
        .map((v) => ({ v, ts: v.date ? Date.parse(v.date) || 0 : 0 }))
        .sort((a, b) => (a.ts - b.ts) * dir)
        .map((item) => item.v);
    }

    return [...videos];
  }, [
    activeTag,
    tags,
    videosData,
    activeGroup,
    activeCategory,
    activePlaylist,
    activeResolution,
    activeSort,
    deferredSearchQuery,
    allVideos,
    shuffleActive,
    shuffleSeed,
    isFavoritesMode,
    favoritesSet,
    ratings,
  ]);

  const hasActiveFilters =
    activeGroup !== 'All' ||
    activeResolution !== 'All' ||
    activeSort !== 'Newest First' ||
    Boolean(searchQuery.trim()) ||
    isFavoritesMode ||
    activeTag !== null ||
    shuffleActive;

  const handleGroupChange = useCallback(
    (group) => {
      setFilters({ group, category: 'All', playlist: 'All' });
    },
    [setFilters],
  );

  const handleCategoryChange = useCallback(
    (category) => {
      setFilters({ category, playlist: 'All' });
    },
    [setFilters],
  );

  const handleReset = useCallback(() => {
    setShuffleActive(false);
    if (mode !== 'all') {
      navigate('/videos');
    } else {
      setFilters(INITIAL_VIDEO_FILTERS);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [mode, navigate, setFilters]);

  const handleToggleShuffle = useCallback(() => {
    setShuffleActive((prev) => {
      if (!prev) setShuffleSeed(Date.now());
      return !prev;
    });
  }, []);

  const handleToggleFavoritesMode = useCallback(() => {
    navigate(isFavoritesMode ? '/videos' : '/favorites');
  }, [isFavoritesMode, navigate]);

  const handleSelectVideo = useCallback(
    (video) => handleVideoSelect(video, filteredVideos),
    [handleVideoSelect, filteredVideos],
  );

  const pageTitle = activeTag
    ? `Tag: ${activeTag}`
    : isFavoritesMode
      ? 'Favorites'
      : searchQuery.trim()
        ? `Search: "${searchQuery.trim()}"`
        : activeGroup !== 'All'
          ? `${activeGroup}${activeCategory !== 'All' ? ` › ${activeCategory}` : ''}${activePlaylist !== 'All' ? ` › ${activePlaylist}` : ''}`
          : activeResolution !== 'All'
            ? `${activeResolution} Videos`
            : activeSort === 'Highest Rated'
              ? 'Highest Rated'
              : shuffleActive
                ? 'Shuffled Library'
                : 'All Videos';

  return (
    <>
      <div className="sticky-nav">
        <FilterBar
          groups={groups}
          groupMeta={groupMeta}
          activeGroup={activeGroup}
          onGroupChange={handleGroupChange}
          categories={activeCategories}
          activeCategory={activeCategory}
          onCategoryChange={handleCategoryChange}
          playlists={activePlaylists}
          activePlaylist={activePlaylist}
          onPlaylistChange={(playlist) => setFilters({ playlist })}
          availableResolutions={availableResolutions}
          activeResolution={activeResolution}
          onResolutionChange={(resolution) => setFilters({ resolution })}
          activeSort={activeSort}
          onSortChange={(sort) => setFilters({ sort })}
          searchQuery={searchQuery}
          onSearchChange={(search) => setFilters({ search }, { replace: true })}
          videoCounts={videoCounts}
          gridColumns={gridColumns}
          onGridColumnsChange={setGridColumns}
          hasActiveFilters={hasActiveFilters}
          onReset={handleReset}
          shuffleActive={shuffleActive}
          onToggleShuffle={handleToggleShuffle}
          onQuickAccess={(group, category, resolution) => {
            if (mode !== 'all') {
              const params = new URLSearchParams();
              if (group !== 'All') params.set('group', group);
              if (category !== 'All') params.set('category', category);
              if (resolution !== 'All') params.set('resolution', resolution);
              const qs = params.toString();
              navigate(qs ? `/videos?${qs}` : '/videos');
            } else {
              setFilters({ group, category, playlist: 'All', resolution });
            }
          }}
          isLocal={isLocal}
          isFavoritesMode={isFavoritesMode}
          onToggleFavoritesMode={handleToggleFavoritesMode}
          showSortControl
        />
      </div>

      <section className="browse-section">
        <div className="browse-section__bar">
          <Link to="/" className="browse-section__back">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <polyline points="15 18 9 12 15 6" />
            </svg>
            Home
          </Link>
          <div className="browse-section__title-wrap">
            <h2 className="browse-section__title">{pageTitle}</h2>
            <span className="browse-section__count">
              {filteredVideos.length} {filteredVideos.length === 1 ? 'video' : 'videos'}
            </span>
          </div>
        </div>

        <VideoGrid
          videos={filteredVideos}
          onVideoSelect={handleSelectVideo}
          gridColumns={gridColumns}
          isLocal={isLocal}
          favorites={favorites}
          onToggleFav={handleToggleFav}
          tags={tags}
          onToggleTag={handleToggleTag}
          ratings={ratings}
          onSetRating={handleSetRating}
        />
      </section>
    </>
  );
}
