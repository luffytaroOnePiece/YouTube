import React, { useCallback, lazy, Suspense } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useLibraryData } from '../context/LibraryContext';

const PersonDetail = lazy(() => import('../components/movies/PersonDetail'));

export default function PersonDetailRoute() {
  const { movieId, personId } = useParams();
  const { allMovies } = useLibraryData();
  const navigate = useNavigate();
  const location = useLocation();

  const handleClose = useCallback(() => {
    navigate(`/movies/${movieId}`, {
      state: location.state?.backTo ? { backTo: location.state.backTo } : undefined,
    });
  }, [navigate, movieId, location.state]);

  return (
    <Suspense fallback={null}>
      <PersonDetail
        personId={personId}
        onClose={handleClose}
        moviesData={{ movies: allMovies }}
      />
    </Suspense>
  );
}
