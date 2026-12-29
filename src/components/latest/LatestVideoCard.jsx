import React, { useState, useRef, useEffect, useCallback, memo } from 'react';
import { formatViews, formatRelativeDate, formatFullDate } from '../../utils/latestFormatters';

const FALLBACK_THUMB =
  'data:image/svg+xml,' +
  encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
  <rect width="640" height="360" fill="#141417"/>
  <g transform="translate(320,175)">
    <circle r="34" fill="none" stroke="#2c2c34" stroke-width="2.5"/>
    <polygon points="-9,-16 -9,16 17,0" fill="#3f3f4a"/>
  </g>
</svg>`);

function isNewRelease(dateStr) {
  if (!dateStr) return false;
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) return false;
  const diffDays = (Date.now() - date.getTime()) / (1000 * 60 * 60 * 24);
  return diffDays >= 0 && diffDays <= 7;
}

function LatestVideoCard({ video, channelAvatar, index = 0, onPlay }) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [copied, setCopied] = useState(false);

  const hoverTimerRef = useRef(null);
  const copyTimerRef = useRef(null);

  const handleImgRef = useCallback((el) => {
    if (el?.complete && el.naturalWidth > 120) {
      setImgLoaded(true);
    }
  }, []);

  const handleMouseEnter = () => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    hoverTimerRef.current = setTimeout(() => setShowPreview(true), 1600);
  };

  const handleMouseLeave = () => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    setShowPreview(false);
  };

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopyLink = (e) => {
    e.stopPropagation();
    const url = `https://www.youtube.com/watch?v=${video.youtubeLinkID}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1600);
  };

  const handleOpenExternal = (e) => {
    e.stopPropagation();
    window.open(
      `https://www.youtube.com/watch?v=${video.youtubeLinkID}`,
      '_blank',
      'noopener,noreferrer',
    );
  };

  const is8K = video.resolution === '8K';
  const freshBadge = isNewRelease(video.date);
  const viewsText = formatViews(video.viewCount);
  const relDate = formatRelativeDate(video.date);
  const thumbSrc = imgError
    ? FALLBACK_THUMB
    : video.thumbnail || `https://img.youtube.com/vi/${video.youtubeLinkID}/maxresdefault.jpg`;

  const stepThumbFallback = (img) => {
    if (img.src.includes('maxresdefault')) {
      img.src = `https://img.youtube.com/vi/${video.youtubeLinkID}/sddefault.jpg`;
      return true;
    }
    if (img.src.includes('sddefault')) {
      img.src = `https://img.youtube.com/vi/${video.youtubeLinkID}/hqdefault.jpg`;
      return true;
    }
    if (img.src.includes('hqdefault')) {
      img.src = `https://img.youtube.com/vi/${video.youtubeLinkID}/mqdefault.jpg`;
      return true;
    }
    return false;
  };

  return (
    <article
      className="lcard"
      style={{ animationDelay: `${Math.min(index * 0.025, 0.3)}s` }}
      onClick={() => onPlay(video)}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPlay(video);
        }
      }}
      aria-label={`Play ${video.title}`}
    >
      {/* Thumbnail Stage */}
      <div className="lcard__media">
        {!imgLoaded && !imgError && <div className="lcard__skeleton" />}
        <img
          ref={handleImgRef}
          src={thumbSrc}
          alt={video.title}
          className={`lcard__thumb ${imgLoaded ? 'lcard__thumb--loaded' : ''}`}
          loading="lazy"
          decoding="async"
          onLoad={(e) => {
            if (e.target.naturalWidth <= 120 && stepThumbFallback(e.target)) return;
            setImgLoaded(true);
          }}
          onError={(e) => {
            if (!stepThumbFallback(e.target)) {
              setImgError(true);
              setImgLoaded(true);
            }
          }}
        />

        {showPreview && (
          <div className="lcard__preview" aria-hidden="true">
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${video.youtubeLinkID}?autoplay=1&mute=1&controls=0&disablekb=1&fs=0&loop=1&playlist=${video.youtubeLinkID}&modestbranding=1&playsinline=1&iv_load_policy=3&rel=0`}
              title={video.title}
              frameBorder="0"
              allow="autoplay; encrypted-media"
            />
          </div>
        )}

        <div className="lcard__vignette" />

        {/* Top-left quality & freshness badges */}
        <div className="lcard__badges">
          <span className={`lcard__res-badge ${is8K ? 'lcard__res-badge--8k' : 'lcard__res-badge--4k'}`}>
            {video.resolution}
          </span>
          {freshBadge && <span className="lcard__new-badge">NEW</span>}
        </div>

        {/* Top-right hover actions */}
        <div className="lcard__actions">
          <button
            type="button"
            className={`lcard__action-btn ${copied ? 'lcard__action-btn--copied' : ''}`}
            onClick={handleCopyLink}
            title={copied ? 'Copied!' : 'Copy YouTube link'}
            aria-label={copied ? 'Link copied' : 'Copy YouTube link'}
          >
            {copied ? (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            ) : (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
              </svg>
            )}
          </button>
          <button
            type="button"
            className="lcard__action-btn"
            onClick={handleOpenExternal}
            title="Open on YouTube"
            aria-label="Open on YouTube"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
              <polyline points="15 3 21 3 21 9" />
              <line x1="10" y1="14" x2="21" y2="3" />
            </svg>
          </button>
        </div>

        {/* Center play button */}
        <div className="lcard__play">
          <span className="lcard__play-circle">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
        </div>

        {/* Bottom-right duration */}
        {video.duration && <span className="lcard__duration">{video.duration}</span>}
      </div>

      {/* Info Footer */}
      <div className="lcard__body">
        <div className="lcard__avatar-wrap">
          {channelAvatar ? (
            <img src={channelAvatar} alt="" className="lcard__avatar" loading="lazy" />
          ) : (
            <span className="lcard__avatar-fallback">
              {(video.channelTitle || 'Y').charAt(0).toUpperCase()}
            </span>
          )}
        </div>

        <div className="lcard__text">
          <h3 className="lcard__title" title={video.title}>
            {video.title}
          </h3>
          <div className="lcard__meta">
            <span className="lcard__channel">{video.channelTitle}</span>
            <div className="lcard__submeta">
              {viewsText && <span>{viewsText}</span>}
              {viewsText && relDate && <span className="lcard__dot">•</span>}
              {relDate && <span title={formatFullDate(video.date)}>{relDate}</span>}
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

export default memo(LatestVideoCard);
