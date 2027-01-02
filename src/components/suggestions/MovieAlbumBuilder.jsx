import React, { useState, useMemo, useCallback } from 'react';
import Dropdown from '../Dropdown';
import { formatViews, formatRelativeDate, formatFullDate } from '../../utils/latestFormatters';
import { buildMovieConfigSnippet } from '../../utils/movieSuggestions';

const FALLBACK_POSTER =
  'data:image/svg+xml,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450" viewBox="0 0 300 450">
      <rect width="300" height="450" fill="#18181b"/>
      <text x="150" y="220" text-anchor="middle" fill="#52525b" font-family="sans-serif" font-size="44">🎬</text>
      <text x="150" y="262" text-anchor="middle" fill="#52525b" font-family="sans-serif" font-size="13">No Poster</text>
    </svg>`,
  );

const LANG_SELECT_OPTIONS = [
  { value: 'all', label: 'Any Language' },
  { value: 'Telugu', label: 'Telugu' },
  { value: 'Hindi', label: 'Hindi' },
  { value: 'Tamil', label: 'Tamil' },
  { value: 'Malayalam', label: 'Malayalam' },
  { value: 'Kannada', label: 'Kannada' },
];

const QUALITY_PILLS = [
  { value: 'ALL', label: 'All HD / 4K / 8K' },
  { value: '8K', label: '8K Only' },
  { value: '4K', label: '4K Only' },
];

const TRACK_SORT_OPTIONS = [
  { value: 'match', label: 'Best Match' },
  { value: 'quality', label: '8K First' },
  { value: 'views', label: 'Most Viewed' },
  { value: 'newest', label: 'Newest' },
];

function formatAgo(ts) {
  if (!ts) return '';
  const mins = Math.floor((Date.now() - ts) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function MovieAlbumBuilder({
  builder,
  isLocal = false,
  onVideoSelect,
  sectionRef,
}) {
  const {
    query,
    setQuery,
    language,
    setLanguage,
    targetQuality,
    setTargetQuality,
    activeQuery,
    tmdbCandidates,
    selectedMovie,
    matchedTracks,
    selectedIds,
    selectedTracks,
    searchMeta,
    loadingTmdb,
    loadingYt,
    verifyingRes,
    savingToServer,
    error,
    notice,
    savedAlbums,
    hasApiKey,
    listedChannelCount,
    existingMovieIdSet,
    searchAndBuild,
    searchYoutubeForCurrent,
    selectTmdbCandidate,
    loadSavedAlbum,
    clearBuilder,
    toggleTrack,
    selectTracksBatch,
    saveAlbumLocally,
    deleteSavedAlbum,
    saveAlbumToLibrary,
    buildCurrentPayload,
  } = builder;

  const [trackFilter, setTrackFilter] = useState('ALL'); // 'ALL' | '8K' | '4K'
  const [hideNonSongs, setHideNonSongs] = useState(true);
  const [trackSort, setTrackSort] = useState('match');
  const [copiedKey, setCopiedKey] = useState('');
  const [showSavedAlbums, setShowSavedAlbums] = useState(false);

  const visibleTracks = useMemo(() => {
    let list = matchedTracks;
    if (hideNonSongs) {
      list = list.filter((t) => !t.isNonSong);
    }
    if (trackFilter === '8K') {
      list = list.filter((t) => t.resolution === '8K');
    } else if (trackFilter === '4K') {
      list = list.filter((t) => t.resolution === '4K');
    } else if (trackFilter === 'HD') {
      list = list.filter((t) => t.resolution !== '8K' && t.resolution !== '4K');
    }

    const sorted = [...list];
    if (trackSort === 'quality') {
      sorted.sort((a, b) => {
        if (a.resolution !== b.resolution) return a.resolution === '8K' ? -1 : 1;
        return (Number(b.viewCount) || 0) - (Number(a.viewCount) || 0);
      });
    } else if (trackSort === 'views') {
      sorted.sort((a, b) => (Number(b.viewCount) || 0) - (Number(a.viewCount) || 0));
    } else if (trackSort === 'newest') {
      sorted.sort((a, b) => (Date.parse(b.date || '') || 0) - (Date.parse(a.date || '') || 0));
    }
    return sorted;
  }, [matchedTracks, hideNonSongs, trackFilter, trackSort]);

  const counts = useMemo(() => {
    const base = hideNonSongs ? matchedTracks.filter((t) => !t.isNonSong) : matchedTracks;
    return {
      all: base.length,
      c8k: base.filter((t) => t.resolution === '8K').length,
      c4k: base.filter((t) => t.resolution === '4K').length,
      cHd: base.filter((t) => t.resolution !== '8K' && t.resolution !== '4K').length,
      nonSongs: matchedTracks.filter((t) => t.isNonSong).length,
      selected8k: selectedTracks.filter((t) => t.resolution === '8K').length,
      selected4k: selectedTracks.filter((t) => t.resolution === '4K').length,
      selectedHd: selectedTracks.filter((t) => t.resolution !== '8K' && t.resolution !== '4K').length,
    };
  }, [matchedTracks, hideNonSongs, selectedTracks]);

  const isSearching = loadingTmdb || loadingYt;
  const hasActiveResult = Boolean(activeQuery || selectedMovie);

  const handleSubmit = useCallback(
    (e) => {
      e.preventDefault();
      searchAndBuild();
    },
    [searchAndBuild],
  );

  const flashCopy = useCallback((key, text) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? '' : prev)), 1800);
  }, []);

  const handlePlayTrack = useCallback(
    (track) => {
      const movieTitle = selectedMovie?.title || activeQuery || 'Custom Album';
      const movieLang = selectedMovie?.language || (language !== 'all' ? language : '');
      const enrich = (v) => ({
        ...v,
        group: 'Movies',
        category: movieLang,
        type: movieTitle,
      });
      const poolSource = selectedTracks.some((t) => t.youtubeLinkID === track.youtubeLinkID)
        ? selectedTracks
        : visibleTracks;
      onVideoSelect(enrich(track), poolSource.map(enrich));
    },
    [selectedMovie, activeQuery, language, selectedTracks, visibleTracks, onVideoSelect],
  );

  const handlePlayAlbum = useCallback(() => {
    const list = selectedTracks.length > 0 ? selectedTracks : visibleTracks;
    if (list.length === 0) return;
    const movieTitle = selectedMovie?.title || activeQuery || 'Custom Album';
    const movieLang = selectedMovie?.language || (language !== 'all' ? language : '');
    const enrich = (v) => ({
      ...v,
      group: 'Movies',
      category: movieLang,
      type: movieTitle,
    });
    const enriched = list.map(enrich);
    onVideoSelect(enriched[0], enriched);
  }, [selectedTracks, visibleTracks, selectedMovie, activeQuery, language, onVideoSelect]);

  const handlePlaySavedAlbum = useCallback(
    (album) => {
      const vids = album?.movie?.videos || [];
      if (vids.length === 0) return;
      const enrich = (v) => ({
        ...v,
        group: 'Movies',
        category: album.movie.language || '',
        type: album.movie.title || '',
      });
      const enriched = vids.map(enrich);
      onVideoSelect(enriched[0], enriched);
    },
    [onVideoSelect],
  );

  const handleCopyAlbumJson = useCallback(() => {
    const payload = buildCurrentPayload();
    flashCopy('album-json', JSON.stringify({ [payload.key]: payload.movie }, null, 2));
  }, [buildCurrentPayload, flashCopy]);

  const handleCopyConfigSnippet = useCallback(() => {
    const payload = buildCurrentPayload();
    flashCopy(
      'config-json',
      buildMovieConfigSnippet({
        tmdbId: payload.key,
        title: payload.movie.title,
        language: payload.movie.language || 'Telugu',
      }),
    );
  }, [buildCurrentPayload, flashCopy]);

  const displayMovieTitle = selectedMovie?.title || activeQuery;
  const isAlreadyInGallery =
    selectedMovie?.tmdbId && existingMovieIdSet.has(String(selectedMovie.tmdbId));

  return (
    <div className="album-builder" ref={sectionRef}>
      {/* Search Bar */}
      <div className="album-builder__header">
        <div className="album-builder__heading">
          <span className="album-builder__badge">Listed Channels Only · 4K &amp; 8K</span>
          <h3 className="album-builder__title">Search Movie &amp; Build 4K / 8K Album</h3>
          <p className="album-builder__desc">
            Enter any movie name to pull TMDB details and build an album strictly from your{' '}
            <strong>{listedChannelCount} listed channels</strong> (8K &amp; 4K only).
          </p>
        </div>

        {savedAlbums.length > 0 && (
          <button
            type="button"
            className={`album-saved-toggle ${showSavedAlbums ? 'album-saved-toggle--active' : ''}`}
            onClick={() => setShowSavedAlbums((prev) => !prev)}
          >
            Saved Albums ({savedAlbums.length})
          </button>
        )}
      </div>

      <form className="album-search-form" onSubmit={handleSubmit}>
        <div className="album-search-input-wrap">
          <svg
            className="album-search-icon"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Enter movie name (e.g., Pushpa 2, Kantara, Animal, RRR, Jailer)…"
            className="album-search-input"
            aria-label="Movie name"
          />
          {query && (
            <button
              type="button"
              className="album-search-clear"
              onClick={() => setQuery('')}
              aria-label="Clear movie name"
            >
              ✕
            </button>
          )}
        </div>

        <Dropdown
          id="album-builder-lang"
          value={language}
          options={LANG_SELECT_OPTIONS}
          onChange={setLanguage}
          placeholder="Language"
        />

        <div className="suggest-segment" role="group" aria-label="Target resolution">
          {QUALITY_PILLS.map((p) => (
            <button
              key={p.value}
              type="button"
              className={`suggest-segment__btn ${targetQuality === p.value ? 'suggest-segment__btn--active' : ''}`}
              onClick={() => setTargetQuality(p.value)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <button
          type="submit"
          className="suggest-scan-btn album-search-submit"
          disabled={isSearching || !query.trim()}
        >
          {isSearching ? 'Building…' : 'Search & Build'}
        </button>
      </form>

      {/* Saved Custom Albums Drawer */}
      {showSavedAlbums && savedAlbums.length > 0 && (
        <div className="album-saved-panel">
          <div className="album-saved-panel__title">Your Saved 4K / 8K Albums</div>
          <div className="album-saved-grid">
            {savedAlbums.map((album) => (
              <div key={album.key} className="album-saved-card">
                <img
                  src={album.movie.posterUrl || FALLBACK_POSTER}
                  alt={album.movie.title}
                  className="album-saved-card__poster"
                  loading="lazy"
                />
                <div className="album-saved-card__info">
                  <div className="album-saved-card__name" title={album.movie.title}>
                    {album.movie.title}
                  </div>
                  <div className="album-saved-card__meta">
                    {album.count8k > 0 && (
                      <span className="suggest-badge suggest-badge--8k">8K × {album.count8k}</span>
                    )}
                    {album.count4k > 0 && (
                      <span className="suggest-badge suggest-badge--4k">4K × {album.count4k}</span>
                    )}
                    {album.movie.year && <span>{album.movie.year}</span>}
                  </div>
                  <div className="album-saved-card__actions">
                    <button
                      type="button"
                      className="suggest-btn suggest-btn--primary"
                      onClick={() => handlePlaySavedAlbum(album)}
                    >
                      ▶ Play
                    </button>
                    <button
                      type="button"
                      className="suggest-btn"
                      onClick={() => loadSavedAlbum(album)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="suggest-btn"
                      onClick={() =>
                        flashCopy(
                          `saved:${album.key}`,
                          JSON.stringify({ [album.key]: album.movie }, null, 2),
                        )
                      }
                    >
                      {copiedKey === `saved:${album.key}` ? '✓' : 'JSON'}
                    </button>
                    <button
                      type="button"
                      className="suggest-btn suggest-btn--ghost"
                      onClick={() => deleteSavedAlbum(album.key)}
                      title="Delete saved album"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Alerts */}
      {error && <div className="suggest-banner suggest-banner--error album-builder__banner">{error}</div>}
      {notice && <div className="suggest-banner suggest-banner--info album-builder__banner">{notice}</div>}

      {/* Active Album Workspace */}
      {hasActiveResult && (
        <div className="album-workspace">
          {/* TMDB Match Switcher */}
          {tmdbCandidates.length > 1 && (
            <div className="album-candidates">
              <span className="album-candidates__label">TMDB Matches:</span>
              <div className="album-candidates__list">
                {tmdbCandidates.map((cand) => {
                  const active = selectedMovie?.tmdbId === cand.tmdbId;
                  const inLib = existingMovieIdSet.has(String(cand.tmdbId));
                  return (
                    <button
                      key={cand.tmdbId}
                      type="button"
                      className={`album-candidate-chip ${active ? 'album-candidate-chip--active' : ''}`}
                      onClick={() => selectTmdbCandidate(cand)}
                    >
                      <span className="album-candidate-chip__title">{cand.title}</span>
                      {cand.year && <span className="album-candidate-chip__meta">{cand.year}</span>}
                      {cand.language && (
                        <span className="album-candidate-chip__meta">{cand.language}</span>
                      )}
                      {inLib && <span className="album-candidate-chip__lib">In Gallery</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Selected Movie Header */}
          <div className="album-movie-hero">
            <div className="album-movie-hero__poster-wrap">
              <img
                src={selectedMovie?.posterUrl || FALLBACK_POSTER}
                alt={displayMovieTitle}
                className="album-movie-hero__poster"
              />
              {selectedMovie?.language && (
                <span className="suggest-card__lang">{selectedMovie.language}</span>
              )}
              {selectedMovie?.voteAverage > 0 && (
                <span className="suggest-card__rating">
                  ★ {selectedMovie.voteAverage.toFixed(1)}
                </span>
              )}
            </div>

            <div className="album-movie-hero__info">
              <div className="suggest-card__badges">
                <span className="suggest-badge suggest-badge--8k">8K × {counts.c8k}</span>
                <span className="suggest-badge suggest-badge--4k">4K × {counts.c4k}</span>
                {counts.cHd > 0 && (
                  <span className="suggest-badge suggest-badge--neutral">HD × {counts.cHd}</span>
                )}
                <span className="suggest-badge suggest-badge--high">
                  Selected: {selectedTracks.length}
                </span>
                {isAlreadyInGallery && (
                  <span className="suggest-badge suggest-badge--remaster">Already in Gallery</span>
                )}
              </div>

              <h4 className="album-movie-hero__title">{displayMovieTitle}</h4>
              {selectedMovie?.originalTitle &&
                selectedMovie.originalTitle.toLowerCase() !==
                  (selectedMovie.title || '').toLowerCase() && (
                  <div className="suggest-card__orig">{selectedMovie.originalTitle}</div>
                )}

              <div className="suggest-card__meta">
                {selectedMovie?.releaseDate && (
                  <span>{formatFullDate(selectedMovie.releaseDate)}</span>
                )}
                {selectedMovie?.tmdbId && <span>TMDB #{selectedMovie.tmdbId}</span>}
                {searchMeta && (
                  <span>
                    {searchMeta.foundCount} video{searchMeta.foundCount === 1 ? '' : 's'} from{' '}
                    {searchMeta.channelCount} listed channels
                    {searchMeta.upgradedCount > 0
                      ? ` (${searchMeta.upgradedCount} matched catalog 4K/8K)`
                      : ''}
                    {searchMeta.verifiedUltraCount > 0
                      ? ` · ${searchMeta.verifiedUltraCount} verified 4K/8K`
                      : ''}
                    {searchMeta.excludedChannelCount > 0
                      ? ` · ${searchMeta.excludedChannelCount} non-listed filtered out`
                      : ''}{' '}
                    · {formatAgo(searchMeta.fetchedAt)}
                    {searchMeta.fromCache ? ' · cached' : ''}
                    {verifyingRes ? ' · checking exact resolutions…' : ''}
                  </span>
                )}
              </div>

              {selectedMovie?.overview && (
                <p className="album-movie-hero__overview">{selectedMovie.overview}</p>
              )}

              <div className="album-movie-hero__actions">
                <button
                  type="button"
                  className="suggest-btn suggest-btn--primary"
                  onClick={handlePlayAlbum}
                  disabled={selectedTracks.length === 0 && visibleTracks.length === 0}
                >
                  ▶ Play Album ({selectedTracks.length || visibleTracks.length})
                </button>

                <button
                  type="button"
                  className="suggest-btn"
                  onClick={saveAlbumLocally}
                  disabled={matchedTracks.length === 0}
                >
                  ★ Save Album
                </button>

                {isLocal && (
                  <button
                    type="button"
                    className="suggest-btn album-btn--save-lib"
                    onClick={saveAlbumToLibrary}
                    disabled={savingToServer || matchedTracks.length === 0}
                    title="Writes this album directly into src/data/movies.json and src/data/moviesData.json via local server"
                  >
                    {savingToServer ? 'Saving…' : '+ Save to Library'}
                  </button>
                )}

                <button
                  type="button"
                  className="suggest-btn"
                  onClick={() => searchYoutubeForCurrent({ forceRefresh: Boolean(searchMeta) })}
                  disabled={loadingYt || !hasApiKey}
                  title={
                    hasApiKey
                      ? searchMeta
                        ? 'Refresh live YouTube 8K/4K search strictly within your listed channels'
                        : 'Search YouTube strictly within your listed channels for 8K & 4K songs'
                      : 'Add VITE_YOUTUBE_API_KEY in .env.local'
                  }
                >
                  {loadingYt
                    ? 'Searching…'
                    : searchMeta
                      ? '↻ Refresh Search'
                      : 'Search Listed Channels'}
                </button>

                <button
                  type="button"
                  className="suggest-btn"
                  onClick={handleCopyAlbumJson}
                  disabled={matchedTracks.length === 0}
                >
                  {copiedKey === 'album-json' ? '✓ Copied Album JSON' : 'Copy Album JSON'}
                </button>

                <button
                  type="button"
                  className="suggest-btn"
                  onClick={handleCopyConfigSnippet}
                >
                  {copiedKey === 'config-json' ? '✓ Copied' : 'movies.json'}
                </button>

                <button
                  type="button"
                  className="suggest-btn suggest-btn--ghost"
                  onClick={clearBuilder}
                  title="Close album builder"
                >
                  ✕
                </button>
              </div>
            </div>
          </div>

          {/* Track Filter / Selection Toolbar */}
          <div className="album-toolbar">
            <div className="album-toolbar__left">
              <div className="suggest-segment" role="tablist" aria-label="Filter album tracks">
                <button
                  type="button"
                  className={`suggest-segment__btn ${trackFilter === 'ALL' ? 'suggest-segment__btn--active' : ''}`}
                  onClick={() => setTrackFilter('ALL')}
                >
                  All ({counts.all})
                </button>
                <button
                  type="button"
                  className={`suggest-segment__btn ${trackFilter === '8K' ? 'suggest-segment__btn--active' : ''}`}
                  onClick={() => setTrackFilter('8K')}
                >
                  8K ({counts.c8k})
                </button>
                <button
                  type="button"
                  className={`suggest-segment__btn ${trackFilter === '4K' ? 'suggest-segment__btn--active' : ''}`}
                  onClick={() => setTrackFilter('4K')}
                >
                  4K ({counts.c4k})
                </button>
                {counts.cHd > 0 && (
                  <button
                    type="button"
                    className={`suggest-segment__btn ${trackFilter === 'HD' ? 'suggest-segment__btn--active' : ''}`}
                    onClick={() => setTrackFilter('HD')}
                  >
                    HD ({counts.cHd})
                  </button>
                )}
              </div>

              {counts.nonSongs > 0 && (
                <button
                  type="button"
                  className={`album-filter-chip ${hideNonSongs ? 'album-filter-chip--active' : ''}`}
                  onClick={() => setHideNonSongs((prev) => !prev)}
                >
                  {hideNonSongs
                    ? `Hiding ${counts.nonSongs} trailers/jukeboxes`
                    : `Showing all (+${counts.nonSongs})`}
                </button>
              )}
            </div>

            <div className="album-toolbar__right">
              <div className="album-quick-select">
                <button
                  type="button"
                  className="suggest-link-btn"
                  onClick={() => selectTracksBatch(visibleTracks.map((t) => t.youtubeLinkID))}
                >
                  All
                </button>
                <span className="album-dot">·</span>
                <button
                  type="button"
                  className="suggest-link-btn"
                  onClick={() =>
                    selectTracksBatch(
                      visibleTracks
                        .filter((t) => t.resolution === '8K')
                        .map((t) => t.youtubeLinkID),
                    )
                  }
                >
                  8K
                </button>
                <span className="album-dot">·</span>
                <button
                  type="button"
                  className="suggest-link-btn"
                  onClick={() =>
                    selectTracksBatch(
                      visibleTracks
                        .filter((t) => t.resolution === '4K')
                        .map((t) => t.youtubeLinkID),
                    )
                  }
                >
                  4K
                </button>
                <span className="album-dot">·</span>
                <button
                  type="button"
                  className="suggest-link-btn"
                  onClick={() => selectTracksBatch([])}
                >
                  Clear
                </button>
              </div>

              <Dropdown
                id="album-track-sort"
                value={trackSort}
                options={TRACK_SORT_OPTIONS}
                onChange={setTrackSort}
                placeholder="Sort"
              />
            </div>
          </div>

          {/* Tracks List */}
          {isSearching && visibleTracks.length === 0 ? (
            <div className="album-empty">
              Searching TMDB and YouTube for <strong>{displayMovieTitle}</strong> 8K &amp; 4K
              songs…
            </div>
          ) : visibleTracks.length === 0 ? (
            <div className="album-empty">
              <div>
                No {trackFilter === 'ALL' ? '8K / 4K' : trackFilter} songs found from your listed
                channels for <strong>{displayMovieTitle}</strong>.
              </div>
              {searchMeta && (
                <div className="album-empty__hint">
                  Searched &ldquo;{searchMeta.searchTerm || displayMovieTitle}&rdquo; ·{' '}
                  {searchMeta.foundCount} 4K/8K on listed channels · {searchMeta.nonUltraCount || 0}{' '}
                  without 4K/8K tag · {searchMeta.excludedChannelCount || 0} from non-listed
                  channels
                </div>
              )}
              {hideNonSongs && counts.nonSongs > 0 && (
                <button
                  type="button"
                  className="suggest-btn"
                  onClick={() => setHideNonSongs(false)}
                >
                  Show {counts.nonSongs} hidden promo/teaser/jukebox{' '}
                  {counts.nonSongs === 1 ? 'video' : 'videos'}
                </button>
              )}
              {hasApiKey && !searchMeta && (
                <button
                  type="button"
                  className="suggest-scan-btn"
                  onClick={() => searchYoutubeForCurrent({ forceRefresh: false })}
                >
                  Search Listed Channels
                </button>
              )}
              {trackFilter !== 'ALL' && (
                <button
                  type="button"
                  className="suggest-btn"
                  onClick={() => setTrackFilter('ALL')}
                >
                  Show All Qualities
                </button>
              )}
            </div>
          ) : (
            <div className="album-tracks">
              {visibleTracks.map((track) => {
                const checked = selectedIds.has(track.youtubeLinkID);
                const ytUrl = `https://www.youtube.com/watch?v=${track.youtubeLinkID}`;
                const vidCopied = copiedKey === `track:${track.youtubeLinkID}`;

                return (
                  <div
                    key={track.youtubeLinkID}
                    className={`album-track ${checked ? 'album-track--selected' : ''} ${track.isNonSong ? 'album-track--muted' : ''}`}
                  >
                    <label className="album-track__check" aria-label={`Include ${track.title}`}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleTrack(track.youtubeLinkID)}
                      />
                    </label>

                    <img
                      src={
                        track.thumbnail ||
                        `https://img.youtube.com/vi/${track.youtubeLinkID}/mqdefault.jpg`
                      }
                      alt=""
                      className="suggest-song__thumb"
                      loading="lazy"
                    />

                    <div className="suggest-song__info">
                      <div className="suggest-song__title" title={track.title}>
                        {track.title}
                      </div>
                      <div className="suggest-song__meta">
                        <span
                          className={`suggest-song__res suggest-song__res--${track.resolution.toLowerCase()}`}
                        >
                          {track.resolution}
                        </span>
                        {track.duration && <span>{track.duration}</span>}
                        {track.channelTitle && <span>{track.channelTitle}</span>}
                        {track.viewCount > 0 && <span>{formatViews(track.viewCount)}</span>}
                        {track.date && <span>{formatRelativeDate(track.date)}</span>}
                        <span className="album-track__source">
                          {track.source === 'both'
                            ? 'Scan + Search'
                            : track.source === 'channel'
                              ? 'Channel Scan'
                              : 'Listed Channel'}
                        </span>
                        {track.matchReason && (
                          <span className="suggest-reason-chip">{track.matchReason}</span>
                        )}
                        {track.inLibrary && (
                          <span className="suggest-song__in-lib">In library</span>
                        )}
                        {track.isNonSong && (
                          <span className="album-track__flag">Trailer / Non-song</span>
                        )}
                      </div>
                    </div>

                    <div className="suggest-song__btns">
                      <button
                        type="button"
                        className="suggest-song__btn suggest-song__btn--play"
                        onClick={() => handlePlayTrack(track)}
                        title="Play"
                      >
                        ▶
                      </button>
                      <button
                        type="button"
                        className="suggest-song__btn"
                        onClick={() => flashCopy(`track:${track.youtubeLinkID}`, ytUrl)}
                        title="Copy YouTube URL"
                      >
                        {vidCopied ? '✓' : '⎘'}
                      </button>
                      <a
                        href={ytUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="suggest-song__btn"
                        title="Open on YouTube"
                      >
                        ↗
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Selection summary footer */}
          {visibleTracks.length > 0 && (
            <div className="album-workspace__footer">
              <span>
                <strong>{selectedTracks.length}</strong> selected (
                {counts.selected8k} × 8K, {counts.selected4k} × 4K
                {counts.selectedHd > 0 ? `, ${counts.selectedHd} × HD` : ''}) out of{' '}
                {matchedTracks.length} candidates
              </span>
              {selectedTracks.length > 0 && (
                <button
                  type="button"
                  className="suggest-link-btn"
                  onClick={handlePlayAlbum}
                >
                  ▶ Play selected album →
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
