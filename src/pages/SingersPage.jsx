import React, { useCallback, lazy, Suspense } from 'react';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useLibraryData, usePlayerActions } from '../context/LibraryContext';
import { getSingerSlug } from '../utils/slugs';

const SingersSection = lazy(() => import('../components/singers/SingersSection'));

export default function SingersPage() {
  const { singersData } = useLibraryData();
  const { handleVideoSelect } = usePlayerActions();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const searchQuery = searchParams.get('search') || '';

  const handleOpenSinger = useCallback(
    (singer) => {
      const slug = getSingerSlug(singer);
      if (!slug) return;
      navigate(`/singers/${encodeURIComponent(slug)}`, {
        state: { backTo: `${location.pathname}${location.search}` },
      });
    },
    [navigate, location.pathname, location.search],
  );

  return (
    <>
      <Suspense fallback={<div className="movie-detail__loader">Loading singers...</div>}>
        <SingersSection
          singersData={singersData}
          onVideoSelect={handleVideoSelect}
          onOpenSinger={handleOpenSinger}
          searchQuery={searchQuery}
        />
      </Suspense>
      <Outlet />
    </>
  );
}
