import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import ytdl from 'ytdl-core';

const execAsync = promisify(exec);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ── Paths ─────────────────────────────────────────────────────
const MOVIES_INPUT = path.join(__dirname, '../src/data/movies.json');
const MOVIES_OUTPUT = path.join(__dirname, '../src/data/moviesData.json');

// ── Read TMDB key from .env.local ─────────────────────────────
function loadEnv() {
  const envPath = path.join(__dirname, '../.env.local');
  if (!fs.existsSync(envPath)) {
    throw new Error('.env.local not found — TMDB API key required');
  }
  const lines = fs.readFileSync(envPath, 'utf-8').split('\n');
  const env = {};
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    env[trimmed.substring(0, eqIdx)] = trimmed.substring(eqIdx + 1);
  }
  return env;
}

const env = loadEnv();
const TMDB_READ_ACCESS_TOKEN = env.VITE_TMDB_READ_ACCESS_TOKEN;
if (!TMDB_READ_ACCESS_TOKEN) {
  throw new Error('VITE_TMDB_READ_ACCESS_TOKEN not found in .env.local');
}

const TMDB_BASE = 'https://api.themoviedb.org/3';
const DELAY_MS = 300;
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// ── TMDB Fetch Helper ──────────────────────────────────────────
async function tmdbFetch(endpoint) {
  const url = `${TMDB_BASE}${endpoint}`;
  const res = await fetch(url, {
    headers: {
      accept: 'application/json',
      Authorization: `Bearer ${TMDB_READ_ACCESS_TOKEN}`,
    },
  });
  if (!res.ok) {
    console.error(`  ⚠️  TMDB ${res.status} for ${endpoint}`);
    return null;
  }
  return res.json();
}

// ── Duration Formatter ─────────────────────────────────────────
function formatDuration(seconds) {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function getResolutionLabel(formats) {
  if (!formats || !Array.isArray(formats)) return '';
  const heights = formats
    .filter(f => f.qualityLabel)
    .map(f => { const m = f.qualityLabel.match(/(\d+)p/); return m ? parseInt(m[1]) : 0; })
    .filter(h => h > 0);
  if (heights.length === 0) return '';
  const max = Math.max(...heights);
  if (max >= 4320) return '8K';
  if (max >= 2160) return '4K';
  if (max >= 1440) return '2K';
  if (max >= 1080) return '1080p';
  if (max >= 720) return '720p';
  if (max >= 480) return '480p';
  return `${max}p`;
}

// ── Fetch YouTube Playlist via yt-dlp & full metadata via ytdl-core ──
async function fetchPlaylistVideos(playlistId, cachedVideosMap = new Map()) {
  if (!playlistId) return [];
  let playlistItems = [];
  try {
    const url = `https://www.youtube.com/playlist?list=${playlistId}`;
    const { stdout: raw } = await execAsync(
      `yt-dlp --flat-playlist --dump-json --no-warnings "${url}"`,
      { encoding: 'utf-8', maxBuffer: 50 * 1024 * 1024, timeout: 120000 }
    );
    playlistItems = raw.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  } catch (err) {
    console.error(`  ⚠️  yt-dlp failed for ${playlistId}: ${err.message?.substring(0, 100)}`);
    return [];
  }

  const videos = [];
  for (const entry of playlistItems) {
    const existing = cachedVideosMap.get(entry.id);
    if (existing && existing.date) {
      videos.push(existing);
      continue;
    }

    let publishDate = '';
    let resolution = '';
    let viewCount = 0;
    let durationSec = Math.round(entry.duration || 0);
    let title = entry.title || 'Untitled';

    try {
      const info = await ytdl.getBasicInfo(entry.id);
      publishDate = info.videoDetails.publishDate || '';
      resolution = getResolutionLabel(info.formats || []);
      viewCount = parseInt(info.videoDetails.viewCount) || 0;
      
      if (title === 'Fetching title...' || title === 'Untitled' || !title) {
        title = info.videoDetails.title || 'Unknown Title';
      }
      if (!durationSec && info.videoDetails.lengthSeconds) {
        durationSec = parseInt(info.videoDetails.lengthSeconds) || 0;
      }
    } catch (e) {
      // Fallback to minimal data if ytdl fails
    }

    videos.push({
      youtubeLinkID: entry.id,
      title,
      thumbnail: `https://img.youtube.com/vi/${entry.id}/maxresdefault.jpg`,
      duration: formatDuration(durationSec),
      durationSec,
      date: publishDate,
      resolution,
      viewCount,
    });
    // Add small delay to avoid rate limiting
    await new Promise(r => setTimeout(r, 200));
  }
  return videos;
}

// ── Fetch YouTube Playlist Count Only ────────────────────────
async function fetchPlaylistCount(playlistId) {
  if (!playlistId) return 0;
  try {
    const url = `https://www.youtube.com/playlist?list=${playlistId}`;
    const { stdout: raw } = await execAsync(
      `yt-dlp --flat-playlist --playlist-end 1 --print "%(playlist_count)s" --no-warnings "${url}"`,
      { encoding: 'utf-8', timeout: 60000 }
    );
    const lines = raw.trim().split('\n').filter(Boolean);
    const countStr = lines[lines.length - 1];
    return parseInt(countStr, 10) || 0;
  } catch (err) {
    return 0;
  }
}

// ── Main ───────────────────────────────────────────────────────
async function fetchMovies() {
  console.log('\n🎬 Movie Albums — Fetch Script\n');

  if (!fs.existsSync(MOVIES_INPUT)) {
    throw new Error(`movies.json not found at ${MOVIES_INPUT}`);
  }

  const moviesInput = JSON.parse(fs.readFileSync(MOVIES_INPUT, 'utf-8'));
  const tmdbIds = Object.keys(moviesInput);
  console.log(`📋 Found ${tmdbIds.length} movies to process.\n`);

  // Load existing data for caching
  let existingMovies = {};
  if (fs.existsSync(MOVIES_OUTPUT)) {
    try {
      const existing = JSON.parse(fs.readFileSync(MOVIES_OUTPUT, 'utf-8'));
      existingMovies = existing.movies || {};
    } catch (e) {
      console.log('⚠️  Could not parse existing moviesData.json, starting fresh.');
    }
  }

  const cachedVideosMap = new Map();
  for (const movie of Object.values(existingMovies)) {
    if (movie.videos) {
      for (const v of movie.videos) {
        cachedVideosMap.set(v.youtubeLinkID, v);
      }
    }
  }

  const movies = {};

  const chunkArray = (arr, size) => Array.from({ length: Math.ceil(arr.length / size) }, (v, i) => arr.slice(i * size, i * size + size));
  const chunks = chunkArray(tmdbIds, 5); // 5 movies concurrently

  console.log(`\n🚀 Starting concurrent processing of ${tmdbIds.length} movies (in chunks of 5)...\n`);

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    console.log(`⏳ Processing chunk ${i + 1}/${chunks.length}...`);
    
    await Promise.all(chunk.map(async (tmdbId) => {
      const entry = moviesInput[tmdbId];
      const progress = `[ID: ${tmdbId}]`;

      // Check if we have cached TMDB data and playlist videos
      const cached = existingMovies[tmdbId];
      if (cached && cached.posterPath && cached.videos && cached.videos.length > 0) {
        if (!entry.YoutubePlaylistId) {
          console.log(`  💾 CUSTOM ALBUM — ${entry.title} (Preserving ${cached.videos.length} curated videos)`);
          movies[tmdbId] = { ...cached, language: entry.language || cached.language };
          return;
        }
        // Fetch current playlist count to see if we need to refetch
        const currentCount = await fetchPlaylistCount(entry.YoutubePlaylistId);
        
        // Wait! We changed how `fetchPlaylistVideos` gets metadata.
        // It's possible that older cached movies have empty resolutions.
        // Let's do a quick check: if the first video has no resolution but we know we can fetch it, maybe we want to force refetch?
        // Let's just assume cache is valid for now because if it has a `date`, it means it was fetched by `ytdl-core`.
        // BUT wait, old cache has `date: ""`! So `date` will be empty.
        // Our new cache check in `fetchPlaylistVideos` checks `if (existing && existing.date)`. If old cache has no date, it WILL refetch!
        
        if (currentCount > 0 && currentCount === cached.videos.length && cached.videos[0]?.date) {
          console.log(`  ⚡ CACHED — ${entry.title} (Count matches: ${currentCount})`);
          // Update language from input in case it changed
          movies[tmdbId] = { ...cached, language: entry.language || cached.language };
          return;
        } else {
          console.log(`  🔄 REFETCHING — ${entry.title} (Cache: ${cached.videos.length}, New: ${currentCount || 'Unknown'}, Needs Full Meta)`);
        }
      }

      // ── Fetch TMDB metadata ──────────────────────────────────
      const details = await tmdbFetch(`/movie/${tmdbId}?language=en-US`);
      if (!details) {
        console.log(`  ❌ Failed to fetch TMDB details for ${tmdbId}, skipping.`);
        return;
      }

      const releaseYear = details.release_date ? new Date(details.release_date).getFullYear() : null;
      const genres = (details.genres || []).map(g => g.name);
      const posterUrl = details.poster_path
        ? `https://image.tmdb.org/t/p/w500${details.poster_path}`
        : null;
      const backdropUrl = details.backdrop_path
        ? `https://image.tmdb.org/t/p/w1280${details.backdrop_path}`
        : null;

      // ── Fetch YouTube playlist videos ────────────────────────
      const videos = await fetchPlaylistVideos(entry.YoutubePlaylistId, cachedVideosMap);
      console.log(`  ✓ ${details.title} (${releaseYear}) — ${videos.length} videos found`);

      movies[tmdbId] = {
        tmdbId: parseInt(tmdbId),
        title: details.title || entry.title,
        originalTitle: details.original_title || '',
        language: entry.language || '',
        year: releaseYear,
        releaseDate: details.release_date || '',
        overview: details.overview || '',
        genres,
        runtime: details.runtime || 0,
        voteAverage: details.vote_average || 0,
        voteCount: details.vote_count || 0,
        posterPath: details.poster_path || '',
        backdropPath: details.backdrop_path || '',
        posterUrl,
        backdropUrl,
        youtubePlaylistId: entry.YoutubePlaylistId,
        videos,
      };
    }));
    await sleep(DELAY_MS);
  }

  // ── Write output ──────────────────────────────────────────
  const output = {
    lastUpdated: new Date().toISOString(),
    movies,
  };

  fs.writeFileSync(MOVIES_OUTPUT, JSON.stringify(output, null, 2));

  const totalVideos = Object.values(movies).reduce((sum, m) => sum + (m.videos?.length || 0), 0);
  console.log(`\n${'═'.repeat(50)}`);
  console.log(`✅ Done! ${Object.keys(movies).length} movies, ${totalVideos} total videos.`);
  console.log(`${'═'.repeat(50)}\n`);
}

// ── CLI Entry ──────────────────────────────────────────────────
fetchMovies().catch((err) => {
  console.error('💥 Fatal:', err.message);
  process.exit(1);
});
