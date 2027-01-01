import React, { useCallback, lazy, Suspense } from 'react';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useLibraryData, usePlayerActions } from '../context/LibraryContext';

const MoviesSection = lazy(() => import('../components/movies/MoviesSection'));

export default function MoviesPage() {
  const { moviesData, isLocal } = useLibraryData();
  const { handleVideoSelect } = usePlayerActions();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const searchQuery = searchParams.get('search') || '';

  const handleOpenMovie = useCallback(
    (movie) => {
      if (!movie?.tmdbId) return;
      navigate(`/movies/${movie.tmdbId}`, {
        state: { backTo: `${location.pathname}${location.search}` },
      });
    },
    [navigate, location.pathname, location.search],
  );

  return (
    <>
      <Suspense fallback={<div className="movie-detail__loader">Loading movies...</div>}>
        <MoviesSection
          moviesData={moviesData}
          onVideoSelect={handleVideoSelect}
          onOpenMovie={handleOpenMovie}
          searchQuery={searchQuery}
          isLocal={isLocal}
        />
      </Suspense>
      <Outlet />
    </>
  );
}
