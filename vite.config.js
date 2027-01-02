import { Buffer } from 'node:buffer'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const execFileAsync = promisify(execFile)
const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/
const RESOLUTION_CACHE = new Map() // videoId -> string

function formatMaxResolution(height, width) {
  const h = Number(height) || 0
  const w = Number(width) || 0
  if (h >= 4320 || w >= 7680) return '8K'
  if (h >= 2160 || w >= 3840) return '4K'
  if (h >= 1440 || w >= 2560) return '2K'
  if (h >= 1080 || w >= 1920) return '1080p'
  if (h >= 720 || w >= 1280) return '720p'
  if (h >= 480) return '480p'
  return h > 0 ? `${h}p` : ''
}

function readJsonBody(req, maxBytes = 65536) {
  return new Promise((resolve, reject) => {
    let total = 0
    const chunks = []
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > maxBytes) {
        reject(new Error('Request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf-8')
        resolve(text ? JSON.parse(text) : {})
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', reject)
  })
}

function youtubeResolutionPlugin() {
  return {
    name: 'youtube-resolution-resolver',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = (req.url || '').split('?')[0]
        if (req.method !== 'POST' || !pathname.endsWith('/__yt_resolve_resolutions')) {
          return next()
        }

        try {
          const body = await readJsonBody(req)
          const rawIds = Array.isArray(body?.videoIds) ? body.videoIds : []
          const ids = Array.from(
            new Set(
              rawIds
                .map((id) => String(id || '').trim())
                .filter((id) => VIDEO_ID_RE.test(id)),
            ),
          ).slice(0, 25)

          const resolutions = {}
          const toFetch = []

          for (const id of ids) {
            const cached = RESOLUTION_CACHE.get(id)
            if (cached) resolutions[id] = cached
            else toFetch.push(id)
          }

          const BATCH_SIZE = 4
          for (let i = 0; i < toFetch.length; i += BATCH_SIZE) {
            const batch = toFetch.slice(i, i + BATCH_SIZE)
            await Promise.all(
              batch.map(async (id) => {
                try {
                  const { stdout } = await execFileAsync(
                    'yt-dlp',
                    [
                      '--no-warnings',
                      '--skip-download',
                      '-f',
                      'bestvideo/best',
                      '--print',
                      '%(height)s|%(width)s',
                      `https://www.youtube.com/watch?v=${id}`,
                    ],
                    { encoding: 'utf-8', timeout: 25000, maxBuffer: 2 * 1024 * 1024 },
                  )
                  const line = String(stdout || '').trim().split('\n').pop() || ''
                  const [hStr, wStr] = line.split('|')
                  const label = formatMaxResolution(parseInt(hStr, 10), parseInt(wStr, 10))
                  if (label) {
                    RESOLUTION_CACHE.set(id, label)
                    resolutions[id] = label
                  }
                } catch {
                  // Skip unavailable / timed-out videos silently
                }
              }),
            )
          }

          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ resolutions }))
        } catch (err) {
          res.statusCode = 400
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify({ error: err?.message || 'Invalid request', resolutions: {} }))
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  base: '/YouTube/',
  plugins: [react(), youtubeResolutionPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'catalog-data',
              test: /src\/data\/(moviesData|singersData|singers)\.json/,
            },
            {
              name: 'vendor',
              test: /node_modules\/(react|react-dom|react-router|react-router-dom)\//,
            },
          ],
        },
      },
    },
  },
})
