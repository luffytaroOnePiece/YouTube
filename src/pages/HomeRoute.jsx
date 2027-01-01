import React, { useCallback } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import HomePage from '../components/home/HomePage';
import { useLibraryData, useUserLibrary, usePlayerActions } from '../context/LibraryContext';
import { FILTER_PARAM_KEYS, buildFilterSearchString } from '../hooks/useVideoFilters';
import { getSingerSlug } from '../utils/slugs';

export default function HomeRoute() {
  const { allVideos, moviesData, singersData, isLocal } = useLibraryData();
  const {
    favorites,
    ratings,
    tags,
    handleToggleFav,
    handleToggleTag,
    handleSetRating,
  } = useUserLibrary();
  const { handleVideoSelect } = usePlayerActions();

  const navigate = useNavigate();
  const location = useLocation();

  const handleOpenMovies = useCallback(() => {
    navigate('/movies');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [navigate]);

  const handleOpenSingers = useCallback(() => {
    navigate('/singers');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [navigate]);

  const handleQuickAccess = useCallback(
    (group, category, resolution) => {
      const qs = buildFilterSearchString({ group, category, playlist: 'All', resolution });
      navigate(`/videos${qs}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [navigate],
  );

  const handleResolutionSelect = useCallback(
    (resolution) => {
      const qs = buildFilterSearchString({ resolution });
      navigate(`/videos${qs}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [navigate],
  );

  const handleTagSelect = useCallback(
    (tag) => {
      navigate(`/tags/${encodeURIComponent(tag)}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [navigate],
  );

  const handleBrowseAll = useCallback(() => {
    navigate('/videos');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [navigate]);

  const handleOpenMovie = useCallback(
    (movie) => {
      if (!movie?.tmdbId) return;
      navigate(`/movies/${movie.tmdbId}`, { state: { backTo: '/' } });
    },
    [navigate],
  );

  const handleOpenSinger = useCallback(
    (singer) => {
      const slug = getSingerSlug(singer);
      if (!slug) return;
      navigate(`/singers/${encodeURIComponent(slug)}`, { state: { backTo: '/' } });
    },
    [navigate],
  );

  // Redirect legacy single-URL filter links (e.g. /?group=Singers&search=Arijit) to /videos
  if (location.search) {
    const params = new URLSearchParams(location.search);
    const hasLegacyFilter = FILTER_PARAM_KEYS.some((key) => params.has(key));
    if (hasLegacyFilter) {
      return <Navigate to={`/videos${location.search}`} replace />;
    }
  }

  return (
    <HomePage
      allVideos={allVideos}
      moviesData={moviesData}
      singersData={singersData}
      favorites={favorites}
      ratings={ratings}
      tags={tags}
      isLocal={isLocal}
      onVideoSelect={handleVideoSelect}
      onToggleFav={handleToggleFav}
      onToggleTag={handleToggleTag}
      onSetRating={handleSetRating}
      onOpenMovies={handleOpenMovies}
      onOpenSingers={handleOpenSingers}
      onOpenMovie={handleOpenMovie}
      onOpenSinger={handleOpenSinger}
      onQuickAccess={handleQuickAccess}
      onResolutionSelect={handleResolutionSelect}
      onTagSelect={handleTagSelect}
      onBrowseAll={handleBrowseAll}
    />
  );
}
