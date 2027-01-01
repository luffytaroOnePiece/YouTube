import React, { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLibraryData, usePlayerActions } from '../context/LibraryContext';

const LatestSection = lazy(() => import('../components/latest/LatestSection'));

export default function LatestPage() {
  const { allVideos, allMovies, allSingers, isLocal } = useLibraryData();
  const { handleVideoSelect } = usePlayerActions();
  const [searchParams] = useSearchParams();
  const searchQuery = searchParams.get('search') || '';

  return (
    <Suspense fallback={<div className="movie-detail__loader">Loading latest 8K &amp; 4K releases...</div>}>
      <LatestSection
        allVideos={allVideos}
        allMovies={allMovies}
        allSingers={allSingers}
        isLocal={isLocal}
        onVideoSelect={handleVideoSelect}
        initialSearch={searchQuery}
      />
    </Suspense>
  );
}
