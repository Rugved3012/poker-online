import { bindings, defineConfig, exports } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'poker-online',
    compatibilityDate: '2026-12-01',
    entrypoint: './server/worker.ts',
    // The site itself is served as plain files, which Cloudflare does not count or charge for.
    assets: { notFoundHandling: 'single-page-application', runWorkerFirst: ['/api/*'] },
    // One of these objects per table. The SQLite kind is the one included in the free plan.
    exports: { Table: exports.durableObject({ storage: 'sqlite' }) },
    env: {
      ASSETS: bindings.assets(),
      CREATE_LIMIT: bindings.rateLimit({ namespace: '4101', simple: { limit: 20, period: 60 } }),
      CONNECT_LIMIT: bindings.rateLimit({ namespace: '4102', simple: { limit: 120, period: 60 } }),
    },
  },
})
