import React, { useCallback, lazy, Suspense } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { usePlayerActions } from '../context/LibraryContext';
import HomeRoute from './HomeRoute';

const ScriptsPage = lazy(() => import('../components/ScriptsPage'));

export default function ScriptsRoute() {
  const { handleVideoSelect } = usePlayerActions();
  const navigate = useNavigate();
  const location = useLocation();
  const backTo = location.state?.backTo || '/';

  const handleClose = useCallback(() => {
    navigate(backTo);
  }, [navigate, backTo]);

  return (
    <>
      <HomeRoute />
      <Suspense fallback={null}>
        <ScriptsPage onClose={handleClose} onVideoSelect={handleVideoSelect} />
      </Suspense>
    </>
  );
}
