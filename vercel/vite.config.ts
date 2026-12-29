import { defineConfig } from 'vite'

/** Packs the server for Vercel into one file. The libraries stay outside; Vercel adds them itself. */
export default defineConfig({
  publicDir: false,
  build: {
    ssr: 'vercel/server.ts',
    outDir: 'dist/vercel/server',
    target: 'node22',
    rolldownOptions: { output: { entryFileNames: 'index.mjs' } },
  },
})
