// Everything under /api/ on Vercel. The real code is in vercel/ and server/; `npm run build:vercel` packs it.
export { default } from '../dist/vercel/server/index.mjs'
