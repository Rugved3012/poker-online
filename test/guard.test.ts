import { expect, it } from 'vitest'
import { hidden } from '../vite.config'

it('local tools that could show cards cannot be reached from other devices, however the address is written', () => {
  for (const a of [
    '/cdn-cgi/local/explorer/api',
    '//cdn-cgi/x',
    '/./cdn-cgi/x',
    '/a/../cdn-cgi/x',
    '/%2e/cdn-cgi/x',
    '/%63dn-cgi/x',
    '/cdn%2Dcgi/x',
    '/%2563dn-cgi/x',
    '/CDN-CGI/x',
    'http://localhost/cdn-cgi/x',
    '/__debug',
    '/\\cdn-cgi/x',
    '/%zz',
  ])
    expect(hidden(a), a).toBe(true)
  for (const a of ['/', '/t/ABC234', '/api/tables', '/api/tables/ABC234/live', '/assets/index-a1_b2.js', '/art/chips.webp?x=1'])
    expect(hidden(a), a).toBe(false)
})
