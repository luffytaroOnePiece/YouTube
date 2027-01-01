import React, { useEffect, useMemo, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLibraryData, usePlayerActions } from '../context/LibraryContext';
import HomeRoute from './HomeRoute';

export default function WatchRoute() {
  const { videoId } = useParams();
  const { findVideoById } = useLibraryData();
  const { handleVideoSelect } = usePlayerActions();
  const openedIdRef = useRef(null);

  const match = useMemo(() => findVideoById(videoId), [findVideoById, videoId]);

  useEffect(() => {
    if (match?.video && openedIdRef.current !== videoId) {
      openedIdRef.current = videoId;
      handleVideoSelect(match.video, match.pool);
    }
  }, [match, videoId, handleVideoSelect]);

  if (!match) {
    return (
      <main className="not-found-page">
        <span className="not-found-page__code">404</span>
        <h2 className="not-found-page__title">Video not found</h2>
        <p className="not-found-page__subtitle">
          No video with ID &ldquo;{videoId}&rdquo; exists in this library.
        </p>
        <div className="not-found-page__actions">
          <Link to="/videos" className="home-hero__btn home-hero__btn--primary">
            Browse All Videos
          </Link>
          <Link to="/" className="home-hero__btn home-hero__btn--secondary">
            Go Home
          </Link>
        </div>
      </main>
    );
  }

  return <HomeRoute />;
}
