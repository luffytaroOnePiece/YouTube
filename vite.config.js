import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  base: '/YouTube/',
  plugins: [react()],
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
