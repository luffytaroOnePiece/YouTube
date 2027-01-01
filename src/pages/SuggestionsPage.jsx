import React, { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLibraryData, usePlayerActions } from '../context/LibraryContext';

const SmartMoviesSection = lazy(() => import('../components/suggestions/SmartMoviesSection'));

export default function SuggestionsPage() {
  const { allVideos, allMovies, allSingers, isLocal } = useLibraryData();
  const { handleVideoSelect } = usePlayerActions();
  const [searchParams] = useSearchParams();
  const searchQuery = searchParams.get('search') || '';

  return (
    <Suspense fallback={<div className="movie-detail__loader">Loading smart movie suggestions...</div>}>
      <SmartMoviesSection
        allVideos={allVideos}
        allMovies={allMovies}
        allSingers={allSingers}
        isLocal={isLocal}
        onVideoSelect={handleVideoSelect}
        searchQuery={searchQuery}
      />
    </Suspense>
  );
}
