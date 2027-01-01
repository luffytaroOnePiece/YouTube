import React, { useState, useMemo, useCallback, lazy, Suspense } from 'react';
import SingerCard from './SingerCard';
import VideoGrid from '../VideoGrid';
import Dropdown from '../Dropdown';
import rawSingersData from '../../data/singers.json';
import '../../styles/singers/Singers.css';

const SingerDetail = lazy(() => import('./SingerDetail'));

const VIEW_OPTIONS = [
  { value: 'Albums', label: 'Albums' },
  { value: 'Flat', label: 'Flat' }
];

const RESOLUTION_OPTIONS = [
  { value: 'All Quality', label: 'All Quality' },
  { value: '8K', label: '8K Ultra' },
  { value: '4K', label: '4K' }
];

const FLAT_ONLY_SORTS = new Set(['Most Views', 'Newest First', 'Oldest First']);
const TITLE_NOISE_REGEX = /\s*[([]\s*(official\s*(music\s*)?video|official\s*audio|official\s*hd\s*video|music\s*video|video|visualizer|lyric\s*video|audio|4k|hd|remastered)[)\]]/gi;
const GENERIC_PREFIX_REGEX = /^[^-–—:]+[-–—:]\s*/;

// Build static singers.json lookup once at module load
const RAW_SINGERS_MAP = new Map();
const RAW_SINGERS_LIST = [];
if (rawSingersData && typeof rawSingersData === 'object') {
  for (const [category, list] of Object.entries(rawSingersData)) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const entry = { ...item, category };
      RAW_SINGERS_LIST.push(entry);
      if (item.id) RAW_SINGERS_MAP.set(String(item.id), entry);
      if (item.name) RAW_SINGERS_MAP.set(item.name.toLowerCase().trim(), entry);
    }
  }
}

function formatCompactNumber(count) {
  if (!count) return '0';
  if (count >= 1_000_000_000) return `${(count / 1_000_000_000).toFixed(1)}B`;
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return count.toLocaleString();
}

function cleanSongTitle(title, artistName = '') {
  if (!title) return '';
  let clean = title;
  if (artistName) {
    const artistLower = artistName.toLowerCase();
    const escaped = artistName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const prefixRegex = new RegExp(`^${escaped}\\s*[-–—:]\\s*`, 'i');
    clean = clean.replace(prefixRegex, '');
    clean = clean.replace(GENERIC_PREFIX_REGEX, (match) => (
      match.toLowerCase().includes(artistLower) ? '' : match
    ));
  }
  clean = clean.replace(TITLE_NOISE_REGEX, '').trim();
  return clean || title;
}

function toTimestamp(dateStr) {
  if (!dateStr) return 0;
  const ms = Date.parse(dateStr);
  return Number.isNaN(ms) ? 0 : ms;
}

function cssUrl(url) {
  if (!url) return 'none';
  return `url("${String(url).replace(/"/g, '\\"')}")`;
}

export default function SingersSection({ singersData, onVideoSelect, onOpenSinger, searchQuery = '' }) {
  const [activeCategory, setActiveCategory] = useState('All');
  const [activeGenre, setActiveGenre] = useState('All');
  const [activeSort, setActiveSort] = useState('Name (A-Z)');
  const [viewMode, setViewMode] = useState('Albums');
  const [activeLetter, setActiveLetter] = useState('All');
  const [activeResolution, setActiveResolution] = useState('All Quality');
  const [activeSongType, setActiveSongType] = useState('All'); // 'All', 'Normal', 'Live'
  const [selectedSinger, setSelectedSinger] = useState(null);
  const [randomSeed, setRandomSeed] = useState(() => Math.random());

  const handleViewModeChange = useCallback((mode) => {
    setViewMode(mode);
    if (mode !== 'Flat') {
      setActiveSort((prev) => (FLAT_ONLY_SORTS.has(prev) ? 'Name (A-Z)' : prev));
    }
  }, []);

  const handleResetFilters = useCallback(() => {
    setActiveCategory('All');
    setActiveGenre('All');
    setActiveLetter('All');
    setActiveResolution('All Quality');
    setActiveSongType('All');
  }, []);

  // Merge singersData with latest customImage overrides & un-fetched entries from singers.json
  const allSingers = useMemo(() => {
    const result = [];
    const seenKeys = new Set();

    if (singersData?.singers) {
      for (const [category, singers] of Object.entries(singersData.singers)) {
        if (!Array.isArray(singers)) continue;
        for (const s of singers) {
          const raw = (s.id && RAW_SINGERS_MAP.get(String(s.id)))
            || (s.name && RAW_SINGERS_MAP.get(s.name.toLowerCase().trim()));
          const customImage = raw?.customImage || s.customImage || null;
          const profileUrl = customImage || s.profileUrl || null;
          if (s.id) seenKeys.add(String(s.id));
          if (s.name) seenKeys.add(s.name.toLowerCase().trim());

          result.push({
            ...s,
            category: raw?.category || category,
            genre: raw?.Genre || s.genre || '',
            customImage,
            profileUrl,
          });
        }
      }
    }

    for (const raw of RAW_SINGERS_LIST) {
      const keyId = raw.id ? String(raw.id) : null;
      const keyName = raw.name ? raw.name.toLowerCase().trim() : null;
      if ((keyId && seenKeys.has(keyId)) || (keyName && seenKeys.has(keyName))) {
        continue;
      }
      result.push({
        id: raw.id || '',
        name: raw.name || '',
        genre: raw.Genre || '',
        category: raw.category || 'Other',
        customImage: raw.customImage || null,
        profileUrl: raw.customImage || null,
        biography: '',
        birthday: '',
        placeOfBirth: '',
        knownForDepartment: '',
        youtubePlaylistId: raw.YoutubePlaylistID || '',
        livePlaylistId: raw.LivePlaylistID || '',
        videos: [],
        liveVideos: [],
      });
    }

    return result;
  }, [singersData]);

  // Single pass for available letters, categories, genres, and overview stats
  const { availableLetters, categories, genres, stats } = useMemo(() => {
    const letters = new Set();
    const catMap = {};
    const genreMap = {};
    let totalSongs = 0;
    let totalLive = 0;
    let totalViews = 0;
    let totalDurationSec = 0;

    for (const s of allSingers) {
      const first = (s.name || '').trim().charAt(0).toUpperCase();
      if (first && first >= 'A' && first <= 'Z') {
        letters.add(first);
      }
      const cat = s.category || 'Other';
      catMap[cat] = (catMap[cat] || 0) + 1;

      const genre = s.genre || 'Other';
      genreMap[genre] = (genreMap[genre] || 0) + 1;

      const vids = s.videos;
      const liveVids = s.liveVideos;
      if (vids) {
        totalSongs += vids.length;
        for (let i = 0; i < vids.length; i++) {
          totalViews += Number(vids[i].viewCount) || 0;
          totalDurationSec += vids[i].durationSec || 0;
        }
      }
      if (liveVids) {
        totalLive += liveVids.length;
        for (let i = 0; i < liveVids.length; i++) {
          totalViews += Number(liveVids[i].viewCount) || 0;
          totalDurationSec += liveVids[i].durationSec || 0;
        }
      }
    }

    const hours = Math.floor(totalDurationSec / 3600);
    const mins = Math.floor((totalDurationSec % 3600) / 60);
    const duration = hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

    return {
      availableLetters: Array.from(letters).sort(),
      categories: Object.entries(catMap).sort((a, b) => b[1] - a[1]),
      genres: Object.entries(genreMap).sort((a, b) => b[1] - a[1]),
      stats: {
        artists: allSingers.length,
        songs: totalSongs,
        live: totalLive,
        views: totalViews,
        duration,
      },
    };
  }, [allSingers]);

  // Featured artist spotlight candidates (artists with image and songs)
  const spotlightCandidates = useMemo(
    () => allSingers.filter((s) => (
      (s.customImage || s.profileUrl)
      && ((s.videos?.length || 0) + (s.liveVideos?.length || 0)) > 0
    )),
    [allSingers]
  );

  // Random artist per session / reload (with manual shuffle support)
  const featuredArtist = useMemo(() => {
    if (spotlightCandidates.length === 0) return allSingers[0] || null;
    const index = Math.floor(randomSeed * spotlightCandidates.length) % spotlightCandidates.length;
    return spotlightCandidates[index];
  }, [spotlightCandidates, randomSeed, allSingers]);

  // Sorted tracks + top 3 + aggregate stats for spotlight artist
  const { spotlightSortedSongs, spotlightTopSongs, spotlightStats } = useMemo(() => {
    if (!featuredArtist) {
      return { spotlightSortedSongs: [], spotlightTopSongs: [], spotlightStats: null };
    }
    const normal = (featuredArtist.videos || []).map((v) => ({ ...v, isLive: false }));
    const live = (featuredArtist.liveVideos || []).map((v) => ({ ...v, isLive: true }));
    const combined = [...normal, ...live];
    let views = 0;
    for (let i = 0; i < combined.length; i++) {
      views += Number(combined[i].viewCount) || 0;
    }
    combined.sort((a, b) => (Number(b.viewCount) || 0) - (Number(a.viewCount) || 0));
    return {
      spotlightSortedSongs: combined,
      spotlightTopSongs: combined.slice(0, 3),
      spotlightStats: {
        songs: normal.length,
        live: live.length,
        total: combined.length,
        views,
      },
    };
  }, [featuredArtist]);

  const handleShuffleSpotlight = useCallback(() => {
    setRandomSeed((prev) => {
      if (spotlightCandidates.length <= 1) return prev;
      const currentIdx = Math.floor(prev * spotlightCandidates.length) % spotlightCandidates.length;
      let next = Math.random();
      if (Math.floor(next * spotlightCandidates.length) % spotlightCandidates.length === currentIdx) {
        next = (currentIdx + 1) / spotlightCandidates.length;
      }
      return next;
    });
  }, [spotlightCandidates.length]);

  // Filter and sort artists
  const filteredSingers = useMemo(() => {
    let result = allSingers;

    if (activeLetter !== 'All') {
      result = result.filter((s) => (
        (s.name || '').trim().toUpperCase().startsWith(activeLetter)
      ));
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      result = result.filter((s) => s.name && s.name.toLowerCase().includes(q));
    }

    if (activeCategory !== 'All') {
      result = result.filter((s) => (s.category || 'Other') === activeCategory);
    }

    if (activeGenre !== 'All') {
      result = result.filter((s) => (s.genre || 'Other') === activeGenre);
    }

    return [...result].sort((a, b) => {
      if (activeSort === 'Name (A-Z)') {
        return (a.name || '').localeCompare(b.name || '');
      }
      if (activeSort === 'Name (Z-A)') {
        return (b.name || '').localeCompare(a.name || '');
      }
      if (activeSort === 'Most Songs') {
        const countA = (a.videos?.length || 0) + (a.liveVideos?.length || 0);
        const countB = (b.videos?.length || 0) + (b.liveVideos?.length || 0);
        return countB - countA;
      }
      return 0;
    });
  }, [allSingers, activeLetter, activeCategory, activeGenre, searchQuery, activeSort]);

  const flattenedVideos = useMemo(() => {
    if (viewMode !== 'Flat') return [];

    const videos = [];
    for (const singer of filteredSingers) {
      if (activeSongType === 'All' || activeSongType === 'Normal') {
        const vids = singer.videos || [];
        for (let i = 0; i < vids.length; i++) {
          const v = vids[i];
          const res = v.resolution === '8K' ? '8K' : v.resolution === '4K' ? '4K' : 'Other';
          if (activeResolution === 'All Quality' || activeResolution === res) {
            videos.push({
              ...v,
              group: 'Singers',
              category: singer.category || '',
              type: singer.name || '',
              isLive: false,
              resolution: v.resolution || '',
            });
          }
        }
      }

      if (activeSongType === 'All' || activeSongType === 'Live') {
        const liveVids = singer.liveVideos || [];
        for (let i = 0; i < liveVids.length; i++) {
          const v = liveVids[i];
          const res = v.resolution === '8K' ? '8K' : v.resolution === '4K' ? '4K' : 'Other';
          if (activeResolution === 'All Quality' || activeResolution === res) {
            videos.push({
              ...v,
              group: 'Singers',
              category: singer.category || '',
              type: `${singer.name} (Live)`,
              isLive: true,
              resolution: v.resolution || '',
            });
          }
        }
      }
    }

    if (activeSort === 'Most Views') {
      videos.sort((a, b) => (Number(b.viewCount) || 0) - (Number(a.viewCount) || 0));
    } else if (activeSort === 'Newest First' || activeSort === 'Oldest First') {
      // Precompute timestamps once instead of parsing dates inside every comparison
      const tsMap = new Map();
      for (let i = 0; i < videos.length; i++) {
        const d = videos[i].date;
        if (d && !tsMap.has(d)) tsMap.set(d, toTimestamp(d));
      }
      const dir = activeSort === 'Newest First' ? -1 : 1;
      videos.sort((a, b) => dir * ((tsMap.get(a.date) || 0) - (tsMap.get(b.date) || 0)));
    } else if (activeSort === 'Name (A-Z)') {
      videos.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    } else if (activeSort === 'Name (Z-A)') {
      videos.sort((a, b) => (b.title || '').localeCompare(a.title || ''));
    }

    return videos;
  }, [filteredSingers, viewMode, activeResolution, activeSongType, activeSort]);

  const categoryOptions = useMemo(() => [
    { value: 'All', label: 'All Categories', count: allSingers.length },
    ...categories.map(([cat, count]) => ({ value: cat, label: cat, count }))
  ], [allSingers.length, categories]);

  const genreOptions = useMemo(() => [
    { value: 'All', label: 'All Genders', count: allSingers.length },
    ...genres.map(([genre, count]) => ({ value: genre, label: genre, count }))
  ], [allSingers.length, genres]);

  const songTypeOptions = useMemo(() => {
    let normalCount = 0;
    let liveCount = 0;
    for (const s of filteredSingers) {
      normalCount += s.videos?.length || 0;
      liveCount += s.liveVideos?.length || 0;
    }
    return [
      { value: 'All', label: 'All Songs', count: normalCount + liveCount },
      { value: 'Normal', label: 'Normal Videos', count: normalCount },
      { value: 'Live', label: 'Live Songs', count: liveCount },
    ];
  }, [filteredSingers]);

  const sortOptions = useMemo(() => [
    { value: 'Name (A-Z)', label: 'Name (A-Z)' },
    { value: 'Name (Z-A)', label: 'Name (Z-A)' },
    { value: 'Most Songs', label: 'Most Songs' },
    ...(viewMode === 'Flat' ? [
      { value: 'Most Views', label: 'Most Views' },
      { value: 'Newest First', label: 'Newest First' },
      { value: 'Oldest First', label: 'Oldest First' },
    ] : []),
  ], [viewMode]);

  const resolvedSelectedSinger = useMemo(() => {
    if (!selectedSinger) return null;
    return allSingers.find((s) => (
      (s.id && s.id === selectedSinger.id) || s.name === selectedSinger.name
    )) || selectedSinger;
  }, [selectedSinger, allSingers]);

  const handleSingerClick = useCallback((singer) => {
    if (onOpenSinger) {
      onOpenSinger(singer);
    } else {
      setSelectedSinger(singer);
    }
  }, [onOpenSinger]);

  const handleCloseDetail = useCallback(() => {
    setSelectedSinger(null);
  }, []);

  const handleVideoSelect = useCallback((video, album) => {
    setSelectedSinger(null);
    onVideoSelect(video, album);
  }, [onVideoSelect]);

  const handleFlatVideoSelect = useCallback((video) => {
    onVideoSelect(video, flattenedVideos);
  }, [onVideoSelect, flattenedVideos]);

  // Quick play from card or spotlight track
  const handleQuickPlay = useCallback((singer, video, customQueue = null) => {
    const enrich = (v) => ({
      ...v,
      group: 'Singers',
      category: singer.category || '',
      type: v.isLive ? `${singer.name} (Live)` : (singer.name || ''),
    });
    const queue = customQueue
      || [
        ...(singer.videos || []).map((v) => ({ ...v, isLive: false })),
        ...(singer.liveVideos || []).map((v) => ({ ...v, isLive: true })),
      ];
    onVideoSelect(enrich(video), queue.map(enrich));
  }, [onVideoSelect]);

  const hasLocalFilters = (
    activeCategory !== 'All'
    || activeGenre !== 'All'
    || activeLetter !== 'All'
    || (viewMode === 'Flat' && (activeResolution !== 'All Quality' || activeSongType !== 'All'))
  );

  const featuredImage = featuredArtist?.customImage || featuredArtist?.profileUrl;

  if (allSingers.length === 0) return null;

  return (
    <section className="singers-section">
      {/* Header */}
      <div className="singers-section__header">
        <span className="singers-section__icon" aria-hidden="true">🎤</span>
        <span className="singers-section__title">Singers</span>
        <div className="singers-section__line" />
      </div>

      {/* Featured Artist Hero Banner (Spotlight) */}
      {featuredArtist && viewMode === 'Albums' && !searchQuery.trim() && (
        <div className="singers-spotlight">
          {featuredImage && (
            <div
              className="singers-spotlight__backdrop"
              style={{ backgroundImage: cssUrl(featuredImage) }}
              aria-hidden="true"
            />
          )}
          <div className="singers-spotlight__overlay" aria-hidden="true" />
          <div className="singers-spotlight__content">
            <div
              className="singers-spotlight__avatar-container"
              onClick={() => handleSingerClick(featuredArtist)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleSingerClick(featuredArtist);
                }
              }}
              title={`View ${featuredArtist.name}`}
              aria-label={`View ${featuredArtist.name} profile`}
            >
              {featuredImage && (
                <div
                  className="singers-spotlight__avatar-glow"
                  style={{ backgroundImage: cssUrl(featuredImage) }}
                  aria-hidden="true"
                />
              )}
              <div className="singers-spotlight__avatar-wrap">
                {featuredImage ? (
                  <img
                    className="singers-spotlight__avatar"
                    src={featuredImage}
                    alt={featuredArtist.name}
                    loading="eager"
                    decoding="async"
                    fetchPriority="high"
                  />
                ) : (
                  <div className="singers-spotlight__avatar-fallback" aria-hidden="true">🎤</div>
                )}
              </div>
            </div>

            <div className="singers-spotlight__info">
              <div className="singers-spotlight__badge-row">
                <span className="singers-spotlight__tag">★ Spotlight Artist</span>
                {featuredArtist.category && (
                  <span className="singers-spotlight__tag singers-spotlight__tag--category">
                    {featuredArtist.category}
                  </span>
                )}
              </div>
              <h2 className="singers-spotlight__name">{featuredArtist.name}</h2>

              {spotlightStats && spotlightStats.total > 0 && (
                <div className="singers-spotlight__meta">
                  <span>{spotlightStats.total} {spotlightStats.total === 1 ? 'track' : 'tracks'}</span>
                  {spotlightStats.live > 0 && (
                    <>
                      <span className="singers-spotlight__meta-dot" aria-hidden="true">•</span>
                      <span className="singers-spotlight__meta-live">{spotlightStats.live} live</span>
                    </>
                  )}
                  {spotlightStats.views > 0 && (
                    <>
                      <span className="singers-spotlight__meta-dot" aria-hidden="true">•</span>
                      <span>{formatCompactNumber(spotlightStats.views)} views</span>
                    </>
                  )}
                </div>
              )}

              {featuredArtist.biography && (
                <p className="singers-spotlight__bio">{featuredArtist.biography}</p>
              )}

              <div className="singers-spotlight__actions">
                <button
                  type="button"
                  className="singers-spotlight__btn singers-spotlight__btn--play"
                  disabled={spotlightTopSongs.length === 0}
                  onClick={() => {
                    if (spotlightTopSongs.length > 0) {
                      handleQuickPlay(featuredArtist, spotlightTopSongs[0], spotlightSortedSongs);
                    }
                  }}
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                  Play Top Songs
                </button>
                <button
                  type="button"
                  className="singers-spotlight__btn singers-spotlight__btn--view"
                  onClick={() => handleSingerClick(featuredArtist)}
                >
                  View Profile
                </button>
              </div>
            </div>

            {/* Right side: Top 3 songs */}
            {spotlightTopSongs.length > 0 && (
              <div className="singers-spotlight__top-songs">
                <div className="singers-spotlight__top-songs-header">
                  <div className="singers-spotlight__top-songs-label">
                    <span className="singers-spotlight__top-songs-dot" aria-hidden="true" />
                    <span>POPULAR TRACKS</span>
                  </div>
                  <span className="singers-spotlight__top-songs-count">Top {spotlightTopSongs.length}</span>
                </div>
                <div className="singers-spotlight__top-songs-list">
                  {spotlightTopSongs.map((track, i) => {
                    const cleanTitle = cleanSongTitle(track.title, featuredArtist.name);
                    return (
                      <button
                        key={`${track.youtubeLinkID}-${i}`}
                        type="button"
                        className="singers-spotlight__track-card"
                        onClick={() => handleQuickPlay(featuredArtist, track, spotlightSortedSongs)}
                        title={`Play "${cleanTitle}"`}
                      >
                        <div className="singers-spotlight__track-num-wrap" aria-hidden="true">
                          <span className="singers-spotlight__track-num">0{i + 1}</span>
                          <span className="singers-spotlight__track-play-icon">
                            <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor">
                              <path d="M8 5v14l11-7z" />
                            </svg>
                          </span>
                        </div>

                        <div className="singers-spotlight__track-details">
                          <span className="singers-spotlight__track-name">{cleanTitle}</span>
                          <div className="singers-spotlight__track-sub">
                            {track.viewCount != null && Number(track.viewCount) > 0 && (
                              <span className="singers-spotlight__track-views">
                                {formatCompactNumber(Number(track.viewCount))} plays
                              </span>
                            )}
                            {track.duration && (
                              <>
                                <span className="singers-spotlight__track-sep" aria-hidden="true">•</span>
                                <span className="singers-spotlight__track-duration">{track.duration}</span>
                              </>
                            )}
                            {track.isLive && (
                              <span className="singers-spotlight__track-live">LIVE</span>
                            )}
                          </div>
                        </div>

                        <div className="singers-spotlight__track-action" aria-hidden="true">
                          <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor">
                            <path d="M8 5v14l11-7z" />
                          </svg>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="singers-spotlight__top-controls">
              <button
                type="button"
                className="singers-spotlight__shuffle-btn"
                onClick={handleShuffleSpotlight}
                title="Shuffle spotlight artist"
                aria-label="Pick another random spotlight artist"
              >
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="16 3 21 3 21 8" />
                  <line x1="4" y1="20" x2="21" y2="3" />
                  <polyline points="21 16 21 21 16 21" />
                  <line x1="15" y1="15" x2="21" y2="21" />
                  <line x1="4" y1="4" x2="9" y2="9" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stats Overview Bar */}
      <div className="singers-stats-bar">
        <div className="singers-stats-bar__item">
          <span className="singers-stats-bar__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </span>
          <span className="singers-stats-bar__value">{stats.artists}</span>
          <span className="singers-stats-bar__label">Artists</span>
        </div>
        <div className="singers-stats-bar__divider" aria-hidden="true" />
        <div className="singers-stats-bar__item">
          <span className="singers-stats-bar__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 18V5l12-2v13" />
              <circle cx="6" cy="18" r="3" />
              <circle cx="18" cy="16" r="3" />
            </svg>
          </span>
          <span className="singers-stats-bar__value">{stats.songs + stats.live}</span>
          <span className="singers-stats-bar__label">Songs</span>
        </div>
        <div className="singers-stats-bar__divider" aria-hidden="true" />
        <div className="singers-stats-bar__item">
          <span className="singers-stats-bar__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          </span>
          <span className="singers-stats-bar__value">{formatCompactNumber(stats.views)}</span>
          <span className="singers-stats-bar__label">Views</span>
        </div>
        <div className="singers-stats-bar__divider" aria-hidden="true" />
        <div className="singers-stats-bar__item">
          <span className="singers-stats-bar__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </span>
          <span className="singers-stats-bar__value">{stats.duration}</span>
          <span className="singers-stats-bar__label">Duration</span>
        </div>
        {stats.live > 0 && (
          <>
            <div className="singers-stats-bar__divider" aria-hidden="true" />
            <div className="singers-stats-bar__item singers-stats-bar__item--live">
              <span className="singers-stats-bar__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="23 7 16 12 23 17 23 7" />
                  <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                </svg>
              </span>
              <span className="singers-stats-bar__value">{stats.live}</span>
              <span className="singers-stats-bar__label">Live</span>
            </div>
          </>
        )}
      </div>

      {/* Alphabet Quick Jump Bar (Albums view) */}
      {viewMode === 'Albums' && availableLetters.length > 3 && (
        <div className="singers-alphabet-bar" role="group" aria-label="Filter singers by starting letter">
          <button
            type="button"
            className={`singers-alphabet-btn ${activeLetter === 'All' ? 'singers-alphabet-btn--active' : ''}`}
            onClick={() => setActiveLetter('All')}
            aria-pressed={activeLetter === 'All'}
          >
            All
          </button>
          {availableLetters.map((letter) => (
            <button
              key={letter}
              type="button"
              className={`singers-alphabet-btn ${activeLetter === letter ? 'singers-alphabet-btn--active' : ''}`}
              onClick={() => setActiveLetter(letter)}
              aria-pressed={activeLetter === letter}
            >
              {letter}
            </button>
          ))}
        </div>
      )}

      {/* Controls row */}
      <div className="singers-section__controls">
        {categories.length > 1 && (
          <div className="singers-section__dropdown">
            <Dropdown
              id="singer-category-select"
              value={activeCategory}
              options={categoryOptions}
              onChange={setActiveCategory}
              placeholder="All Categories"
            />
          </div>
        )}

        <div className="singers-section__controls-right">
          {genres.length > 1 && (
            <div className="singers-section__sort">
              <span className="singers-section__sort-label">Gender:</span>
              <Dropdown
                id="singer-genre-select"
                value={activeGenre}
                options={genreOptions}
                onChange={setActiveGenre}
                placeholder="All Genders"
              />
            </div>
          )}

          {viewMode === 'Flat' && (
            <div className="singers-section__sort">
              <span className="singers-section__sort-label">Type:</span>
              <Dropdown
                id="singer-type-select"
                value={activeSongType}
                options={songTypeOptions}
                onChange={setActiveSongType}
                placeholder="All Songs"
              />
            </div>
          )}

          {viewMode === 'Flat' && (
            <div className="singers-section__sort">
              <span className="singers-section__sort-label">Quality:</span>
              <Dropdown
                id="singer-res-select"
                value={activeResolution}
                options={RESOLUTION_OPTIONS}
                onChange={setActiveResolution}
                placeholder="All Quality"
              />
            </div>
          )}

          <div className="singers-section__sort">
            <span className="singers-section__sort-label">Sort by:</span>
            <Dropdown
              id="singer-sort-select"
              value={activeSort}
              options={sortOptions}
              onChange={setActiveSort}
              placeholder="Sort by"
            />
          </div>

          <div className="singers-section__sort">
            <span className="singers-section__sort-label">View:</span>
            <Dropdown
              id="singer-view-select"
              value={viewMode}
              options={VIEW_OPTIONS}
              onChange={handleViewModeChange}
              placeholder="View Mode"
            />
          </div>
        </div>
      </div>

      {/* Filtered count indicator */}
      {(hasLocalFilters || searchQuery.trim()) && (
        <div className="singers-section__filter-info">
          <span className="singers-section__filter-count">
            {viewMode === 'Albums'
              ? `Showing ${filteredSingers.length} of ${allSingers.length} artists`
              : `Showing ${flattenedVideos.length} songs from ${filteredSingers.length} artists`}
            {activeLetter !== 'All' && ` • "${activeLetter}"`}
          </span>
          {hasLocalFilters && (
            <button
              type="button"
              className="singers-section__clear-filters"
              onClick={handleResetFilters}
            >
              Reset Filters
            </button>
          )}
        </div>
      )}

      {/* Content Grid */}
      {viewMode === 'Albums' ? (
        filteredSingers.length > 0 ? (
          <div className="singers-section__grid">
            {filteredSingers.map((singer, index) => (
              <SingerCard
                key={singer.id || singer.name}
                singer={singer}
                onClick={handleSingerClick}
                onQuickPlay={handleQuickPlay}
                index={index}
              />
            ))}
          </div>
        ) : (
          <div className="singers-section__empty">
            <div className="singers-section__empty-icon" aria-hidden="true">🎤</div>
            <p className="singers-section__empty-text">No singers found for this filter.</p>
            <p className="singers-section__empty-hint">Try adjusting your search or filters.</p>
            {hasLocalFilters && (
              <button
                type="button"
                className="singers-section__empty-reset"
                onClick={handleResetFilters}
              >
                Reset Filters
              </button>
            )}
          </div>
        )
      ) : (
        flattenedVideos.length > 0 ? (
          <VideoGrid
            videos={flattenedVideos}
            onVideoSelect={handleFlatVideoSelect}
            gridColumns={3}
          />
        ) : (
          <div className="singers-section__empty">
            <div className="singers-section__empty-icon" aria-hidden="true">🎤</div>
            <p className="singers-section__empty-text">No videos found for this filter.</p>
            <p className="singers-section__empty-hint">Try adjusting your search or filters.</p>
            {hasLocalFilters && (
              <button
                type="button"
                className="singers-section__empty-reset"
                onClick={handleResetFilters}
              >
                Reset Filters
              </button>
            )}
          </div>
        )
      )}

      {/* Singer Detail Modal */}
      {resolvedSelectedSinger && (
        <Suspense fallback={null}>
          <SingerDetail
            key={resolvedSelectedSinger.id || resolvedSelectedSinger.name}
            singer={resolvedSelectedSinger}
            allSingers={allSingers}
            onClose={handleCloseDetail}
            onVideoSelect={handleVideoSelect}
            onSingerClick={handleSingerClick}
          />
        </Suspense>
      )}
    </section>
  );
}
