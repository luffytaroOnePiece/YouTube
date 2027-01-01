import React, { useMemo, useCallback, lazy, Suspense } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useLibraryData, usePlayerActions } from '../context/LibraryContext';
import { getSingerSlug, matchesSingerSlug } from '../utils/slugs';

const SingerDetail = lazy(() => import('../components/singers/SingerDetail'));

export default function SingerDetailRoute() {
  const { singerId } = useParams();
  const { allSingers } = useLibraryData();
  const { handleVideoSelect } = usePlayerActions();
  const navigate = useNavigate();
  const location = useLocation();

  const backTo = location.state?.backTo || '/singers';

  const singer = useMemo(
    () => allSingers.find((s) => matchesSingerSlug(s, singerId)) || null,
    [allSingers, singerId],
  );

  const handleClose = useCallback(() => {
    navigate(backTo);
  }, [navigate, backTo]);

  const handleSingerClick = useCallback(
    (rec) => {
      const slug = getSingerSlug(rec);
      if (!slug) return;
      navigate(`/singers/${encodeURIComponent(slug)}`, { state: { backTo } });
    },
    [navigate, backTo],
  );

  const handleSingerVideoSelect = useCallback(
    (video, album) => {
      navigate(backTo);
      handleVideoSelect(video, album);
    },
    [navigate, backTo, handleVideoSelect],
  );

  if (!singer) {
    return (
      <div className="singer-detail">
        <div className="not-found-page">
          <span className="not-found-page__code">404</span>
          <h2 className="not-found-page__title">Artist not found</h2>
          <p className="not-found-page__subtitle">
            We couldn&apos;t find an artist matching &ldquo;{decodeURIComponent(singerId || '')}&rdquo;.
          </p>
          <div className="not-found-page__actions">
            <Link to="/singers" className="home-hero__btn home-hero__btn--primary">
              Browse Singers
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
    <Suspense fallback={null}>
      <SingerDetail
        key={singer.id || singer.name}
        singer={singer}
        allSingers={allSingers}
        onClose={handleClose}
        onVideoSelect={handleSingerVideoSelect}
        onSingerClick={handleSingerClick}
      />
    </Suspense>
  );
}
