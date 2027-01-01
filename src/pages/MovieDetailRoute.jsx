import React, { useMemo, useCallback, lazy, Suspense } from 'react';
import { Link, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useLibraryData, usePlayerActions } from '../context/LibraryContext';
import { useMovie8kUpgrades } from '../hooks/useMovie8kUpgrades';

const MovieDetail = lazy(() => import('../components/movies/MovieDetail'));

export default function MovieDetailRoute() {
  const { movieId } = useParams();
  const { allMovies, isLocal } = useLibraryData();
  const { handleVideoSelect } = usePlayerActions();
  const { upgrades, dismissMatch } = useMovie8kUpgrades(allMovies, isLocal);
  const navigate = useNavigate();
  const location = useLocation();

  const backTo = location.state?.backTo || '/movies';

  const movie = useMemo(
    () => allMovies.find((m) => String(m.tmdbId) === String(movieId)) || null,
    [allMovies, movieId],
  );

  const movieUpgrades = useMemo(
    () => (movie ? upgrades.byMovieId[movie.tmdbId] || [] : []),
    [movie, upgrades.byMovieId],
  );

  const handleClose = useCallback(() => {
    navigate(backTo);
  }, [navigate, backTo]);

  const handleMovieClick = useCallback(
    (rec) => {
      if (!rec?.tmdbId) return;
      navigate(`/movies/${rec.tmdbId}`, { state: { backTo } });
    },
    [navigate, backTo],
  );

  const handlePersonSelect = useCallback(
    (personId) => {
      if (!personId || !movie?.tmdbId) return;
      navigate(`/movies/${movie.tmdbId}/person/${personId}`, {
        state: { backTo },
      });
    },
    [navigate, movie, backTo],
  );

  const handleMovieVideoSelect = useCallback(
    (video) => {
      if (!movie) return;
      const enrich = (v) => ({
        ...v,
        group: 'Movies',
        category: movie.language || '',
        type: movie.title || '',
      });
      const enrichedVideo = enrich(video);
      const enrichedAlbum = (movie.videos || []).map(enrich);
      handleVideoSelect(enrichedVideo, enrichedAlbum);
    },
    [movie, handleVideoSelect],
  );

  if (!movie) {
    return (
      <div className="movie-detail">
        <div className="not-found-page">
          <span className="not-found-page__code">404</span>
          <h2 className="not-found-page__title">Movie not found</h2>
          <p className="not-found-page__subtitle">
            We couldn&apos;t find a movie matching ID &ldquo;{movieId}&rdquo;.
          </p>
          <div className="not-found-page__actions">
            <Link to="/movies" className="home-hero__btn home-hero__btn--primary">
              Browse Movies
            </Link>
            <Link to="/" className="home-hero__btn home-hero__btn--secondary">
              Go Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <Suspense fallback={null}>
        <MovieDetail
          key={movie.tmdbId}
          movie={movie}
          allMovies={allMovies}
          onClose={handleClose}
          onVideoSelect={handleMovieVideoSelect}
          onMovieClick={handleMovieClick}
          onPersonSelect={handlePersonSelect}
          movieUpgrades={movieUpgrades}
          upgradesBySongId={upgrades.bySongId}
          onDismissUpgrade={dismissMatch}
        />
      </Suspense>
      <Outlet />
    </>
  );
}
