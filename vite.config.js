import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'node:fs'
import path from 'node:path'

// Writes the build's id and the list of its files into dist/sw.js, so the service worker saves the whole app on the
// first visit (the website then opens and works with no internet).
const offlineAppFiles = () => {
  let outDir = 'dist'
  return {
    name: 'billqt-offline-app-files',
    apply: 'build',
    configResolved(config) { outDir = config.build.outDir },
    writeBundle(_options, bundle) {
      const files = Object.keys(bundle)
        .filter((f) => /\.(js|css|woff2?|ttf|svg|png|jpe?g|webp)$/i.test(f))
        .map((f) => '/' + f.split(path.sep).join('/'))
      const swPath = path.resolve(outDir, 'sw.js')
      if (!fs.existsSync(swPath)) return
      const sw = fs.readFileSync(swPath, 'utf8')
        .replace(/const BUILD_ID = '[^']*';/, `const BUILD_ID = '${Date.now().toString(36)}';`)
        .replace(/const BUILD_ASSETS = \[[^\]]*\];/, `const BUILD_ASSETS = ${JSON.stringify(files)};`)
      fs.writeFileSync(swPath, sw)
    }
  }
}

export default defineConfig({
  plugins: [react(), offlineAppFiles()],
  resolve: {
    dedupe: ['react', 'react-dom']
  },
  optimizeDeps: {
    include: ['react', 'react-dom', 'react-router-dom', 'lucide-react']
  },
  server: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        secure: false,
        rewrite: (path) => path
      }
    }
  },
  build: {
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'ui-vendor': ['lucide-react', 'tailwind-merge', 'clsx'],
          'query-vendor': ['@tanstack/react-query', 'axios'],
          'i18n-vendor': ['i18next', 'react-i18next'],
          'alert-vendor': ['sweetalert2'],
        }
      }
    }
  }
})