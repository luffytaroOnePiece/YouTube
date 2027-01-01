import React, { useState, useEffect, useMemo, useRef, useCallback, memo } from 'react';
import { getPersonDetails, getImageUrl } from '../../services/tmdbApi';
import '../../styles/singers/Singers.css';

const FALLBACK_POSTER = 'data:image/svg+xml,' + encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450" viewBox="0 0 300 450">
  <rect width="300" height="450" fill="#18181b"/>
  <circle cx="150" cy="185" r="46" fill="#27272a"/>
  <text x="150" y="201" text-anchor="middle" fill="#71717a" font-family="sans-serif" font-size="40">🎤</text>
  <text x="150" y="268" text-anchor="middle" fill="#71717a" font-family="sans-serif" font-size="13" font-weight="600">No Photo</text>
</svg>`);

// In-memory module-level cache for fetched TMDB profile images (null = attempted & unavailable)
const tmdbProfileCache = new Map();

function formatCompactNumber(count) {
  if (!count) return null;
  if (count >= 1_000_000_000) return `${(count / 1_000_000_000).toFixed(1)}B`;
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return count.toLocaleString();
}

function getNumericTmdbId(id) {
  if (!id) return null;
  const match = String(id).match(/^(\d+)/);
  return match ? match[1] : null;
}

function getCachedProfile(singer) {
  if (!singer) return null;
  const numericId = getNumericTmdbId(singer.id);
  const cached = (numericId && tmdbProfileCache.get(numericId)) ?? (singer.id && tmdbProfileCache.get(String(singer.id)));
  return cached || null;
}

function SingerCard({ singer, onClick, onQuickPlay, index = 0 }) {
  const cardRef = useRef(null);
  const [dynamicImg, setDynamicImg] = useState(() => getCachedProfile(singer));
  const [failedSrc, setFailedSrc] = useState(null);
  const [loadedSrc, setLoadedSrc] = useState(null);

  const effectiveUrl = singer.customImage || singer.profileUrl || dynamicImg;

  // Lazy TMDB lookup only when card has no image yet
  const [isInViewport, setIsInViewport] = useState(() => (
    typeof IntersectionObserver === 'undefined' || Boolean(effectiveUrl)
  ));

  const isFallback = !effectiveUrl || failedSrc === effectiveUrl;
  const posterSrc = isFallback ? FALLBACK_POSTER : effectiveUrl;
  const imgLoaded = isFallback || loadedSrc === effectiveUrl;

  // Skip skeleton flash when image is already decoded in browser cache
  const handleImgRef = useCallback((el) => {
    if (el?.complete && el.naturalWidth > 0 && effectiveUrl && el.src === effectiveUrl) {
      setLoadedSrc(effectiveUrl);
    }
  }, [effectiveUrl]);

  // IntersectionObserver for lazy TMDB fetching
  useEffect(() => {
    if (isInViewport || !cardRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setIsInViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: '250px' }
    );
    observer.observe(cardRef.current);
    return () => observer.disconnect();
  }, [isInViewport]);

  // Fetch TMDB image only when card enters viewport and doesn't already have an image
  useEffect(() => {
    if (singer.customImage || singer.profileUrl || dynamicImg || !isInViewport) return;
    const numericId = getNumericTmdbId(singer.id);
    if (!numericId || tmdbProfileCache.has(numericId)) return;

    let cancelled = false;
    getPersonDetails(numericId)
      .then((data) => {
        if (data?.profile_path) {
          const url = getImageUrl(data.profile_path, 'w500');
          tmdbProfileCache.set(numericId, url);
          if (singer.id) tmdbProfileCache.set(String(singer.id), url);
          if (!cancelled) setDynamicImg(url);
        } else {
          // Cache miss so scrolling/remounting doesn't spam TMDB
          tmdbProfileCache.set(numericId, null);
        }
      })
      .catch(() => {
        tmdbProfileCache.set(numericId, null);
      });

    return () => {
      cancelled = true;
    };
  }, [singer.id, singer.customImage, singer.profileUrl, dynamicImg, isInViewport]);

  const animationDelay = `${Math.min(index * 0.025, 0.25)}s`;
  const normalCount = singer.videos?.length || 0;
  const liveCount = singer.liveVideos?.length || 0;
  const videoCount = normalCount + liveCount;
  const hasLive = liveCount > 0;

  // Zero-allocation sum across videos and liveVideos
  const totalViews = useMemo(() => {
    let sum = 0;
    const vids = singer.videos;
    const live = singer.liveVideos;
    if (vids) {
      for (let i = 0; i < vids.length; i++) {
        sum += Number(vids[i].viewCount) || 0;
      }
    }
    if (live) {
      for (let i = 0; i < live.length; i++) {
        sum += Number(live[i].viewCount) || 0;
      }
    }
    return sum;
  }, [singer.videos, singer.liveVideos]);

  const handleCardOpen = useCallback(() => {
    onClick(singer);
  }, [onClick, singer]);

  const handleQuickPlay = useCallback((e) => {
    e.stopPropagation();
    e.preventDefault();
    const list = normalCount > 0 ? singer.videos : (singer.liveVideos || []);
    if (list.length > 0 && onQuickPlay) {
      onQuickPlay(singer, list[0]);
    }
  }, [normalCount, singer, onQuickPlay]);

  return (
    <article
      ref={cardRef}
      className="singer-card"
      style={{ animationDelay }}
    >
      {/* Primary clickable card surface (avoids nested interactive elements) */}
      <button
        type="button"
        className="singer-card__surface"
        onClick={handleCardOpen}
        aria-label={`Open ${singer.name} profile`}
      >
        {/* Poster Skeleton */}
        {!imgLoaded && (
          <div className="singer-card__poster-skeleton" aria-hidden="true" />
        )}
        <img
          ref={handleImgRef}
          className="singer-card__poster"
          src={posterSrc}
          alt={singer.name}
          loading="lazy"
          decoding="async"
          onLoad={() => {
            if (!isFallback && effectiveUrl) setLoadedSrc(effectiveUrl);
          }}
          onError={() => {
            if (effectiveUrl) setFailedSrc(effectiveUrl);
          }}
          style={{ opacity: imgLoaded ? 1 : 0 }}
        />

        {/* Gradient overlay */}
        <div className="singer-card__gradient" aria-hidden="true" />

        {/* Top badges row — never collides with 2-line singer names */}
        <div className="singer-card__top-badges">
          <div className="singer-card__top-left">
            {hasLive && (
              <span className="singer-card__live-indicator" title={`${liveCount} live performance${liveCount > 1 ? 's' : ''}`}>
                <span className="singer-card__live-pulse" aria-hidden="true" />
                LIVE
              </span>
            )}
          </div>
          {videoCount > 0 && (
            <span className="singer-card__count-badge" title={`${videoCount} ${videoCount === 1 ? 'song' : 'songs'}`}>
              <svg viewBox="0 0 24 24" width="10" height="10" fill="currentColor" aria-hidden="true">
                <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z" />
              </svg>
              {videoCount}
            </span>
          )}
        </div>

        {/* Bottom info */}
        <div className="singer-card__info">
          <h3 className="singer-card__title">{singer.name}</h3>
          <div className="singer-card__meta-row">
            {totalViews > 0 && (
              <span className="singer-card__views">
                <svg viewBox="0 0 24 24" width="10" height="10" fill="currentColor" aria-hidden="true">
                  <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" />
                </svg>
                {formatCompactNumber(totalViews)}
              </span>
            )}
            {singer.category && (
              <span className="singer-card__cat-label">
                {singer.category}
              </span>
            )}
          </div>
        </div>
      </button>

      {/* Quick play overlay (sibling button — valid HTML & clickable!) */}
      {videoCount > 0 && (
        <div className="singer-card__play-overlay">
          <button
            type="button"
            className="singer-card__quick-play"
            onClick={handleQuickPlay}
            title={`Quick play ${singer.name}`}
            aria-label={`Quick play ${singer.name}`}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>
          </button>
        </div>
      )}
    </article>
  );
}

export default memo(SingerCard);
