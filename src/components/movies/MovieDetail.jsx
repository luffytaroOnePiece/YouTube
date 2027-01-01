import React, { useEffect, useCallback, useState, useMemo, lazy, Suspense } from 'react';
import { getImages, getImageUrl, getCredits } from '../../services/tmdbApi';
import MovieCard from './MovieCard';
import '../../styles/movies/Movies.css';

const PersonDetail = lazy(() => import('./PersonDetail'));

const KEY_CREW_JOBS = new Set([
  'Director',
  'Writer',
  'Original Music Composer',
  'Music',
  'Director of Photography',
  'Producer',
  'Story',
  'Screenplay',
]);

function formatRuntime(minutes) {
  if (!minutes) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export default function MovieDetail({
  movie,
  allMovies = [],
  onClose,
  onVideoSelect,
  onMovieClick,
  onPersonSelect,
  movieUpgrades = [],
  upgradesBySongId = {},
  onDismissUpgrade,
}) {
  const [activeTab, setActiveTab] = useState('videos');
  const [galleryImages, setGalleryImages] = useState(undefined);
  const [galleryView, setGalleryView] = useState('horizontal'); // 'horizontal' or 'vertical'
  const [fullscreenImage, setFullscreenImage] = useState(null);
  const [castData, setCastData] = useState(undefined);
  const [selectedPersonId, setSelectedPersonId] = useState(null);
  const [copiedUpgradeId, setCopiedUpgradeId] = useState('');

  const handleCopyUpgrade = useCallback((e, videoId) => {
    e.stopPropagation();
    const url = `https://www.youtube.com/watch?v=${videoId}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedUpgradeId(videoId);
    setTimeout(() => setCopiedUpgradeId((prev) => (prev === videoId ? '' : prev)), 1800);
  }, []);

  const handlePlayUpgrade = useCallback((e, match) => {
    e.stopPropagation();
    onVideoSelect(match.candidateVideo);
  }, [onVideoSelect]);

  // Lock body scroll
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  // ESC to close (unless full-screen player or lightbox is open on top)
  const handleKeyDown = useCallback((e) => {
    if (e.key !== 'Escape') return;
    if (document.querySelector('.player-overlay:not(.mini)')) return;
    if (fullscreenImage) {
      setFullscreenImage(null);
      return;
    }
    onClose();
  }, [onClose, fullscreenImage]);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const tmdbId = movie?.tmdbId;

  // Compute recommendations based on genre, language, and year
  const recommendations = useMemo(() => {
    if (!movie || !allMovies || allMovies.length <= 1) return [];
    const movieGenres = new Set(movie.genres || []);
    const movieYear = movie.year || 0;
    const movieLang = (movie.language || '').toLowerCase();

    const scored = allMovies
      .filter(m => m.tmdbId !== movie.tmdbId)
      .map(m => {
        let score = 0;
        // Same language: +5
        if (movieLang && (m.language || '').toLowerCase() === movieLang) score += 5;
        // Matching genres: +2 per shared genre
        const otherGenres = m.genres || [];
        for (const g of otherGenres) {
          if (movieGenres.has(g)) score += 2;
        }
        // Year proximity
        const otherYear = m.year || 0;
        if (movieYear && otherYear) {
          const diff = Math.abs(movieYear - otherYear);
          if (diff === 0) score += 3;
          else if (diff <= 2) score += 2;
          else if (diff <= 5) score += 1;
        }
        return { movie: m, score };
      })
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map(item => item.movie);

    return scored;
  }, [movie, allMovies]);

  // O(n) memoized crew filtering & deduplication
  const filteredCrew = useMemo(() => {
    if (!castData?.crew) return [];
    const seen = new Set();
    const result = [];
    for (const member of castData.crew) {
      if (!KEY_CREW_JOBS.has(member.job)) continue;
      const key = `${member.id}-${member.job}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(member);
      if (result.length >= 20) break;
    }
    return result;
  }, [castData]);

  const isLoadingGallery = Boolean(tmdbId) && activeTab === 'gallery' && galleryImages === undefined;
  const isLoadingCast = Boolean(tmdbId) && (activeTab === 'cast' || activeTab === 'crew') && castData === undefined;

  useEffect(() => {
    if (!tmdbId || activeTab !== 'gallery' || galleryImages !== undefined) return;
    let cancelled = false;
    getImages(tmdbId, 'movie').then(data => {
      if (cancelled) return;
      setGalleryImages(data ?? null);
    }).catch(err => {
      if (cancelled) return;
      console.error("Failed to fetch gallery images:", err);
      setGalleryImages(null);
    });
    return () => { cancelled = true; };
  }, [activeTab, tmdbId, galleryImages]);

  // On-demand cast/crew fetching
  useEffect(() => {
    if (!tmdbId || (activeTab !== 'cast' && activeTab !== 'crew') || castData !== undefined) return;
    let cancelled = false;
    getCredits(tmdbId, 'movie').then(data => {
      if (cancelled) return;
      setCastData(data ?? null);
    }).catch(err => {
      if (cancelled) return;
      console.error("Failed to fetch cast:", err);
      setCastData(null);
    });
    return () => { cancelled = true; };
  }, [activeTab, tmdbId, castData]);

  if (!movie) return null;

  // Use w1280 for hero backdrop instead of multi-MB original
  const backdropSrc = movie.backdropUrl
    ? movie.backdropUrl.replace('/t/p/original/', '/t/p/w1280/')
    : null;
  const hasBackdrop = !!backdropSrc;
  const videos = movie.videos || [];

  return (
    <div
      className="movie-detail"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="movie-detail__content">
        {/* Close button - scrolls away with content */}
        <button className="movie-detail__close-btn" onClick={onClose} aria-label="Close">
          ✕
        </button>
        {/* Hero */}
        <div className={`movie-detail__hero ${!hasBackdrop ? 'movie-detail__hero--fallback' : ''}`}>
          {hasBackdrop && (
            <img
              className="movie-detail__backdrop"
              src={backdropSrc}
              alt=""
              decoding="async"
              fetchPriority="high"
            />
          )}
          <div className="movie-detail__hero-gradient" />
        </div>

        {/* Info */}
        <div className="movie-detail__info">
          {movie.posterUrl && (
            <img
              className="movie-detail__poster"
              src={movie.posterUrl}
              alt={movie.title}
              decoding="async"
              fetchPriority="high"
            />
          )}
          <div className="movie-detail__metadata">
            <h1 className="movie-detail__title">{movie.title}</h1>

            <div className="movie-detail__meta">
              {movie.year && (
                <span className="movie-detail__meta-item">{movie.year}</span>
              )}
              {movie.year && movie.runtime > 0 && (
                <span className="movie-detail__meta-dot" />
              )}
              {movie.runtime > 0 && (
                <span className="movie-detail__meta-item">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                  {formatRuntime(movie.runtime)}
                </span>
              )}
              {movie.language && (
                <>
                  <span className="movie-detail__meta-dot" />
                  <span className="movie-detail__meta-item">{movie.language}</span>
                </>
              )}
            </div>

            {movie.voteAverage > 0 && (
              <div className="movie-detail__rating">
                <span className="movie-detail__rating-star">★</span>
                <span className="movie-detail__rating-score">
                  {movie.voteAverage.toFixed(1)}
                </span>
                {movie.voteCount > 0 && (
                  <span className="movie-detail__rating-count">
                    ({movie.voteCount.toLocaleString()} votes)
                  </span>
                )}
              </div>
            )}

            {movie.genres && movie.genres.length > 0 && (
              <div className="movie-detail__genres">
                {movie.genres.map((g) => (
                  <span key={g} className="movie-detail__genre">{g}</span>
                ))}
              </div>
            )}

            {movie.overview && (
              <p className="movie-detail__overview">{movie.overview}</p>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="movie-detail__tabs">
          <button 
            className={`movie-detail__tab ${activeTab === 'videos' ? 'movie-detail__tab--active' : ''}`}
            onClick={() => setActiveTab('videos')}
          >
            Videos
          </button>
          <button 
            className={`movie-detail__tab ${activeTab === 'gallery' ? 'movie-detail__tab--active' : ''}`}
            onClick={() => setActiveTab('gallery')}
          >
            Gallery
          </button>
          <button 
            className={`movie-detail__tab ${activeTab === 'cast' ? 'movie-detail__tab--active' : ''}`}
            onClick={() => setActiveTab('cast')}
          >
            Cast
          </button>
          <button 
            className={`movie-detail__tab ${activeTab === 'crew' ? 'movie-detail__tab--active' : ''}`}
            onClick={() => setActiveTab('crew')}
          >
            Crew
          </button>
        </div>

        {/* Videos */}
        {activeTab === 'videos' && videos.length > 0 && (
          <div className="movie-detail__videos">
            <div className="movie-detail__videos-header">
              <span className="movie-detail__videos-title">Videos</span>
              <span className="movie-detail__videos-count">{videos.length}</span>
              {movieUpgrades.length > 0 && (
                <span className="movie-detail__upgrade-count">
                  ↑ {movieUpgrades.length} 8K available
                </span>
              )}
              <div className="movie-detail__videos-line" />
            </div>

            {movieUpgrades.length > 0 && (
              <div className="movie-detail__upgrade-banner">
                <div className="movie-detail__upgrade-banner-title">
                  8K upgrades detected from your saved channels
                </div>
                <div className="movie-detail__upgrade-banner-list">
                  {movieUpgrades.map((match) => {
                    const cand = match.candidateVideo;
                    const ytUrl = `https://www.youtube.com/watch?v=${cand.youtubeLinkID}`;
                    return (
                      <div key={match.key} className="movie-detail__upgrade-row">
                        <div className="movie-detail__upgrade-row-info">
                          <span className="movies-upgrade-item__res">
                            {match.originalVideo.resolution || 'SD'} → <strong>8K</strong>
                          </span>
                          <span className="movie-detail__upgrade-row-title" title={cand.title}>
                            {cand.title}
                          </span>
                          {cand.channelTitle && (
                            <span className="movie-detail__upgrade-row-meta">
                              {cand.channelTitle}
                              {match.reasons.length > 0 ? ` · ${match.reasons.join(' · ')}` : ''}
                            </span>
                          )}
                        </div>
                        <div className="movie-detail__upgrade-row-actions">
                          <button
                            type="button"
                            className="movies-upgrade-btn movies-upgrade-btn--primary"
                            onClick={(e) => handlePlayUpgrade(e, match)}
                          >
                            ▶ Play 8K
                          </button>
                          <button
                            type="button"
                            className="movies-upgrade-btn"
                            onClick={(e) => handleCopyUpgrade(e, cand.youtubeLinkID)}
                          >
                            {copiedUpgradeId === cand.youtubeLinkID ? '✓ Copied' : 'Copy'}
                          </button>
                          <a
                            href={ytUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="movies-upgrade-btn"
                            onClick={(e) => e.stopPropagation()}
                            title="Open on YouTube"
                          >
                            ↗
                          </a>
                          {onDismissUpgrade && (
                            <button
                              type="button"
                              className="movies-upgrade-btn movies-upgrade-btn--ghost"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDismissUpgrade(match.key);
                              }}
                              title="Dismiss"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="movie-detail__video-grid">
              {videos.map((video) => {
                const upgrade = upgradesBySongId[video.youtubeLinkID];
                return (
                  <div
                    key={video.youtubeLinkID}
                    className={`movie-detail__video-card ${upgrade ? 'movie-detail__video-card--has-upgrade' : ''}`}
                    onClick={() => onVideoSelect(video)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onVideoSelect(video);
                      }
                    }}
                  >
                    <div className="movie-detail__video-thumb-wrap">
                      <img
                        className="movie-detail__video-thumb"
                        src={video.thumbnail ? video.thumbnail.replace('/maxresdefault.jpg', '/hqdefault.jpg') : `https://img.youtube.com/vi/${video.youtubeLinkID}/hqdefault.jpg`}
                        alt={video.title}
                        loading="lazy"
                        decoding="async"
                      />
                      <div className="movie-detail__video-play">
                        <div className="movie-detail__video-play-icon">
                          <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
                        </div>
                      </div>
                      {video.resolution && (
                        <span className={`movie-detail__video-res ${video.resolution === '8K' ? 'movie-detail__video-res--8k' : ''}`}>
                          {video.resolution}
                        </span>
                      )}
                      {upgrade && (
                        <span className="movie-detail__video-upgrade-badge" title={upgrade.candidateVideo.title}>
                          ↑ 8K Ready
                        </span>
                      )}
                      {video.duration && (
                        <span className="movie-detail__video-duration">{video.duration}</span>
                      )}
                    </div>
                    <div className="movie-detail__video-info">
                      <h4 className="movie-detail__video-title">{video.title}</h4>
                      {upgrade && (
                        <div className="movie-detail__video-upgrade-actions">
                          <button
                            type="button"
                            className="movie-detail__mini-btn movie-detail__mini-btn--primary"
                            onClick={(e) => handlePlayUpgrade(e, upgrade)}
                          >
                            ▶ Play 8K
                          </button>
                          <button
                            type="button"
                            className="movie-detail__mini-btn"
                            onClick={(e) => handleCopyUpgrade(e, upgrade.candidateVideo.youtubeLinkID)}
                          >
                            {copiedUpgradeId === upgrade.candidateVideo.youtubeLinkID ? '✓' : 'Copy'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Gallery */}
        {activeTab === 'gallery' && (
          <div className="movie-detail__gallery">
            {isLoadingGallery && (
              <div className="movie-detail__loader">Loading high-quality images...</div>
            )}
            {!isLoadingGallery && galleryImages && (
              <>
                <div className="movie-detail__gallery-toggle">
                  <button 
                    className={`movie-detail__gallery-toggle-btn ${galleryView === 'horizontal' ? 'movie-detail__gallery-toggle-btn--active' : ''}`}
                    onClick={() => setGalleryView('horizontal')}
                  >
                    Horizontal (Backdrops)
                  </button>
                  <button 
                    className={`movie-detail__gallery-toggle-btn ${galleryView === 'vertical' ? 'movie-detail__gallery-toggle-btn--active' : ''}`}
                    onClick={() => setGalleryView('vertical')}
                  >
                    Vertical (Posters)
                  </button>
                </div>
                
                {galleryView === 'horizontal' && (
                  <div className="movie-detail__gallery-grid">
                    {(galleryImages.backdrops || []).map((img, i) => (
                      <div 
                        key={img.file_path || i} 
                        className="movie-detail__gallery-item"
                        onClick={() => setFullscreenImage(img.file_path)}
                        style={{ cursor: 'pointer' }}
                      >
                        <img src={getImageUrl(img.file_path, 'w780')} alt="" loading="lazy" decoding="async" />
                      </div>
                    ))}
                  </div>
                )}

                {galleryView === 'vertical' && (
                  <div className="movie-detail__gallery-grid movie-detail__gallery-grid--vertical">
                    {(galleryImages.posters || []).map((img, i) => (
                      <div 
                        key={img.file_path || i} 
                        className="movie-detail__gallery-item"
                        onClick={() => setFullscreenImage(img.file_path)}
                        style={{ cursor: 'pointer' }}
                      >
                        <img src={getImageUrl(img.file_path, 'w342')} alt="" loading="lazy" decoding="async" />
                      </div>
                    ))}
                  </div>
                )}
                
                {galleryView === 'horizontal' && (!galleryImages.backdrops || galleryImages.backdrops.length === 0) && (
                  <div className="movie-detail__empty">No horizontal images found.</div>
                )}
                {galleryView === 'vertical' && (!galleryImages.posters || galleryImages.posters.length === 0) && (
                  <div className="movie-detail__empty">No vertical images found.</div>
                )}
              </>
            )}
            {!isLoadingGallery && !galleryImages && (
              <div className="movie-detail__empty">Failed to load gallery images.</div>
            )}
          </div>
        )}

        {/* Cast */}
        {activeTab === 'cast' && (
          <div className="movie-detail__cast">
            {isLoadingCast && (
              <div className="movie-detail__loader">Loading cast...</div>
            )}
            {!isLoadingCast && castData && castData.cast && castData.cast.length > 0 && (
              <div className="movie-detail__cast-grid">
                {castData.cast.slice(0, 20).map((actor) => (
                  <div
                    key={actor.id}
                    className="movie-detail__cast-card movie-detail__cast-card--clickable"
                    onClick={() => (onPersonSelect ? onPersonSelect(actor.id) : setSelectedPersonId(actor.id))}
                  >
                    <div className="movie-detail__cast-img-wrap">
                      {actor.profile_path ? (
                        <img
                          className="movie-detail__cast-img"
                          src={getImageUrl(actor.profile_path, 'w185')}
                          alt={actor.name}
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <div className="movie-detail__cast-placeholder">
                          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>
                        </div>
                      )}
                    </div>
                    <div className="movie-detail__cast-info">
                      <span className="movie-detail__cast-name">{actor.name}</span>
                      {actor.character && (
                        <span className="movie-detail__cast-character">{actor.character}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {!isLoadingCast && (!castData || !castData.cast || castData.cast.length === 0) && (
              <div className="movie-detail__empty">No cast information found.</div>
            )}
          </div>
        )}

        {/* Crew */}
        {activeTab === 'crew' && (
          <div className="movie-detail__cast">
            {isLoadingCast && (
              <div className="movie-detail__loader">Loading crew...</div>
            )}
            {!isLoadingCast && filteredCrew.length > 0 && (
              <div className="movie-detail__cast-grid">
                {filteredCrew.map((crewMember) => (
                    <div
                      key={`${crewMember.id}-${crewMember.job}`}
                      className="movie-detail__cast-card movie-detail__cast-card--clickable"
                      onClick={() => (onPersonSelect ? onPersonSelect(crewMember.id) : setSelectedPersonId(crewMember.id))}
                    >
                      <div className="movie-detail__cast-img-wrap">
                        {crewMember.profile_path ? (
                          <img
                            className="movie-detail__cast-img"
                            src={getImageUrl(crewMember.profile_path, 'w185')}
                            alt={crewMember.name}
                            loading="lazy"
                            decoding="async"
                          />
                        ) : (
                          <div className="movie-detail__cast-placeholder">
                            <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>
                          </div>
                        )}
                      </div>
                      <div className="movie-detail__cast-info">
                        <span className="movie-detail__cast-name">{crewMember.name}</span>
                        <span className="movie-detail__cast-character">{crewMember.job}</span>
                      </div>
                    </div>
                ))}
              </div>
            )}
            {!isLoadingCast && filteredCrew.length === 0 && (
              <div className="movie-detail__empty">No crew information found.</div>
            )}
          </div>
        )}

        {/* Recommendations */}
        {recommendations.length > 0 && (
          <div className="movie-detail__recommendations">
            <h2 className="movie-detail__recommendations-title">More Like This</h2>
            <div className="movie-detail__recommendations-grid">
              {recommendations.map((rec, index) => (
                <MovieCard
                  key={rec.tmdbId}
                  movie={rec}
                  onClick={onMovieClick}
                  index={index}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Lightbox for Gallery Images */}
      {fullscreenImage && (
        <div className="movie-detail__lightbox" onClick={() => setFullscreenImage(null)}>
          <button 
            className="movie-detail__lightbox-close" 
            onClick={(e) => {
              e.stopPropagation();
              setFullscreenImage(null);
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
          <img 
            className="movie-detail__lightbox-img"
            src={getImageUrl(fullscreenImage, 'original')} 
            alt="Fullscreen" 
            onClick={(e) => e.stopPropagation()} 
          />
        </div>
      )}

      {selectedPersonId && (
        <Suspense fallback={null}>
          <PersonDetail
            personId={selectedPersonId}
            onClose={() => setSelectedPersonId(null)}
            moviesData={{ movies: allMovies }}
          />
        </Suspense>
      )}
    </div>
  );
}
