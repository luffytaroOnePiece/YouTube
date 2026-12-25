import React, { useState, useMemo, useEffect, useRef, useCallback, lazy, Suspense, memo } from 'react';
import VideoCard from '../VideoCard';
import MovieCard from '../movies/MovieCard';
import SingerCard from '../singers/SingerCard';
import rawSingersData from '../../data/singers.json';

const MovieDetail = lazy(() => import('../movies/MovieDetail'));
const SingerDetail = lazy(() => import('../singers/SingerDetail'));

const HERO_AUTO_MS = 8000;
const EMPTY_ARRAY = [];

const RAW_SINGERS_MAP = new Map();
if (rawSingersData && typeof rawSingersData === 'object') {
  for (const [category, list] of Object.entries(rawSingersData)) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const entry = { ...item, category };
      if (item.id) RAW_SINGERS_MAP.set(String(item.id), entry);
      if (item.name) RAW_SINGERS_MAP.set(item.name.toLowerCase().trim(), entry);
    }
  }
}

const CATEGORY_ACCENTS = {
  Telugu: 'linear-gradient(135deg, rgba(255, 69, 58, 0.38), rgba(255, 149, 0, 0.14))',
  Hindi: 'linear-gradient(135deg, rgba(255, 159, 10, 0.38), rgba(255, 45, 85, 0.14))',
  Tamil: 'linear-gradient(135deg, rgba(191, 90, 242, 0.38), rgba(94, 92, 230, 0.14))',
  English: 'linear-gradient(135deg, rgba(10, 132, 255, 0.38), rgba(90, 200, 250, 0.14))',
  Kanada: 'linear-gradient(135deg, rgba(48, 209, 88, 0.34), rgba(10, 132, 255, 0.12))',
  Malayalam: 'linear-gradient(135deg, rgba(100, 210, 255, 0.34), rgba(48, 209, 88, 0.14))',
  Bhojpuri: 'linear-gradient(135deg, rgba(255, 214, 10, 0.32), rgba(255, 69, 58, 0.14))',
  Live: 'linear-gradient(135deg, rgba(255, 45, 85, 0.42), rgba(191, 90, 242, 0.16))',
  Others: 'linear-gradient(135deg, rgba(142, 142, 147, 0.32), rgba(99, 99, 102, 0.14))',
  Lofi: 'linear-gradient(135deg, rgba(94, 92, 230, 0.42), rgba(100, 210, 255, 0.16))',
};

function formatCompactNumber(count) {
  if (!count) return '';
  if (count >= 1_000_000_000) return `${(count / 1_000_000_000).toFixed(1)}B`;
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(count);
}

function formatTotalHours(totalSeconds) {
  const hours = Math.round(totalSeconds / 3600);
  if (hours < 1) return `${Math.max(1, Math.round(totalSeconds / 60))}m`;
  return `${hours}h`;
}

function formatRelativeDate(dateStr) {
  if (!dateStr) return '';
  const diffDays = Math.floor((Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24));
  if (Number.isNaN(diffDays)) return '';
  if (diffDays < 0) return 'Upcoming';
  if (diffDays < 1) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`;
  if (diffDays < 365) return `${Math.floor(diffDays / 30)}mo ago`;
  return `${Math.floor(diffDays / 365)}y ago`;
}

function getThumbUrl(video, preferMax = false) {
  if (!video) return '';
  const id = video.youtubeLinkID;
  if (preferMax && id) return `https://img.youtube.com/vi/${id}/maxresdefault.jpg`;
  if (video.thumbnail) return video.thumbnail.replace('/maxresdefault.jpg', '/hqdefault.jpg');
  return id ? `https://img.youtube.com/vi/${id}/hqdefault.jpg` : '';
}

function upgradeTmdbProfile(url) {
  if (!url) return '';
  return url.includes('image.tmdb.org/t/p/w500/')
    ? url.replace('/t/p/w500/', '/t/p/h632/')
    : url;
}

function handleHeroImgLoad(e, videoId) {
  if (!videoId || e.target.naturalWidth > 120) return;
  if (e.target.src.includes('maxresdefault')) {
    e.target.src = `https://img.youtube.com/vi/${videoId}/sddefault.jpg`;
  } else if (e.target.src.includes('sddefault')) {
    e.target.src = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
  }
}

function handleHeroImgError(e, videoId) {
  if (!videoId) return;
  if (e.target.src.includes('maxresdefault')) {
    e.target.src = `https://img.youtube.com/vi/${videoId}/sddefault.jpg`;
  } else if (e.target.src.includes('sddefault')) {
    e.target.src = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
  }
}

function cleanHeroTrackTitle(title) {
  if (!title) return '';
  return title
    .replace(/^(full\s+video|8k\s+video|4k\s+video|official\s+video|lyrical\s+video)\s*[:-]\s*/i, '')
    .split('|')[0]
    .trim() || title;
}

// Isolated so the 8s auto-advance timer never re-renders rails below the fold
const HomeHero = memo(function HomeHero({
  heroSlides,
  allVideos,
  onVideoSelect,
  onPlayRandom,
  onOpenMovie,
  onOpenSinger,
}) {
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);

  useEffect(() => {
    if (heroPaused || heroSlides.length <= 1) return;
    const timer = setInterval(() => {
      setActiveSlideIdx((prev) => (prev + 1) % heroSlides.length);
    }, HERO_AUTO_MS);
    return () => clearInterval(timer);
  }, [heroPaused, heroSlides.length]);

  const safeSlideIdx = heroSlides.length > 0 ? activeSlideIdx % heroSlides.length : 0;
  const activeSlide = heroSlides[safeSlideIdx];

  const handlePrimaryAction = useCallback(() => {
    if (!activeSlide) return;
    if (activeSlide.kind === 'video') {
      onVideoSelect(activeSlide.video, allVideos);
    } else if (activeSlide.kind === 'movie' && activeSlide.movieQueue?.length > 0) {
      onVideoSelect(activeSlide.movieQueue[0], activeSlide.movieQueue);
    } else if (activeSlide.kind === 'singer' && activeSlide.singerQueue?.length > 0) {
      onVideoSelect(activeSlide.singerQueue[0], activeSlide.singerQueue);
    }
  }, [activeSlide, allVideos, onVideoSelect]);

  const handleSecondaryAction = useCallback(() => {
    if (!activeSlide) return;
    if (activeSlide.kind === 'movie') {
      onOpenMovie(activeSlide.movie);
    } else if (activeSlide.kind === 'singer') {
      onOpenSinger(activeSlide.singer);
    } else {
      onPlayRandom();
    }
  }, [activeSlide, onOpenMovie, onOpenSinger, onPlayRandom]);

  if (!activeSlide) return null;

  const isMovieSlide = activeSlide.kind === 'movie';
  const isSingerSlide = activeSlide.kind === 'singer';
  const isVideoSlide = activeSlide.kind === 'video';
  const mediaSrc = isSingerSlide ? upgradeTmdbProfile(activeSlide.poster || activeSlide.backdrop) : activeSlide.backdrop;

  return (
    <section
      className={`home-hero home-hero--${activeSlide.kind}`}
      onMouseEnter={() => setHeroPaused(true)}
      onMouseLeave={() => setHeroPaused(false)}
      aria-label="Featured highlights"
    >
      <div className="home-hero__stage">
        <div className="home-hero__backdrop-wrap" aria-hidden="true">
          <img
            key={activeSlide.id}
            src={isMovieSlide ? activeSlide.backdrop : mediaSrc}
            alt=""
            className={`home-hero__backdrop ${isMovieSlide ? 'home-hero__backdrop--cinema' : 'home-hero__backdrop--ambient'}`}
            decoding="async"
            fetchPriority="high"
            onLoad={(e) => handleHeroImgLoad(e, activeSlide.videoId)}
            onError={(e) => handleHeroImgError(e, activeSlide.videoId)}
          />
          <div className={`home-hero__scrim ${isMovieSlide ? 'home-hero__scrim--cinema' : 'home-hero__scrim--ambient'}`} />
        </div>

        <div className="home-hero__body" key={activeSlide.id}>
          <div className="home-hero__content">
            <div className="home-hero__meta-line">
              <span
                className="home-hero__eyebrow"
                style={{ '--hero-accent': activeSlide.accent }}
              >
                <span className="home-hero__eyebrow-dot" aria-hidden="true" />
                {activeSlide.eyebrow}
              </span>
              {activeSlide.meta.slice(0, 3).map((item) => (
                <React.Fragment key={item}>
                  <span className="home-hero__meta-sep" aria-hidden="true">·</span>
                  <span className="home-hero__meta-text">{item}</span>
                </React.Fragment>
              ))}
            </div>

            <h1 className="home-hero__title">{activeSlide.title}</h1>
            {activeSlide.subtitle && (
              <p className="home-hero__subtitle">{activeSlide.subtitle}</p>
            )}

            <div className="home-hero__actions">
              <button
                type="button"
                className="home-hero__btn home-hero__btn--primary"
                onClick={handlePrimaryAction}
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                  <path d="M8 5v14l11-7z" />
                </svg>
                Play Now
              </button>
              <button
                type="button"
                className="home-hero__btn home-hero__btn--secondary"
                onClick={handleSecondaryAction}
              >
                {isMovieSlide
                  ? 'View Album'
                  : isSingerSlide
                    ? 'Artist Profile'
                    : 'Shuffle Mix'}
              </button>
              <button
                type="button"
                className="home-hero__btn home-hero__btn--icon"
                onClick={onPlayRandom}
                title="Surprise me — play a random video"
                aria-label="Play a random video"
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="16 3 21 3 21 8" />
                  <line x1="4" y1="20" x2="21" y2="3" />
                  <polyline points="21 16 21 21 16 21" />
                  <line x1="15" y1="15" x2="21" y2="21" />
                  <line x1="4" y1="4" x2="9" y2="9" />
                </svg>
              </button>
            </div>
          </div>

          {/* Crisp native-aspect showcase frame for portrait artists & video thumbnails */}
          {(isSingerSlide || isVideoSlide) && mediaSrc && (
            <div className="home-hero__media-slot">
              <button
                type="button"
                className={`home-hero__media-card ${isSingerSlide ? 'home-hero__media-card--portrait' : 'home-hero__media-card--wide'}`}
                onClick={isSingerSlide ? handleSecondaryAction : handlePrimaryAction}
                aria-label={isSingerSlide ? `Open ${activeSlide.title} profile` : `Play ${activeSlide.title}`}
              >
                <img
                  src={mediaSrc}
                  alt={activeSlide.title}
                  className="home-hero__media-img"
                  decoding="async"
                  fetchPriority="high"
                  onLoad={(e) => handleHeroImgLoad(e, activeSlide.videoId)}
                  onError={(e) => handleHeroImgError(e, activeSlide.videoId)}
                />
                {isVideoSlide && (
                  <span className="home-hero__media-play" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </span>
                )}
              </button>
            </div>
          )}
        </div>

        {heroSlides.length > 1 && (
          <div className="home-hero__controls">
            <div className="home-hero__dots" role="tablist" aria-label="Featured slides">
              {heroSlides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={idx === safeSlideIdx}
                  aria-label={`Show slide ${idx + 1}: ${slide.title}`}
                  className={`home-hero__dot ${idx === safeSlideIdx ? 'home-hero__dot--active' : ''} ${heroPaused ? 'home-hero__dot--paused' : ''}`}
                  onClick={() => setActiveSlideIdx(idx)}
                >
                  <span className="home-hero__dot-fill" />
                </button>
              ))}
            </div>
            <div className="home-hero__nav">
              <button
                type="button"
                className="home-hero__nav-btn"
                onClick={() => setActiveSlideIdx((prev) => (prev - 1 + heroSlides.length) % heroSlides.length)}
                aria-label="Previous highlight"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </button>
              <button
                type="button"
                className="home-hero__nav-btn"
                onClick={() => setActiveSlideIdx((prev) => (prev + 1) % heroSlides.length)}
                aria-label="Next highlight"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
            </div>
          </div>
        )}
      </div>

      {activeSlide.sideItems?.length > 0 && (
        <div className="home-hero__tracks" key={`tracks-${activeSlide.id}`}>
          <span className="home-hero__tracks-label">{activeSlide.sideTitle}</span>
          <div className="home-hero__tracks-grid">
            {activeSlide.sideItems.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className="home-hero__track"
                onClick={item.onClick}
              >
                <span className="home-hero__track-idx">{String(idx + 1).padStart(2, '0')}</span>
                <div className="home-hero__track-thumb-wrap">
                  <img
                    src={item.thumb}
                    alt=""
                    className="home-hero__track-thumb"
                    loading="lazy"
                    decoding="async"
                  />
                  <span className="home-hero__track-play" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </span>
                </div>
                <div className="home-hero__track-info">
                  <span className="home-hero__track-title">{cleanHeroTrackTitle(item.title)}</span>
                  {item.meta && <span className="home-hero__track-meta">{item.meta}</span>}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
});

const HomeRail = memo(function HomeRail({ id, title, subtitle, count, actionLabel, onAction, children }) {
  const trackRef = useRef(null);
  const rafRef = useRef(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const updateScrollButtons = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 8);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 8);
  }, []);

  const handleScroll = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      updateScrollButtons();
    });
  }, [updateScrollButtons]);

  useEffect(() => {
    const el = trackRef.current;
    if (!el) return;
    updateScrollButtons();
    el.addEventListener('scroll', handleScroll, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScrollButtons) : null;
    if (ro) ro.observe(el);
    return () => {
      el.removeEventListener('scroll', handleScroll);
      if (ro) ro.disconnect();
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [updateScrollButtons, handleScroll]);

  const scrollByPage = (dir) => {
    const el = trackRef.current;
    if (!el) return;
    const distance = Math.max(el.clientWidth * 0.82, 320);
    el.scrollBy({ left: dir * distance, behavior: 'smooth' });
  };

  return (
    <section className="home-rail" id={id}>
      <div className="home-rail__header">
        <div className="home-rail__title-group">
          <div className="home-rail__title-row">
            <h2 className="home-rail__title">{title}</h2>
            {typeof count === 'number' && count > 0 && (
              <span className="home-rail__count">{count}</span>
            )}
          </div>
          {subtitle && <p className="home-rail__subtitle">{subtitle}</p>}
        </div>

        <div className="home-rail__controls">
          {actionLabel && onAction && (
            <button type="button" className="home-rail__action" onClick={onAction}>
              {actionLabel}
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          )}
          <div className="home-rail__arrows">
            <button
              type="button"
              className="home-rail__arrow"
              onClick={() => scrollByPage(-1)}
              disabled={!canPrev}
              aria-label={`Scroll ${title} left`}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <button
              type="button"
              className="home-rail__arrow"
              onClick={() => scrollByPage(1)}
              disabled={!canNext}
              aria-label={`Scroll ${title} right`}
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="9 18 15 12 9 6" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <div className="home-rail__track" ref={trackRef}>
        {children}
      </div>
    </section>
  );
});

function HomePage({
  allVideos,
  moviesData,
  singersData,
  favorites,
  ratings,
  tags,
  isLocal,
  onVideoSelect,
  onToggleFav,
  onToggleTag,
  onSetRating,
  onOpenMovies,
  onOpenSingers,
  onQuickAccess,
  onResolutionSelect,
  onTagSelect,
  onBrowseAll,
}) {
  const [heroSeed] = useState(() => Math.random());
  const [selectedMovie, setSelectedMovie] = useState(null);
  const [selectedSinger, setSelectedSinger] = useState(null);

  const favoritesSet = useMemo(() => new Set(favorites || []), [favorites]);

  const { tagsByVideoId, allTagNames } = useMemo(() => {
    const map = new Map();
    const entries = Object.entries(tags || {});
    const names = entries.map(([name]) => name).sort();
    for (const [name, ids] of entries) {
      if (!Array.isArray(ids)) continue;
      for (const id of ids) {
        const list = map.get(id);
        if (list) list.push(name);
        else map.set(id, [name]);
      }
    }
    return { tagsByVideoId: map, allTagNames: names };
  }, [tags]);

  const allMovies = useMemo(() => {
    if (!moviesData?.movies) return [];
    return Object.values(moviesData.movies);
  }, [moviesData]);

  const allSingers = useMemo(() => {
    const result = [];
    if (singersData?.singers) {
      for (const [category, list] of Object.entries(singersData.singers)) {
        if (!Array.isArray(list)) continue;
        for (const s of list) {
          const raw = (s.id && RAW_SINGERS_MAP.get(String(s.id)))
            || (s.name && RAW_SINGERS_MAP.get(s.name.toLowerCase().trim()));
          const customImage = raw?.customImage || s.customImage || null;
          result.push({
            ...s,
            category: raw?.category || category,
            genre: raw?.Genre || s.genre || '',
            customImage,
            profileUrl: customImage || s.profileUrl || null,
          });
        }
      }
    }
    return result;
  }, [singersData]);

  const {
    totalDurationSec,
    ultra8kCount,
    recentVideos,
    ultraVideos,
    topRatedVideos,
    categoryCards,
    tagCollections,
  } = useMemo(() => {
    let durationSec = 0;
    let count8k = 0;
    const catStats = new Map();
    const videoById = new Map();

    for (const v of allVideos) {
      if (v.youtubeLinkID) videoById.set(v.youtubeLinkID, v);
      durationSec += Number(v.durationSec) || 0;
      if (v.resolution === '8K') count8k += 1;

      if (v.group && v.category) {
        const key = `${v.group}::${v.category}`;
        const existing = catStats.get(key) || {
          group: v.group,
          category: v.category,
          count: 0,
          thumb: '',
          topViews: -1,
        };
        existing.count += 1;
        const views = Number(v.viewCount) || 0;
        if (views > existing.topViews && v.youtubeLinkID) {
          existing.topViews = views;
          existing.thumb = getThumbUrl(v);
        }
        catStats.set(key, existing);
      }
    }

    const recent = [...allVideos]
      .filter((v) => v.date)
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 16);

    const ultra = [...allVideos]
      .filter((v) => v.resolution === '8K')
      .sort((a, b) => {
        const rDiff = (ratings?.[b.youtubeLinkID] || 0) - (ratings?.[a.youtubeLinkID] || 0);
        if (rDiff !== 0) return rDiff;
        return (Number(b.viewCount) || 0) - (Number(a.viewCount) || 0);
      })
      .slice(0, 16);

    const rated = allVideos
      .filter((v) => (ratings?.[v.youtubeLinkID] || 0) > 0)
      .sort((a, b) => {
        const rDiff = (ratings?.[b.youtubeLinkID] || 0) - (ratings?.[a.youtubeLinkID] || 0);
        if (rDiff !== 0) return rDiff;
        return (Number(b.viewCount) || 0) - (Number(a.viewCount) || 0);
      })
      .slice(0, 16);

    const cats = Array.from(catStats.values()).sort((a, b) => b.count - a.count);

    const formatTagDuration = (sec) => {
      const mins = Math.round(sec / 60);
      if (mins >= 60) {
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return m > 0 ? `${h}h ${m}m` : `${h}h`;
      }
      return `${Math.max(1, mins)}m`;
    };

    const tagCols = Object.entries(tags || {})
      .map(([name, ids]) => {
        const validVideos = (ids || []).map((id) => videoById.get(id)).filter(Boolean);
        let durationSec = 0;
        let has8k = false;
        const catCounts = new Map();
        for (const v of validVideos) {
          durationSec += Number(v.durationSec) || 0;
          if (v.resolution === '8K') has8k = true;
          if (v.category) catCounts.set(v.category, (catCounts.get(v.category) || 0) + 1);
        }
        let primaryCategory = '';
        let topCatCount = 0;
        for (const [cat, cnt] of catCounts.entries()) {
          if (cnt > topCatCount) {
            topCatCount = cnt;
            primaryCategory = cat;
          }
        }
        return {
          name,
          videos: validVideos,
          count: validVideos.length,
          duration: formatTagDuration(durationSec),
          primaryCategory,
          has8k,
          thumbs: validVideos.slice(0, 4).map((v) => getThumbUrl(v)),
        };
      })
      .filter((t) => t.count > 0)
      .sort((a, b) => b.count - a.count);

    return {
      totalDurationSec: durationSec,
      ultra8kCount: count8k,
      recentVideos: recent,
      ultraVideos: ultra,
      topRatedVideos: rated,
      categoryCards: cats,
      tagCollections: tagCols,
    };
  }, [allVideos, ratings, tags]);

  const featuredMovies = useMemo(() => {
    return [...allMovies]
      .filter((m) => m.posterUrl)
      .sort((a, b) => {
        const scoreA = (parseFloat(a.voteAverage) || 0) + (a.backdropUrl ? 0.5 : 0);
        const scoreB = (parseFloat(b.voteAverage) || 0) + (b.backdropUrl ? 0.5 : 0);
        return scoreB - scoreA;
      })
      .slice(0, 12);
  }, [allMovies]);

  const featuredSingers = useMemo(() => {
    const viewSum = (s) => {
      let sum = 0;
      for (const v of s.videos || []) sum += Number(v.viewCount) || 0;
      for (const v of s.liveVideos || []) sum += Number(v.viewCount) || 0;
      return sum;
    };
    return [...allSingers]
      .filter((s) => (s.videos?.length || 0) + (s.liveVideos?.length || 0) > 0)
      .sort((a, b) => {
        const imgA = a.customImage || a.profileUrl ? 1 : 0;
        const imgB = b.customImage || b.profileUrl ? 1 : 0;
        if (imgA !== imgB) return imgB - imgA;
        return viewSum(b) - viewSum(a);
      })
      .slice(0, 12);
  }, [allSingers]);

  const heroSlides = useMemo(() => {
    const slides = [];
    const pickFrom = (arr, offset = 0) => {
      if (!arr || arr.length === 0) return null;
      const idx = Math.floor((heroSeed * arr.length + offset)) % arr.length;
      return arr[idx];
    };

    const top8kPool = ultraVideos.slice(0, 10);
    const v1 = pickFrom(top8kPool, 0);
    if (v1) {
      const relatedQueue = allVideos
        .filter((v) => v.category === v1.category && v.youtubeLinkID !== v1.youtubeLinkID)
        .slice(0, 3);
      slides.push({
        id: `vid-${v1.youtubeLinkID}`,
        kind: 'video',
        eyebrow: '8K Showcase',
        accent: '#ffb300',
        title: v1.title,
        backdrop: getThumbUrl(v1, true),
        videoId: v1.youtubeLinkID,
        video: v1,
        subtitle: `${v1.group || 'Music'} • ${v1.category || ''}${v1.type ? ` • ${v1.type}` : ''}`,
        meta: [
          v1.resolution,
          v1.duration,
          v1.viewCount ? `${formatCompactNumber(v1.viewCount)} views` : '',
          ratings?.[v1.youtubeLinkID] ? `★ ${ratings[v1.youtubeLinkID]}/10` : '',
        ].filter(Boolean),
        sideTitle: `More in ${v1.category || 'Library'}`,
        sideItems: relatedQueue.map((item) => ({
          id: item.youtubeLinkID,
          title: item.title,
          meta: [item.duration, item.resolution].filter(Boolean).join(' • '),
          thumb: getThumbUrl(item),
          onClick: () => onVideoSelect(item, [item, ...allVideos.filter((v) => v.category === v1.category && v.youtubeLinkID !== item.youtubeLinkID)]),
        })),
      });
    }

    const moviesWithBackdrop = allMovies.filter((m) => m.backdropUrl && (m.videos?.length || 0) > 0);
    const m1 = pickFrom(moviesWithBackdrop, 1);
    if (m1) {
      const movieQueue = (m1.videos || []).map((v) => ({
        ...v,
        group: 'Movies',
        category: m1.language || '',
        type: m1.title || '',
      }));
      slides.push({
        id: `mov-${m1.tmdbId}`,
        kind: 'movie',
        eyebrow: 'Featured Album',
        accent: '#ff2d55',
        title: m1.title,
        backdrop: m1.backdropUrl,
        poster: m1.posterUrl,
        movie: m1,
        movieQueue,
        subtitle: m1.overview || `${m1.language} soundtrack collection`,
        meta: [
          m1.language,
          m1.year,
          m1.voteAverage ? `★ ${m1.voteAverage.toFixed(1)}` : '',
          `${movieQueue.length} tracks`,
        ].filter(Boolean),
        sideTitle: 'From this Album',
        sideItems: movieQueue.slice(0, 3).map((item) => ({
          id: item.youtubeLinkID,
          title: item.title,
          meta: [item.duration, item.resolution].filter(Boolean).join(' • '),
          thumb: getThumbUrl(item),
          onClick: () => onVideoSelect(item, movieQueue),
        })),
      });
    }

    const singerPool = featuredSingers.filter((s) => s.customImage || s.profileUrl);
    const s1 = pickFrom(singerPool, 2);
    if (s1) {
      const tracks = [
        ...(s1.videos || []).map((v) => ({ ...v, isLive: false })),
        ...(s1.liveVideos || []).map((v) => ({ ...v, isLive: true })),
      ].sort((a, b) => (Number(b.viewCount) || 0) - (Number(a.viewCount) || 0));
      const enrich = (v) => ({
        ...v,
        group: 'Singers',
        category: s1.category || '',
        type: v.isLive ? `${s1.name} (Live)` : s1.name,
      });
      const singerQueue = tracks.map(enrich);
      const totalViews = tracks.reduce((sum, t) => sum + (Number(t.viewCount) || 0), 0);
      slides.push({
        id: `sng-${s1.id || s1.name}`,
        kind: 'singer',
        eyebrow: 'Spotlight Artist',
        accent: '#64d2ff',
        title: s1.name,
        backdrop: s1.customImage || s1.profileUrl,
        poster: s1.customImage || s1.profileUrl,
        singer: s1,
        singerQueue,
        subtitle: s1.biography || `${s1.category} artist${s1.genre ? ` • ${s1.genre}` : ''}`,
        meta: [
          s1.category,
          `${tracks.length} tracks`,
          (s1.liveVideos?.length || 0) > 0 ? `${s1.liveVideos.length} live` : '',
          totalViews > 0 ? `${formatCompactNumber(totalViews)} views` : '',
        ].filter(Boolean),
        sideTitle: 'Top Tracks',
        sideItems: tracks.slice(0, 3).map((item) => ({
          id: item.youtubeLinkID,
          title: item.title,
          meta: [item.isLive ? 'LIVE' : '', item.duration, item.viewCount ? `${formatCompactNumber(item.viewCount)}` : ''].filter(Boolean).join(' • '),
          thumb: getThumbUrl(item),
          onClick: () => onVideoSelect(enrich(item), singerQueue),
        })),
      });
    }

    const v2Pool = (topRatedVideos.length >= 4 ? topRatedVideos : recentVideos).filter(
      (v) => v.youtubeLinkID !== v1?.youtubeLinkID && v.category !== v1?.category
    );
    const v2 = pickFrom(v2Pool.length > 0 ? v2Pool : recentVideos, 3);
    if (v2 && v2.youtubeLinkID !== v1?.youtubeLinkID) {
      const relatedQueue = allVideos
        .filter((v) => v.type === v2.type && v.youtubeLinkID !== v2.youtubeLinkID)
        .slice(0, 3);
      slides.push({
        id: `vid2-${v2.youtubeLinkID}`,
        kind: 'video',
        eyebrow: ratings?.[v2.youtubeLinkID] ? `Top Rated • ${ratings[v2.youtubeLinkID]}/10` : 'Recently Added',
        accent: '#30d158',
        title: v2.title,
        backdrop: getThumbUrl(v2, true),
        videoId: v2.youtubeLinkID,
        video: v2,
        subtitle: `${v2.group || 'Music'} • ${v2.category || ''}${v2.type ? ` • ${v2.type}` : ''}`,
        meta: [
          v2.resolution,
          v2.duration,
          v2.date ? formatRelativeDate(v2.date) : '',
          v2.viewCount ? `${formatCompactNumber(v2.viewCount)} views` : '',
        ].filter(Boolean),
        sideTitle: v2.type ? `More ${v2.type}` : 'Up Next',
        sideItems: relatedQueue.map((item) => ({
          id: item.youtubeLinkID,
          title: item.title,
          meta: [item.duration, item.resolution].filter(Boolean).join(' • '),
          thumb: getThumbUrl(item),
          onClick: () => onVideoSelect(item, [item, ...allVideos.filter((v) => v.type === v2.type && v.youtubeLinkID !== item.youtubeLinkID)]),
        })),
      });
    }

    return slides;
  }, [heroSeed, ultraVideos, allMovies, featuredSingers, topRatedVideos, recentVideos, allVideos, ratings, onVideoSelect]);

  // Stable handlers so memo(VideoCard) isn't invalidated on re-renders
  const handleRecentSelect = useCallback(
    (v) => onVideoSelect(v, recentVideos),
    [onVideoSelect, recentVideos],
  );

  const handleUltraSelect = useCallback(
    (v) => onVideoSelect(v, ultraVideos),
    [onVideoSelect, ultraVideos],
  );

  const handleExplore8k = useCallback(
    () => onResolutionSelect('8K'),
    [onResolutionSelect],
  );

  const handlePlayRandom = useCallback(() => {
    if (allVideos.length === 0) return;
    const idx = Math.floor(Math.random() * allVideos.length);
    const chosen = allVideos[idx];
    const pool = [...allVideos];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    onVideoSelect(chosen, pool);
  }, [allVideos, onVideoSelect]);

  const handleMovieVideoSelect = useCallback((video) => {
    if (!selectedMovie) return;
    const enrich = (v) => ({
      ...v,
      group: 'Movies',
      category: selectedMovie.language || '',
      type: selectedMovie.title || '',
    });
    const album = (selectedMovie.videos || []).map(enrich);
    setSelectedMovie(null);
    onVideoSelect(enrich(video), album);
  }, [selectedMovie, onVideoSelect]);

  const handleSingerVideoSelect = useCallback((video, album) => {
    setSelectedSinger(null);
    onVideoSelect(video, album);
  }, [onVideoSelect]);

  const handleSingerQuickPlay = useCallback((singer, video) => {
    const enrich = (v) => ({
      ...v,
      group: 'Singers',
      category: singer.category || '',
      type: v.isLive ? `${singer.name} (Live)` : (singer.name || ''),
    });
    const queue = [
      ...(singer.videos || []).map((v) => ({ ...v, isLive: false })),
      ...(singer.liveVideos || []).map((v) => ({ ...v, isLive: true })),
    ].map(enrich);
    onVideoSelect(enrich(video), queue);
  }, [onVideoSelect]);

  const totalHoursLabel = formatTotalHours(totalDurationSec);

  return (
    <main className="home-page">
      <HomeHero
        heroSlides={heroSlides}
        allVideos={allVideos}
        onVideoSelect={onVideoSelect}
        onPlayRandom={handlePlayRandom}
        onOpenMovie={setSelectedMovie}
        onOpenSinger={setSelectedSinger}
      />

      {/* ── Recently Added Rail ────────────────────────────────── */}
      {recentVideos.length > 0 && (
        <HomeRail
          id="home-recent"
          title="Recently Added"
          subtitle="Latest arrivals in your personal vault"
          count={allVideos.length}
          actionLabel="See All"
          onAction={onBrowseAll}
        >
          {recentVideos.map((video, index) => (
            <div key={video.youtubeLinkID} className="home-rail__item home-rail__item--video">
              <VideoCard
                video={video}
                onClick={handleRecentSelect}
                index={index}
                isLocal={isLocal}
                isFav={favoritesSet.has(video.youtubeLinkID)}
                onToggleFav={onToggleFav}
                tags={tags}
                videoTags={tagsByVideoId.get(video.youtubeLinkID) || EMPTY_ARRAY}
                allTagNames={allTagNames}
                onToggleTag={onToggleTag}
                rating={ratings?.[video.youtubeLinkID] || 0}
                onSetRating={onSetRating}
              />
            </div>
          ))}
        </HomeRail>
      )}

      {/* ── Browse by Category Strip ───────────────────────────── */}
      {categoryCards.length > 0 && (
        <section className="home-categories" aria-label="Browse by category">
          <div className="home-rail__header">
            <div className="home-rail__title-group">
              <h2 className="home-rail__title">Browse by Category</h2>
              <p className="home-rail__subtitle">Jump straight into a language or collection</p>
            </div>
          </div>
          <div className="home-categories__grid">
            {categoryCards.map((cat) => (
              <button
                key={`${cat.group}-${cat.category}`}
                type="button"
                className="home-cat-card"
                style={{ '--cat-grad': CATEGORY_ACCENTS[cat.category] || CATEGORY_ACCENTS.Others }}
                onClick={() => onQuickAccess(cat.group, cat.category, 'All')}
              >
                {cat.thumb && (
                  <img
                    src={cat.thumb}
                    alt=""
                    className="home-cat-card__bg"
                    loading="lazy"
                    decoding="async"
                  />
                )}
                <span className="home-cat-card__tint" aria-hidden="true" />
                <span className="home-cat-card__content">
                  <span className="home-cat-card__group">{cat.group}</span>
                  <span className="home-cat-card__name">{cat.category}</span>
                  <span className="home-cat-card__count">{cat.count} videos</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ── 8K Ultra Showcase ──────────────────────────────────── */}
      {ultraVideos.length > 0 && (
        <HomeRail
          id="home-8k"
          title="8K Ultra Showcase"
          subtitle="Highest resolution visuals from your library"
          count={ultra8kCount}
          actionLabel="Explore 8K"
          onAction={handleExplore8k}
        >
          {ultraVideos.map((video, index) => (
            <div key={video.youtubeLinkID} className="home-rail__item home-rail__item--video">
              <VideoCard
                video={video}
                onClick={handleUltraSelect}
                index={index}
                isLocal={isLocal}
                isFav={favoritesSet.has(video.youtubeLinkID)}
                onToggleFav={onToggleFav}
                tags={tags}
                videoTags={tagsByVideoId.get(video.youtubeLinkID) || EMPTY_ARRAY}
                allTagNames={allTagNames}
                onToggleTag={onToggleTag}
                rating={ratings?.[video.youtubeLinkID] || 0}
                onSetRating={onSetRating}
              />
            </div>
          ))}
        </HomeRail>
      )}

      {/* ── Featured Movies Poster Rail ────────────────────────── */}
      {featuredMovies.length > 0 && (
        <HomeRail
          id="home-movies"
          title="Featured Movies"
          subtitle="Curated soundtrack albums enriched with TMDB"
          count={allMovies.length}
          actionLabel="All Movies"
          onAction={onOpenMovies}
        >
          {featuredMovies.map((movie, index) => (
            <div key={movie.tmdbId} className="home-rail__item home-rail__item--poster">
              <MovieCard
                movie={movie}
                onClick={setSelectedMovie}
                index={index}
              />
            </div>
          ))}
        </HomeRail>
      )}

      {/* ── Spotlight Singers Poster Rail ──────────────────────── */}
      {featuredSingers.length > 0 && (
        <HomeRail
          id="home-singers"
          title="Spotlight Artists"
          subtitle="Studio hits & live performances from your favorite voices"
          count={allSingers.length}
          actionLabel="All Singers"
          onAction={onOpenSingers}
        >
          {featuredSingers.map((singer, index) => (
            <div key={singer.id || singer.name} className="home-rail__item home-rail__item--poster">
              <SingerCard
                singer={singer}
                onClick={setSelectedSinger}
                onQuickPlay={handleSingerQuickPlay}
                index={index}
              />
            </div>
          ))}
        </HomeRail>
      )}

      {/* ── Curated Tags ───────────────────────────────────────── */}
      {tagCollections.length > 0 && (
        <section className="home-tags" aria-label="Curated tags">
          <div className="home-rail__header">
            <div className="home-rail__title-group">
              <div className="home-rail__title-row">
                <h2 className="home-rail__title">Curated Tags</h2>
                <span className="home-rail__count">{tagCollections.length}</span>
              </div>
              <p className="home-rail__subtitle">Custom collections you&apos;ve tagged across the library</p>
            </div>
          </div>
          <div className="home-tags__grid">
            {tagCollections.map((tag) => {
              const mosaicCount = Math.min(tag.thumbs.length, 4);
              const mosaicClass =
                mosaicCount >= 4
                  ? 'home-tag-card__collage--quad'
                  : mosaicCount === 3
                    ? 'home-tag-card__collage--trio'
                    : mosaicCount === 2
                      ? 'home-tag-card__collage--duo'
                      : 'home-tag-card__collage--single';
              return (
                <article key={tag.name} className="home-tag-card">
                  <button
                    type="button"
                    className="home-tag-card__surface"
                    onClick={() => onTagSelect(tag.name)}
                    aria-label={`Open ${tag.name} collection (${tag.count} videos)`}
                  >
                    <div className={`home-tag-card__collage ${mosaicClass}`} aria-hidden="true">
                      {tag.thumbs.slice(0, 4).map((src, i) => (
                        <img
                          key={`${tag.name}-${i}`}
                          src={src}
                          alt=""
                          className="home-tag-card__img"
                          loading="lazy"
                          decoding="async"
                        />
                      ))}
                      <div className="home-tag-card__scrim" />
                      {tag.has8k && (
                        <span className="home-tag-card__res-badge">8K</span>
                      )}
                    </div>
                    <div className="home-tag-card__info">
                      <span className="home-tag-card__name">{tag.name}</span>
                      <div className="home-tag-card__meta">
                        <span className="home-tag-card__count">
                          {tag.count} {tag.count === 1 ? 'video' : 'videos'} · {tag.duration}
                        </span>
                        {tag.primaryCategory && (
                          <span className="home-tag-card__cat">{tag.primaryCategory}</span>
                        )}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    className="home-tag-card__play"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (tag.videos.length > 0) {
                        onVideoSelect(tag.videos[0], tag.videos);
                      }
                    }}
                    title={`Play ${tag.name}`}
                    aria-label={`Play ${tag.name} collection`}
                  >
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* ── Footer CTA ─────────────────────────────────────────── */}
      <footer className="home-footer">
        <div className="home-footer__meta">
          <span className="home-footer__brand">YouTube Library</span>
          <span className="home-footer__stats">
            {allVideos.length} videos · {allMovies.length} movies · {allSingers.length} artists · {totalHoursLabel} total
          </span>
        </div>
        <div className="home-footer__actions">
          <button type="button" className="home-footer__btn home-footer__btn--ghost" onClick={handlePlayRandom}>
            Play Random Mix
          </button>
          <button type="button" className="home-footer__btn home-footer__btn--solid" onClick={onBrowseAll}>
            Browse All {allVideos.length} Videos
          </button>
        </div>
      </footer>

      {/* ── Detail Modals opened from Home rails ───────────────── */}
      {selectedMovie && (
        <Suspense fallback={null}>
          <MovieDetail
            key={selectedMovie.tmdbId}
            movie={selectedMovie}
            allMovies={allMovies}
            onClose={() => setSelectedMovie(null)}
            onVideoSelect={handleMovieVideoSelect}
            onMovieClick={setSelectedMovie}
          />
        </Suspense>
      )}

      {selectedSinger && (
        <Suspense fallback={null}>
          <SingerDetail
            key={selectedSinger.id || selectedSinger.name}
            singer={selectedSinger}
            allSingers={allSingers}
            onClose={() => setSelectedSinger(null)}
            onVideoSelect={handleSingerVideoSelect}
            onSingerClick={setSelectedSinger}
          />
        </Suspense>
      )}
    </main>
  );
}

export default memo(HomePage);
