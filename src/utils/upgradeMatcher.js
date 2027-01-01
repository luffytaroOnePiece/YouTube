const NOISE_WORDS = new Set([
  'official',
  'video',
  'videos',
  'song',
  'songs',
  'full',
  '8k',
  '4k',
  '2k',
  '1080p',
  '720p',
  '480p',
  'hd',
  'uhd',
  'ultra',
  'hdr',
  'hdr10',
  'dolby',
  'vision',
  'atmos',
  '60fps',
  '120fps',
  '30fps',
  '24fps',
  'fps',
  '2160p',
  '4320p',
  'music',
  'remastered',
  'remaster',
  'restored',
  'upscaled',
  'version',
  'extended',
  'the',
  'a',
  'an',
  'of',
  'in',
  'on',
  'at',
  'to',
  'by',
  'for',
  'with',
  'from',
  'and',
  'movie',
  'film',
  'cinema',
  'telugu',
  'tamil',
  'hindi',
  'malayalam',
  'kannada',
  'english',
  'original',
  'motion',
  'picture',
  'superstar',
  'pictures',
  'ft',
  'feat',
  'featuring',
  'latest',
  'new',
  'hit',
  'hits',
  'super',
  'blockbuster',
  'title',
  'track',
  'audio',
  'out',
  'now',
  'exclusive',
  'released',
]);

const EXCLUDED_KEYWORDS = [
  'lyrical',
  'lyric',
  'lyrics',
  'jukebox',
  'teaser',
  'trailer',
  'promo',
  'making',
  'bts',
  'behind the scenes',
  'shorts',
  'reaction',
  'cover',
  'karaoke',
  'instrumental',
  'whatsapp status',
  'status video',
  'reel',
  'glimpse',
  'slowed',
  'reverb',
  'lofi',
  'lo-fi',
  'mashup',
  'nonstop',
  'non-stop',
  'interview',
  'press meet',
  'audio launch',
  'pre release',
  'pre-release',
  'review',
];

const CLEAN_PREFIX_RE = /^(?:full\s+video|official\s+video|video\s+song|full\s+song|song\s+promo|promo|video)\s*[:–—-]\s*/i;

export function normalizeText(str) {
  if (!str) return '';
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(str) {
  const normalized = normalizeText(str);
  if (!normalized) return [];
  return normalized
    .split(' ')
    .filter((tok) => tok.length >= 2 && !NOISE_WORDS.has(tok) && !/^\d+k$/.test(tok) && !/^\d+fps$/.test(tok));
}

function isExcludedCandidate(candidateTitle, originalTitle) {
  const candLower = (candidateTitle || '').toLowerCase();
  const origLower = (originalTitle || '').toLowerCase();

  for (const kw of EXCLUDED_KEYWORDS) {
    if (candLower.includes(kw) && !origLower.includes(kw)) {
      return true;
    }
  }
  return false;
}

/**
 * Extract normalized alias phrases & token sets for a movie from its metadata
 * AND from recurring `|` segments in its existing video titles (e.g. Enthiran -> Robo / Robot).
 */
export function extractMovieAliases(movie) {
  const phrases = new Set();
  const addPhrase = (raw) => {
    const clean = normalizeText(raw);
    if (!clean) return;
    const tokens = tokenize(clean);
    if (tokens.length === 0) return;
    phrases.add(tokens.join(' '));
  };

  addPhrase(movie?.title);
  if (movie?.originalTitle && /[a-z0-9]/i.test(movie.originalTitle)) {
    addPhrase(movie.originalTitle);
  }

  // Learn alternate titles recurring across this movie's existing video segments
  const videos = movie?.videos || [];
  if (videos.length >= 2) {
    const segCounts = new Map();
    for (const v of videos) {
      const segs = String(v?.title || '').split('|');
      const seenInVideo = new Set();
      for (let i = 0; i < segs.length; i++) {
        const segTokens = tokenize(segs[i]);
        if (segTokens.length === 0 || segTokens.length > 4) continue;
        const key = segTokens.join(' ');
        if (seenInVideo.has(key)) continue;
        seenInVideo.add(key);
        segCounts.set(key, (segCounts.get(key) || 0) + 1);
      }
    }

    const minRepeat = Math.max(2, Math.ceil(videos.length * 0.5));
    for (const [segPhrase, count] of segCounts.entries()) {
      if (count >= minRepeat && segPhrase.length >= 3) {
        phrases.add(segPhrase);
      }
    }
  }

  return Array.from(phrases).map((phrase) => ({
    phrase,
    tokens: phrase.split(' '),
  }));
}

function matchesAnyAlias(candidateNorm, candidateTokenSet, aliases) {
  for (const alias of aliases) {
    if (alias.phrase.length < 3) continue;
    // Word-boundary phrase match inside normalized title
    const paddedCand = ` ${candidateNorm} `;
    if (paddedCand.includes(` ${alias.phrase} `)) {
      return { matched: true, exact: true, alias: alias.phrase };
    }
    // Single distinctive word alias match (e.g. "robo", "yevadu", "jailer", "coolie")
    if (alias.tokens.length === 1 && alias.tokens[0].length >= 4 && candidateTokenSet.has(alias.tokens[0])) {
      return { matched: true, exact: true, alias: alias.phrase };
    }
    // Multi-word alias where every token appears (handles word reorder / separators)
    if (alias.tokens.length >= 2 && alias.tokens.every((t) => candidateTokenSet.has(t))) {
      return { matched: true, exact: false, alias: alias.phrase };
    }
  }
  return { matched: false, exact: false, alias: '' };
}

/**
 * Extract the likely song-name tokens from a YouTube movie song title.
 * Handles patterns like:
 * - "Full Video: Sahana Sahana | The Rajasaab | Prabhas ..."
 * - "Race Gurram Video Songs 4K | Gala Gala Full Video Song | ..."
 * - "JAILER - Hukum Video Song | Superstar Rajinikanth ..."
 * - "Tainu Khabar Nahi - Arijit Singh | Munjya | ..."
 */
export function extractSongTokens(videoTitle, movieAliases = []) {
  const raw = String(videoTitle || '').replace(CLEAN_PREFIX_RE, '').trim();
  const aliasTokenSet = new Set();
  for (const a of movieAliases) {
    for (const t of a.tokens) aliasTokenSet.add(t);
  }

  const segments = raw
    .split('|')
    .map((s) => s.replace(CLEAN_PREFIX_RE, '').trim())
    .filter(Boolean);

  const isMovieOnlySegment = (seg) => {
    const tokens = tokenize(seg);
    if (tokens.length === 0) return true;
    const nonMovieTokens = tokens.filter((t) => !aliasTokenSet.has(t));
    return nonMovieTokens.length === 0;
  };

  let songSegment = '';
  for (const seg of segments) {
    if (!isMovieOnlySegment(seg)) {
      songSegment = seg;
      break;
    }
  }
  if (!songSegment) songSegment = segments[0] || raw;

  // Handle "MOVIE - Song Name" or "Song Name - Singer"
  const dashParts = songSegment
    .split(/\s+[-–—]\s+/)
    .map((p) => p.trim())
    .filter(Boolean);

  if (dashParts.length >= 2) {
    const firstIsMovie = isMovieOnlySegment(dashParts[0]);
    if (firstIsMovie && !isMovieOnlySegment(dashParts[1])) {
      songSegment = dashParts[1];
    } else {
      songSegment = dashParts[0];
    }
  }

  const filteredTokens = tokenize(songSegment).filter((t) => !aliasTokenSet.has(t));
  if (filteredTokens.length > 0) {
    return filteredTokens;
  }

  // Fallback: all non-alias tokens from the first segment
  return tokenize(songSegment);
}

/**
 * Match 8K candidates from saved channels against all non-8K songs in `movies`.
 */
export function findMovie8kUpgrades(movies = [], candidateVideos = [], dismissedKeys = new Set()) {
  const dismissed = dismissedKeys instanceof Set ? dismissedKeys : new Set(dismissedKeys || []);

  const candidates8k = (candidateVideos || [])
    .filter((v) => v?.youtubeLinkID && v.resolution === '8K')
    .map((v) => {
      const norm = normalizeText(v.title);
      const tokenSet = new Set(tokenize(v.title));
      return { video: v, norm, tokenSet };
    });

  if (candidates8k.length === 0 || !Array.isArray(movies) || movies.length === 0) {
    return {
      byMovieId: {},
      bySongId: {},
      allMatches: [],
      movieCount: 0,
      songCount: 0,
    };
  }

  const byMovieId = {};
  const bySongId = {};
  const allMatches = [];

  for (const movie of movies) {
    const movieVideos = movie?.videos || [];
    if (movieVideos.length === 0) continue;

    const existingIds = new Set(movieVideos.map((v) => v.youtubeLinkID).filter(Boolean));
    const non8kSongs = movieVideos.filter((v) => v?.youtubeLinkID && v.resolution !== '8K');
    if (non8kSongs.length === 0) continue;

    const aliases = extractMovieAliases(movie);

    // Pre-filter 8K candidates that actually mention this movie
    const movieCandidates = [];
    for (const cand of candidates8k) {
      if (existingIds.has(cand.video.youtubeLinkID)) continue;
      const aliasHit = matchesAnyAlias(cand.norm, cand.tokenSet, aliases);
      if (aliasHit.matched) {
        movieCandidates.push({ ...cand, aliasHit });
      }
    }

    if (movieCandidates.length === 0) continue;

    const movieMatches = [];

    for (const song of non8kSongs) {
      const songTokens = extractSongTokens(song.title, aliases);
      if (songTokens.length === 0) continue;
      const songPhrase = songTokens.join(' ');
      const uniqueSongTokens = Array.from(new Set(songTokens));

      let bestMatch = null;

      for (const cand of movieCandidates) {
        const key = `${song.youtubeLinkID}:${cand.video.youtubeLinkID}`;
        if (dismissed.has(key)) continue;
        if (isExcludedCandidate(cand.video.title, song.title)) continue;

        const candSongTokens = extractSongTokens(cand.video.title, aliases);
        const candSongTokenSet = new Set(candSongTokens);

        // Count how many of the song's distinctive tokens appear in the candidate title
        let overlapCount = 0;
        let songSegmentOverlap = 0;
        for (const t of uniqueSongTokens) {
          if (cand.tokenSet.has(t)) overlapCount++;
          if (candSongTokenSet.has(t)) songSegmentOverlap++;
        }

        if (overlapCount === 0) continue;

        const containment = overlapCount / uniqueSongTokens.length;
        const segContainment = songSegmentOverlap / uniqueSongTokens.length;

        // Guard against weak partial matches (e.g. a single common word out of 4)
        if (uniqueSongTokens.length === 1) {
          if (overlapCount < 1) continue;
        } else if (containment < 0.6 && songSegmentOverlap < 2) {
          continue;
        }

        let score = 0;
        const reasons = [];

        // Movie match points
        score += cand.aliasHit.exact ? 30 : 22;
        reasons.push('Movie match');

        // Exact song phrase match in normalized candidate title
        const hasExactPhrase =
          songPhrase.length >= 3 && ` ${cand.norm} `.includes(` ${songPhrase} `);

        if (hasExactPhrase) {
          score += 45;
          reasons.push('Exact title');
        } else {
          score += Math.round(containment * 32 + segContainment * 10);
          reasons.push(`${Math.round(containment * 100)}% title`);
        }

        // Single-word song titles need tighter confirmation (segment hit or close duration)
        const durationDiffSec =
          song.durationSec > 0 && cand.video.durationSec > 0
            ? Math.abs(song.durationSec - cand.video.durationSec)
            : null;

        if (durationDiffSec !== null) {
          if (durationDiffSec <= 5) {
            score += 25;
            reasons.push(durationDiffSec === 0 ? 'Exact duration' : `±${durationDiffSec}s`);
          } else if (durationDiffSec <= 15) {
            score += 18;
            reasons.push(`±${durationDiffSec}s`);
          } else if (durationDiffSec <= 30) {
            score += 8;
            reasons.push(`±${durationDiffSec}s`);
          } else if (durationDiffSec > 60) {
            score -= 35;
          } else if (durationDiffSec > 40) {
            score -= 15;
          }
        }

        // Require higher bar for short 1-token song names without close duration
        const minScore =
          uniqueSongTokens.length === 1 && (durationDiffSec === null || durationDiffSec > 25)
            ? 75
            : 55;

        if (score < minScore) continue;

        const confidence = score >= 80 ? 'high' : 'medium';

        if (!bestMatch || score > bestMatch.score) {
          bestMatch = {
            key,
            movieId: movie.tmdbId,
            movieTitle: movie.title,
            movieYear: movie.year,
            movieLanguage: movie.language,
            originalVideo: song,
            candidateVideo: cand.video,
            score,
            confidence,
            durationDiffSec,
            reasons,
          };
        }
      }

      if (bestMatch) {
        bySongId[song.youtubeLinkID] = bestMatch;
        movieMatches.push(bestMatch);
        allMatches.push(bestMatch);
      }
    }

    if (movieMatches.length > 0) {
      movieMatches.sort((a, b) => b.score - a.score);
      byMovieId[movie.tmdbId] = movieMatches;
    }
  }

  allMatches.sort((a, b) => {
    if (a.confidence !== b.confidence) {
      return a.confidence === 'high' ? -1 : 1;
    }
    if (b.score !== a.score) return b.score - a.score;
    return (Date.parse(b.candidateVideo.date || '') || 0) - (Date.parse(a.candidateVideo.date || '') || 0);
  });

  return {
    byMovieId,
    bySongId,
    allMatches,
    movieCount: Object.keys(byMovieId).length,
    songCount: allMatches.length,
  };
}
