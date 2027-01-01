import { normalizeText } from './upgradeMatcher.js';

const NON_SONG_RE = /\b(jukebox|trailer|teaser|glimpse|press\s*meet|interview|review|audio\s*launch|pre[- ]?release|reaction|making|behind\s*the\s*scenes|bts|shorts|whatsapp\s*status|status\s*video|reel|dialogue\s*promo|box\s*office|first\s*look|title\s*reveal|announcement|episode|podcast|full\s*movie|scene|comedy\s*scene|fight\s*scene|climax|interval|making\s*of|song\s*promo|promo\s*video|sneak\s*peek|mashup|non\s*stop|nonstop|medley|cover\s*version|karaoke|instrumental|bgm\s*jukebox|back\s*to\s*back)\b/i;

const SONG_INDICATOR_RE = /\b(video\s*song|official\s*video|music\s*video|full\s*video|full\s*song|official\s*music|title\s*track|item\s*song|dance\s*number|duet\s*song|melody|love\s*song|mass\s*song|theme\s*song|8k|4k|4320p|2160p|60\s*fps|hdr|uhd|remaster(?:ed)?)\b/i;

const INDIAN_LANG_CODES = new Set(['te', 'hi', 'ta', 'ml', 'kn']);

// Generic single words that cause false positives across unrelated YouTube titles
const AMBIGUOUS_SINGLE_WORDS = new Set([
  'love', 'life', 'baby', 'home', 'king', 'queen', 'hero', 'zero', 'fire',
  'rain', 'star', 'game', 'time', 'mass', 'maya', 'raja', 'rani', 'dil',
  'pyar', 'prem', 'amma', 'mama', 'anna', 'bro', 'boss', 'one', 'two', 'the',
  'man', 'boy', 'girl', 'war', 'god', 'sky', 'sun', 'red', 'blue', 'black',
  'white', 'hit', 'run', 'fun', 'day', 'night', 'call', 'name', 'song', 'songs',
  'club', 'gold', 'dark', 'high', 'fast', 'last', 'next', 'part', 'cool',
  'official', 'video', 'music', 'audio', 'full', 'live', 'new', 'hot', 'top',
  'best', 'super', 'mega', 'real', 'true', 'good', 'bad', 'free', 'open',
  'show', 'play', 'dance', 'beat', 'soul', 'mind', 'feel', 'wild', 'lost',
  'found', 'back', 'away', 'here', 'ever', 'more', 'less', 'only', 'just',
  'dear', 'sweet', 'happy', 'magic', 'dream', 'story', 'world', 'city',
  'india', 'indian', 'hindi', 'telugu', 'tamil', 'malayalam', 'kannada',
  'movie', 'film', 'cinema', 'series', 'season', 'chapter', 'volume',
  'track', 'theme', 'title', 'remix', 'version', 'special', 'edition',
  'presents', 'original', 'soundtrack', 'album', 'single', 'promo',
]);

// Known music labels / composers / studios / credit noise that appear in `|` segments
const CREDIT_SEGMENT_NOISE_RE = /\b(t\s*series|aditya\s*music|zee\s*music|sony\s*music|saregama|think\s*music|lahari\s*music|divo\s*music|junglee\s*music|universal\s*music|umusic|vevo|tip\s*s|tips\s*official|yrf|dharma\s*productions?|sun\s*pictures|mythri\s*movie|hombale|lyca|ags|geetha\s*arts|sri\s*venkateswara|annapurna|red\s*chillies|eros\s*now|shemaroo|speed\s*audio|muzik247|anand\s*audio|mango\s*music|volga\s*video|dasp|maddock|pen\s*movies|tseries|ar\s*rahman|a\s*r\s*rahman|anirudh|thaman|devi\s*sri\s*prasad|\bdsp\b|pritam|arijit\s*singh|shreya\s*ghoshal|gv\s*prakash|g\s*v\s*prakash|yuvan|harris\s*jayaraj|santhosh\s*narayanan|sachin\s*jigar|tanishk|vishal\s*mishra|amitabh\s*bhattacharya|bhushan\s*kumar|sid\s*sriram|jakes\s*bejoy|sushin\s*shyam|hesham|ajaneesh|mm\s*keeravani|keeravaani|mani\s*sharma|ilayaraja|ilaiyaraaja|b\s*praak|jubin\s*nautiyal|sunidhi|sonu\s*nigam|k\s*s\s*chithra|spb|armann\s*malik|armaan\s*malik|badshah|honey\s*singh|neha\s*kakkar|jonita|shilpa\s*rao|directed\s*by|produced\s*by|music\s*by|lyrics\s*by|sung\s*by|ft\b|feat\b|featuring\b|starring\b|presents\b|official\s*channel|subscribers|out\s*now|in\s*cinemas|worldwide|release|superstar|megastar|mega\s*star|thalapathy|power\s*star|rebel\s*star|icon\s*star|stylish\s*star|natural\s*star|ulaganayagan|man\s*of\s*masses|young\s*tiger|rocking\s*star|mass\s*maharaja|victory\s*venkatesh|king\s*khan|baadshah)\b/i;

// Standalone Indian actor/star names frequently placed in `|` segments (saves TMDB lookups)
const ACTOR_ONLY_NAMES = new Set([
  'prabhas', 'allu arjun', 'ram charan', 'mahesh babu', 'ntr', 'jr ntr',
  'pawan kalyan', 'chiranjeevi', 'balakrishna', 'nagarjuna', 'venkatesh',
  'ravi teja', 'nani', 'vijay deverakonda', 'prabhas raju', 'akhil',
  'varun tej', 'ram pothineni', 'nithiin', 'sundeep kishan', 'sharwanand',
  'rajinikanth', 'kamal haasan', 'vijay', 'thalapathy vijay', 'ajith',
  'ajith kumar', 'suriya', 'dhanush', 'vikram', 'karthi', 'sivakarthikeyan',
  'str', 'simbu', 'vijay sethupathi', 'pradeep ranganathan', 'arya',
  'shah rukh khan', 'srk', 'salman khan', 'aamir khan', 'ranbir kapoor',
  'ranveer singh', 'hrithik roshan', 'akshay kumar', 'ajay devgn',
  'varun dhawan', 'kartik aaryan', 'shahid kapoor', 'sidharth malhotra',
  'tiger shroff', 'john abraham', 'emraan hashmi', 'rajkummar rao',
  'ayushmann khurrana', 'vicky kaushal', 'saif ali khan', 'sanjay dutt',
  'alia bhatt', 'deepika padukone', 'katrina kaif', 'kareena kapoor',
  'kiara advani', 'kriti sanon', 'shraddha kapoor', 'rashmika',
  'rashmika mandanna', 'pooja hegde', 'sreeleela', 'sai pallavi', 'trisha',
  'nayanthara', 'samantha', 'kajal aggarwal', 'shruti haasan', 'anushka',
  'anushka shetty', 'tamannaah', 'mrunal thakur', 'janhvi kapoor',
  'ananya panday', 'dishapatani', 'disha patani', 'nora fatehi',
  'mohanlal', 'mammootty', 'dulquer salmaan', 'dulquer', 'tovino thomas',
  'fahadh faasil', 'prithviraj', 'nivin pauly', 'yash', 'rishab shetty',
  'rakshit shetty', 'puneeth rajkumar', 'kiccha sudeep', 'darshan',
  'maruthi', 'sukumar', 'rajamouli', 'ss rajamouli', 'lokesh kanagaraj',
  'trivikram', 'koratala siva', 'boyapati', 'prashanth neel', 'atlee',
  'sandeep reddy vanga', 'mani ratnam', 'nelson', 'shankar', 'sujeeth',
  'gautham menon', 'anil ravipudi', 'harish shankar', 'vamshi paidipally',
]);

// Channel display name -> likely Indian language codes
const CHANNEL_LANGUAGE_HINTS = [
  { re: /aditya\s*music|t[- ]?series\s*telugu|lahari\s*music\s*telugu|junglee\s*music\s*telugu|mango\s*music|sithara|geetha\s*arts|sri\s*balaji/i, langs: ['te'] },
  { re: /think\s*music|saregama\s*tamil|divo\s*music|sun\s*tv|sun\s*pictures|sony\s*music\s*south/i, langs: ['ta', 'te', 'ml', 'kn'] },
  { re: /saregama\s*south|lahari\s*music\s*india|anand\s*audio/i, langs: ['te', 'ta', 'kn', 'ml'] },
  { re: /muzik247|manorama\s*music|satyam\s*audios|goodwill/i, langs: ['ml'] },
  { re: /zee\s*music|t[- ]?series(?!\s*telugu|\s*tamil|\s*malayalam|\s*kannada)|saregama\s*music|sony\s*music\s*india|umusic|universal\s*music|yrf|tips\s*official/i, langs: ['hi'] },
];

const LANG_LABEL_WORDS = {
  telugu: 'te',
  tamil: 'ta',
  hindi: 'hi',
  malayalam: 'ml',
  kannada: 'kn',
};

const LANG_DISPLAY_MAP = {
  te: 'Telugu',
  hi: 'Hindi',
  ta: 'Tamil',
  ml: 'Malayalam',
  kn: 'Kannada',
};

export function inferLanguagesFromChannel(channelTitle = '') {
  for (const rule of CHANNEL_LANGUAGE_HINTS) {
    if (rule.re.test(channelTitle)) return rule.langs;
  }
  return [];
}

function inferLanguageFromTitle(title = '') {
  const lower = String(title || '').toLowerCase();
  for (const [word, code] of Object.entries(LANG_LABEL_WORDS)) {
    if (new RegExp(`\\b${word}\\b`, 'i').test(lower)) return code;
  }
  return '';
}

function collapseSpaces(str) {
  return String(str || '').replace(/\s+/g, '');
}

/**
 * Strip subtitle/part clutter to get a distinctive core title for matching:
 * e.g. "Brahmāstra Part One: Shiva" -> "brahmastra"
 *      "Lokah Chapter 1: Chandra"   -> "lokah"
 *      "Pushpa 2: The Rule"         -> "pushpa 2"
 */
function extractCoreTitle(rawTitle) {
  let t = String(rawTitle || '').trim();
  if (!t) return '';
  // Drop subtitles after colon when left side is distinctive
  if (t.includes(':')) {
    const left = t.split(':')[0].trim();
    if (normalizeText(left).length >= 5) t = left;
  }
  // Drop "Part One / Part 1 / Chapter 1 / Vol 1 / The Rule"
  t = t
    .replace(/\b(?:part|chapter|vol(?:ume)?)\s+(?:\d+|one|two|three|four|i{1,3}|iv)\b.*$/i, '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .trim();
  const norm = normalizeText(t);
  return norm.length >= 4 ? norm : '';
}

function getTitleVariants(movie) {
  const variants = new Map(); // norm -> { norm, isCore, isSingle, collapsed }
  const add = (raw, isCore = false) => {
    const clean = normalizeText(raw);
    if (!clean || clean.length < 3) return;
    const isSingle = !clean.includes(' ');
    if (isSingle && (clean.length < 4 || AMBIGUOUS_SINGLE_WORDS.has(clean))) return;
    if (!variants.has(clean)) {
      variants.set(clean, {
        norm: clean,
        isCore,
        isSingle,
        collapsed: collapseSpaces(clean),
      });
    }
    // Also add variant without leading "the " (e.g. "The Rajasaab" -> "rajasaab")
    if (clean.startsWith('the ')) {
      const noThe = clean.slice(4).trim();
      if (noThe.length >= 4 && (!AMBIGUOUS_SINGLE_WORDS.has(noThe) || noThe.includes(' '))) {
        if (!variants.has(noThe)) {
          variants.set(noThe, {
            norm: noThe,
            isCore: true,
            isSingle: !noThe.includes(' '),
            collapsed: collapseSpaces(noThe),
          });
        }
      }
    }
  };

  add(movie?.title, false);
  const core = extractCoreTitle(movie?.title);
  if (core && core !== normalizeText(movie?.title)) {
    add(core, true);
  }
  if (movie?.originalTitle && /[a-z0-9]/i.test(movie.originalTitle)) {
    add(movie.originalTitle, false);
    const origCore = extractCoreTitle(movie.originalTitle);
    if (origCore && origCore !== normalizeText(movie.originalTitle)) {
      add(origCore, true);
    }
  }

  return Array.from(variants.values());
}

/**
 * Clean a YouTube `|` segment to check if it represents a movie title.
 */
function cleanMovieSegment(rawSeg) {
  let s = String(rawSeg || '').trim();
  if (!s) return '';
  // Remove leading prefixes
  s = s.replace(/^(?:full\s+video|official\s+video|video\s+song|full\s+song|8k\s*(?:hdr|60\s*fps)?\s*video|4k\s*video)\s*[:–—-]\s*/i, '');
  // Remove parenthetical language / quality tags
  s = s.replace(/\((?:telugu|tamil|hindi|malayalam|kannada|official|8k|4k|hd|uhd|audio|video|movie|film|songs?|original)[^)]*\)/gi, ' ');
  s = s.replace(/\[[^\]]*\]/g, ' ');
  // Remove trailing quality / media words
  s = s
    .replace(/\b(?:official\s*)?(?:8k|4k|2k|1080p|60\s*fps|120\s*fps|hdr10?|uhd|dolby\s*(?:vision|atmos))\b/gi, ' ')
    .replace(/\b(?:full\s*)?(?:video\s*)?(?:songs?|audio|music\s*video|lyric(?:al)?|title\s*track|movie|film|cinema|teaser|trailer|glimpse|promo|ost|bgm|jukebox|remaster(?:ed)?|restored|upscaled)\b/gi, ' ')
    .replace(/\b(?:telugu|tamil|hindi|malayalam|kannada)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[-–—:|,\s]+|[-–—:|,\s]+$/g, '')
    .trim();
  return s;
}

function isLikelyMovieSegment(cleaned, rawSeg) {
  if (!cleaned) return false;
  // Reject segments with commas (almost always actor/crew lists: "Prabhas, Pooja Hegde")
  if ((rawSeg || '').includes(',')) return false;
  if (CREDIT_SEGMENT_NOISE_RE.test(rawSeg || '')) return false;
  // Reject pure numbers or very short / very long segments
  const norm = normalizeText(cleaned);
  if (!norm || norm.length < 3 || norm.length > 42) return false;
  const words = norm.split(' ');
  if (words.length > 6) return false;
  if (/^\d+$/.test(norm)) return false;
  if (words.length === 1 && AMBIGUOUS_SINGLE_WORDS.has(norm)) return false;
  if (ACTOR_ONLY_NAMES.has(norm)) return false;
  // Reject abbreviated credit names like "Bhushan K", "Sandeep V", "Ranbir K"
  if (words.length >= 2 && words[words.length - 1].length === 1 && !['2', '3', '4', '5'].includes(words[words.length - 1])) {
    return false;
  }
  // Reject segments that are mostly years or fps
  if (words.every((w) => /^\d+(?:k|p|fps|s)?$/.test(w))) return false;
  // Reject likely "First Last" actor names when segment looks like a song title? Keep 2-word names
  // only if they aren't obviously song descriptors
  if (/\b(ft|feat|sung|lyrics|music|dir|edited|produced|choreo|vfx|dop|di|sfx|mix|master)\b/i.test(rawSeg || '')) {
    return false;
  }
  return true;
}

/**
 * Extract the most probable movie title string from an Indian YouTube song upload.
 * Supports:
 * - "Song 8K Video Song | Movie Name | Actors | Composer"
 * - "Movie Name - Song 8K Video Song | Actors"
 * - "Song - 8K Video | Movie Name | Actors"
 */
export function extractMovieNameFromVideoTitle(title = '') {
  const raw = String(title || '').trim();
  if (!raw) return '';
  if (NON_SONG_RE.test(raw)) return '';

  const segments = raw
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);

  // Strategy 1: Standard `|` layout — movie name is usually segment 1 (sometimes right side of seg 0 dash, or seg 2)
  if (segments.length >= 2) {
    // Check "Song - Movie Name | Actor | ..." pattern in segment 0 first when segment 1 is credit/actor noise
    const seg0Dash = segments[0].split(/\s+[-–—]\s+/).map((p) => p.trim()).filter(Boolean);
    if (seg0Dash.length >= 2 && segments[1]) {
      const seg1Clean = cleanMovieSegment(segments[1]);
      if (!isLikelyMovieSegment(seg1Clean, segments[1])) {
        const rightClean = cleanMovieSegment(seg0Dash[seg0Dash.length - 1]);
        if (isLikelyMovieSegment(rightClean, seg0Dash[seg0Dash.length - 1])) {
          return rightClean;
        }
      }
    }

    // Check explicit "Movie Name Movie" / "Movie Name Songs" pattern first
    for (let i = 0; i < Math.min(segments.length, 4); i++) {
      const seg = segments[i];
      if (/\b(movie|film)\s*(songs?)?\b/i.test(seg) && !SONG_INDICATOR_RE.test(seg.replace(/\bsongs?\b/gi, ''))) {
        const cleaned = cleanMovieSegment(seg);
        if (isLikelyMovieSegment(cleaned, seg)) return cleaned;
      }
    }

    // Check segment 1, then segment 2 (common when seg 0 = song, seg 1 = singer or movie)
    const candidateIndices = [1, 2, 3].filter((idx) => idx < segments.length);
    for (const idx of candidateIndices) {
      const seg = segments[idx];
      // Skip if it looks like the song title repeating "8K/4K Video Song" unless it has "Movie"
      if (idx > 1 && /\b(video\s*song|official\s*video|music\s*video|full\s*video)\b/i.test(seg)) {
        continue;
      }
      // If segment 1 has a dash like "Movie Name - Something", check left side
      const cleaned = cleanMovieSegment(seg);
      if (isLikelyMovieSegment(cleaned, seg)) {
        return cleaned;
      }
    }

    // Sometimes format is "Song Title | ... | Movie Name" (last segment, e.g. Kesariya ... | Brahmāstra, Stree 2)
    if (segments.length >= 3) {
      const last = segments[segments.length - 1];
      const cleanedLast = cleanMovieSegment(last);
      if (isLikelyMovieSegment(cleanedLast, last)) return cleanedLast;
    }
  }

  // Strategy 2: Dash-delimited format — "JAILER - Hukum Video Song" or "Kantara - Varaha Roopam 8K"
  const firstSeg = segments[0] || raw;
  const dashParts = firstSeg.split(/\s+[-–—]\s+/).map((p) => p.trim()).filter(Boolean);
  if (dashParts.length >= 2) {
    const leftClean = cleanMovieSegment(dashParts[0]);
    const rightHasSongWord = SONG_INDICATOR_RE.test(dashParts[1]);
    if (rightHasSongWord && isLikelyMovieSegment(leftClean, dashParts[0])) {
      return leftClean;
    }
  }

  return '';
}

/**
 * Evaluate how strongly a single YouTube video matches a movie's title variants.
 */
function scoreVideoAgainstMovie(cand, movie) {
  const variants = movie._variants || getTitleVariants(movie);
  if (variants.length === 0) return null;

  let bestScore = 0;
  let bestReason = '';
  let exactSeg = false;

  for (const variant of variants) {
    const paddedNorm = ` ${cand.norm} `;
    const paddedCollapsed = ` ${cand.collapsed} `;
    const phraseHit = paddedNorm.includes(` ${variant.norm} `);
    const collapsedHit =
      variant.collapsed.length >= 6 &&
      !phraseHit &&
      cand.collapsed.includes(variant.collapsed);

    if (!phraseHit && !collapsedHit) continue;

    // Check if the variant matches a dedicated `|` segment (highest precision!)
    const isExactSegment = cand.cleanedSegmentsNorm.some(
      (seg) => seg === variant.norm || (variant.collapsed.length >= 6 && collapseSpaces(seg) === variant.collapsed),
    );
    const isInShortSegment =
      !isExactSegment &&
      cand.cleanedSegmentsNorm.some((seg) => {
        const words = seg.split(' ');
        return words.length <= 3 && ` ${seg} `.includes(` ${variant.norm} `);
      });

    // Guard against weak single-word hits outside dedicated segments
    if (variant.isSingle && !isExactSegment && !isInShortSegment) {
      if (variant.norm.length < 6) continue;
      // Even 6+ char single words must sit in a movie-like slot or near the song word
      if (!paddedCollapsed.includes(variant.collapsed) && !cand.hasSongWord) continue;
    }

    let score = variant.isCore ? 38 : 50;
    let reason = variant.isCore ? 'Core title' : 'Title match';

    if (isExactSegment) {
      score += 34;
      reason = 'Exact segment';
      exactSeg = true;
    } else if (isInShortSegment) {
      score += 20;
      reason = 'Movie slot';
    } else if (collapsedHit) {
      score += 12;
      reason = 'Compact match';
    }

    if (cand.hasSongWord) score += 8;

    // Language affinity check (channel + title language hint)
    if (movie.languageCode) {
      if (cand.titleLang === movie.languageCode) {
        score += 16;
      } else if (cand.titleLang && cand.titleLang !== movie.languageCode) {
        // Explicit conflicting language tag in video title (e.g. "(Hindi)" on a Tamil movie)
        score -= 26;
      } else if (cand.channelLangs.length > 0) {
        if (cand.channelLangs.includes(movie.languageCode)) {
          score += 12;
        } else if (!cand.channelLangs.includes('hi') || movie.languageCode !== 'te') {
          score -= 10;
        }
      }
    }

    // Release year sanity check: reject uploads published >18 months BEFORE an upcoming/new movie?
    // (No — teasers don't exist, and remasters happen AFTER release; only guard if a 2026 movie matches a 2015 upload)
    if (movie.year && cand.pubYear) {
      if (cand.pubYear < movie.year - 1) {
        score -= 40;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestReason = reason;
    }
  }

  if (bestScore < 52) return null;

  return {
    score: bestScore,
    exactSeg,
    reason: bestReason,
    langMatched:
      Boolean(movie.languageCode) &&
      (cand.titleLang === movie.languageCode || cand.channelLangs.includes(movie.languageCode)),
  };
}

/**
 * Reverse-discover movie clusters directly from saved channel 8K/4K uploads.
 * Catches classics getting 8K remasters, indie hits, and movies outside TMDB Discover!
 */
export function extractMovieClustersFromVideos(channelVideos = [], excludedKeys = new Set()) {
  const clusters = new Map();

  for (const v of channelVideos || []) {
    if (!v?.youtubeLinkID) continue;
    if (v.resolution !== '8K' && v.resolution !== '4K') continue;
    if (NON_SONG_RE.test(v.title || '')) continue;
    if ((v.durationSec || 0) > 0 && (v.durationSec < 75 || v.durationSec > 900)) continue;

    const extractedName = extractMovieNameFromVideoTitle(v.title);
    if (!extractedName) continue;
    const normKey = normalizeText(extractedName);
    if (!normKey || normKey.length < 3) continue;
    if (excludedKeys.has(normKey) || excludedKeys.has(collapseSpaces(normKey))) continue;

    const existing = clusters.get(normKey);
    const channelLangs = inferLanguagesFromChannel(v.channelTitle || '');
    const titleLang = inferLanguageFromTitle(v.title || '');
    const inferredLang = titleLang || channelLangs[0] || '';

    if (existing) {
      if (!existing.videos.some((x) => x.youtubeLinkID === v.youtubeLinkID)) {
        existing.videos.push(v);
        if (v.resolution === '8K') existing.count8k++;
        else existing.count4k++;
      }
      if (inferredLang) {
        existing.langVotes[inferredLang] = (existing.langVotes[inferredLang] || 0) + 1;
      }
    } else {
      clusters.set(normKey, {
        normKey,
        title: extractedName,
        videos: [v],
        count8k: v.resolution === '8K' ? 1 : 0,
        count4k: v.resolution === '4K' ? 1 : 0,
        langVotes: inferredLang ? { [inferredLang]: 1 } : {},
      });
    }
  }

  return Array.from(clusters.values())
    .map((c) => {
      const topLang = Object.entries(c.langVotes).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
      return {
        ...c,
        inferredLangCode: topLang,
        inferredLanguage: LANG_DISPLAY_MAP[topLang] || '',
      };
    })
    // Prioritize multi-song collections and 8K uploads for TMDB enrichment
    .sort((a, b) => {
      const scoreA = a.count8k * 5 + a.count4k * 2 + (a.videos.length >= 2 ? 6 : 0);
      const scoreB = b.count8k * 5 + b.count4k * 2 + (b.videos.length >= 2 ? 6 : 0);
      if (scoreB !== scoreA) return scoreB - scoreA;
      const viewsA = a.videos.reduce((s, x) => s + (Number(x.viewCount) || 0), 0);
      const viewsB = b.videos.reduce((s, x) => s + (Number(x.viewCount) || 0), 0);
      return viewsB - viewsA;
    });
}

/**
 * Pick the single best Indian movie match from TMDB `/search/movie` results
 * for a reverse-discovered YouTube cluster.
 */
export function pickBestTmdbMatch(cluster, tmdbResults = []) {
  if (!cluster || !Array.isArray(tmdbResults) || tmdbResults.length === 0) return null;

  const targetNorm = normalizeText(cluster.title);
  const targetCollapsed = collapseSpaces(targetNorm);
  let best = null;
  let bestScore = 0;

  for (const item of tmdbResults) {
    if (!item?.tmdbId) continue;
    const titleNorm = normalizeText(item.title);
    const origNorm = normalizeText(item.originalTitle);
    const titleCore = extractCoreTitle(item.title);
    const isIndianLang = INDIAN_LANG_CODES.has(item.languageCode);

    let score = 0;
    if (titleNorm === targetNorm || origNorm === targetNorm) score += 70;
    else if (
      (titleCollapsedMatch(titleNorm, targetCollapsed)) ||
      (titleCollapsedMatch(origNorm, targetCollapsed))
    ) {
      score += 62;
    } else if (titleCore && (titleCore === targetNorm || collapseSpaces(titleCore) === targetCollapsed)) {
      score += 50;
    } else if (titleNorm.includes(targetNorm) && targetNorm.length >= 5) {
      score += 28;
    } else if (targetNorm.includes(titleNorm) && titleNorm.length >= 5) {
      score += 28;
    } else {
      continue;
    }

    if (isIndianLang) score += 28;
    else score -= 45; // Strongly reject non-Indian homonyms

    if (cluster.inferredLangCode && item.languageCode === cluster.inferredLangCode) {
      score += 20;
    }

    if (item.posterUrl) score += 8;
    if (item.popularity > 2) score += Math.min(10, Math.log10(item.popularity + 1) * 5);

    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  return bestScore >= 72 ? best : null;
}

function titleCollapsedMatch(aNorm, bCollapsed) {
  if (!aNorm || !bCollapsed || bCollapsed.length < 5) return false;
  return collapseSpaces(aNorm) === bCollapsed;
}

function buildExcludedSets(existingMovies = [], moviesConfig = {}) {
  const existingTmdbIds = new Set();
  const existingTitleKeys = new Set();

  const addTitle = (raw) => {
    const norm = normalizeText(raw);
    if (!norm) return;
    existingTitleKeys.add(norm);
    const collapsed = collapseSpaces(norm);
    if (collapsed.length >= 5) existingTitleKeys.add(collapsed);
    const core = extractCoreTitle(raw);
    if (core && core.length >= 5) existingTitleKeys.add(core);
  };

  for (const m of existingMovies || []) {
    if (m?.tmdbId !== undefined && m?.tmdbId !== null) {
      existingTmdbIds.add(String(m.tmdbId));
    }
    addTitle(m?.title);
    addTitle(m?.originalTitle);
  }

  for (const [key, cfg] of Object.entries(moviesConfig || {})) {
    const numericId = String(key).split('-')[0];
    if (/^\d+$/.test(numericId)) existingTmdbIds.add(numericId);
    addTitle(cfg?.title);
  }

  return { existingTmdbIds, existingTitleKeys };
}

/**
 * Combine TMDB Discover movies + reverse-discovered YouTube 8K/4K movie clusters
 * (enriched via TMDB `/search/movie`) into ranked, high-accuracy suggestions.
 */
export function buildMovieSuggestions({
  tmdbMovies = [],
  enrichedChannelMovies = [],
  existingMovies = [],
  moviesConfig = {},
  channelVideos = [],
  libraryIdSet = new Set(),
  dismissedIds = new Set(),
  referenceDays = 180,
} = {}) {
  const dismissed = dismissedIds instanceof Set ? dismissedIds : new Set(dismissedIds || []);
  const { existingTmdbIds, existingTitleKeys } = buildExcludedSets(existingMovies, moviesConfig);

  const isAlreadyInGallery = (movie) => {
    if (existingTmdbIds.has(String(movie.tmdbId))) return true;
    const norm = normalizeText(movie.title);
    if (norm && existingTitleKeys.has(norm)) return true;
    if (norm && norm.length >= 5 && existingTitleKeys.has(collapseSpaces(norm))) return true;
    const core = extractCoreTitle(movie.title);
    if (core && core.length >= 5 && existingTitleKeys.has(core)) return true;
    return false;
  };

  // Merge TMDB Discover + TMDB-enriched reverse-discovered movies
  const mergedMap = new Map();
  for (const m of tmdbMovies || []) {
    if (!m?.tmdbId) continue;
    mergedMap.set(String(m.tmdbId), {
      ...m,
      source: 'tmdb',
      _variants: getTitleVariants(m),
    });
  }

  for (const item of enrichedChannelMovies || []) {
    const m = item?.movie;
    if (!m?.tmdbId) continue;
    const id = String(m.tmdbId);
    if (mergedMap.has(id)) {
      const existing = mergedMap.get(id);
      existing.source = 'both';
      if (item.cluster?.normKey) existing._clusterKey = item.cluster.normKey;
    } else {
      mergedMap.set(id, {
        ...m,
        source: 'channel',
        _clusterKey: item.cluster?.normKey || '',
        _variants: getTitleVariants(m),
      });
    }
  }

  // Preprocess 8K/4K song candidates from saved channels
  const songCandidates = [];
  const seenVidIds = new Set();
  for (const v of channelVideos || []) {
    if (!v?.youtubeLinkID || seenVidIds.has(v.youtubeLinkID)) continue;
    if (v.resolution !== '8K' && v.resolution !== '4K') continue;
    if (NON_SONG_RE.test(v.title || '')) continue;
    if ((v.durationSec || 0) > 0 && (v.durationSec < 75 || v.durationSec > 900)) continue;

    seenVidIds.add(v.youtubeLinkID);
    const norm = normalizeText(v.title);
    if (!norm) continue;
    const rawSegments = String(v.title || '').split('|');
    const cleanedSegmentsNorm = rawSegments
      .map((s) => normalizeText(cleanMovieSegment(s)))
      .filter(Boolean);

    songCandidates.push({
      video: v,
      norm,
      collapsed: collapseSpaces(norm),
      cleanedSegmentsNorm,
      hasSongWord: SONG_INDICATOR_RE.test(v.title || ''),
      channelLangs: inferLanguagesFromChannel(v.channelTitle || ''),
      titleLang: inferLanguageFromTitle(v.title || ''),
      pubYear: v.date ? new Date(v.date).getUTCFullYear() : null,
      inLibrary: libraryIdSet.has(v.youtubeLinkID),
    });
  }

  const nowMs = Date.now();
  const suggestions = [];

  for (const movie of mergedMap.values()) {
    if (dismissed.has(String(movie.tmdbId))) continue;
    if (isAlreadyInGallery(movie)) continue;

    const matchedVideos = [];
    const seenSongIds = new Set();
    let count8k = 0;
    let count4k = 0;
    let newCount = 0;
    let maxMatchScore = 0;
    let hasExactSegment = false;
    let hasLangMatch = false;

    for (const cand of songCandidates) {
      const hit = scoreVideoAgainstMovie(cand, movie);
      if (!hit) continue;
      if (seenSongIds.has(cand.video.youtubeLinkID)) continue;
      seenSongIds.add(cand.video.youtubeLinkID);

      matchedVideos.push({
        ...cand.video,
        inLibrary: cand.inLibrary,
        matchScore: hit.score,
        matchReason: hit.reason,
      });

      if (hit.score > maxMatchScore) maxMatchScore = hit.score;
      if (hit.exactSeg) hasExactSegment = true;
      if (hit.langMatched) hasLangMatch = true;
      if (cand.video.resolution === '8K') count8k++;
      else if (cand.video.resolution === '4K') count4k++;
      if (!cand.inLibrary) newCount++;
    }

    // Sort matched songs: 8K first, then match score, then views
    matchedVideos.sort((a, b) => {
      if (a.resolution !== b.resolution) return a.resolution === '8K' ? -1 : 1;
      if ((b.matchScore || 0) !== (a.matchScore || 0)) return (b.matchScore || 0) - (a.matchScore || 0);
      return (Number(b.viewCount) || 0) - (Number(a.viewCount) || 0);
    });

    const releaseMs = movie.releaseDate ? Date.parse(movie.releaseDate) || 0 : 0;
    const daysFromNow = releaseMs ? Math.abs(nowMs - releaseMs) / 86400000 : referenceDays;
    const isRemaster = releaseMs > 0 && nowMs - releaseMs > 365 * 86400000 && matchedVideos.length > 0;

    // Determine confidence tier & human-readable match reasons
    const matchReasons = [];
    if (hasExactSegment) matchReasons.push('Exact segment');
    else if (matchedVideos.length > 0) matchReasons.push(matchedVideos[0].matchReason);
    if (matchedVideos.length >= 2) matchReasons.push(`${matchedVideos.length} songs confirm`);
    if (hasLangMatch) matchReasons.push('Language ✓');
    if (movie.source === 'channel' || movie.source === 'both') matchReasons.push('TMDB verified');
    if (isRemaster) matchReasons.push('8K/4K Remaster');

    let confidence = 'none';
    if (matchedVideos.length > 0) {
      if (maxMatchScore >= 82 || (hasExactSegment && (hasLangMatch || matchedVideos.length >= 2))) {
        confidence = 'high';
      } else {
        confidence = 'medium';
      }
    }

    const recencyBonus = Math.max(0, 15 - daysFromNow * 0.06);
    const ratingBonus = (movie.voteAverage || 0) * 1.5;
    const popBonus = Math.min(20, Math.log10((movie.popularity || 1) + 1) * 8);
    const confidenceBonus = confidence === 'high' ? 20 : confidence === 'medium' ? 8 : 0;
    const potentialScore = Math.round(
      count8k * 45 + count4k * 22 + confidenceBonus + recencyBonus + ratingBonus + popBonus,
    );

    const { _variants, _clusterKey, ...cleanMovie } = movie;
    void _variants;
    void _clusterKey;

    suggestions.push({
      ...cleanMovie,
      matchedVideos,
      count8k,
      count4k,
      totalMatched: matchedVideos.length,
      newCount,
      confidence,
      maxMatchScore,
      matchReasons,
      isRemaster,
      potentialScore,
      hasCollection: matchedVideos.length > 0,
    });
  }

  suggestions.sort((a, b) => {
    if (b.potentialScore !== a.potentialScore) return b.potentialScore - a.potentialScore;
    return (b.popularity || 0) - (a.popularity || 0);
  });

  const withSongs = suggestions.filter((s) => s.hasCollection);
  const highConfidence = withSongs.filter((s) => s.confidence === 'high');
  const remasters = withSongs.filter((s) => s.isRemaster);
  const total8kSongs = withSongs.reduce((acc, s) => acc + s.count8k, 0);
  const total4kSongs = withSongs.reduce((acc, s) => acc + s.count4k, 0);

  return {
    suggestions,
    withSongs,
    stats: {
      totalMovies: suggestions.length,
      moviesWithSongs: withSongs.length,
      highConfidenceCount: highConfidence.length,
      remasterCount: remasters.length,
      total8kSongs,
      total4kSongs,
    },
  };
}

export function buildMovieExcludedKeySet(existingMovies = [], moviesConfig = {}) {
  return buildExcludedSets(existingMovies, moviesConfig).existingTitleKeys;
}

export function buildMovieConfigSnippet(movie) {
  return JSON.stringify(
    {
      [String(movie.tmdbId)]: {
        title: movie.title,
        YoutubePlaylistId: '',
        language: movie.language || 'Telugu',
      },
    },
    null,
    2,
  );
}
