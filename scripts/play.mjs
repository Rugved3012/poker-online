// Builds the site, serves it to this computer and the home network, and opens it: npm run play
import { spawn, spawnSync } from 'node:child_process'
import { networkInterfaces } from 'node:os'

const port = process.env.PORT ?? '4173'
const run = (args) => spawnSync(process.execPath, args, { stdio: 'inherit' })
console.log('Getting the game ready. This takes a few seconds.')
if (run(['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'warn']).status !== 0) process.exit(1)

const lan = Object.entries(networkInterfaces())
  .filter(([name]) => !/virtual|vmware|vethernet|wsl|loopback/i.test(name))
  .flatMap(([, list]) => list ?? [])
  .find((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))?.address
const address = `http://${lan ?? 'localhost'}:${port}`

const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '--port', port, '--strictPort', '--logLevel', 'warn'], { stdio: 'inherit' })
server.on('exit', (code) => process.exit(code ?? 0))
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => server.kill())

for (let i = 0; i < 120; i++) {
  if (await fetch(`http://localhost:${port}/`).then((r) => r.ok, () => false)) break
  await new Promise((r) => setTimeout(r, 250))
}
console.log(`
  Poker Online is running.

  On this computer:              ${address}
  Phones on the same Wi-Fi:      ${lan ? address : 'not found, no network connection'}

  Windows may ask to allow network access the first time: choose "Private networks".
  To stop, press Ctrl+C.
`)
if (!process.env.NO_OPEN) {
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', address], { stdio: 'ignore', detached: true }).unref()
  else spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [address], { stdio: 'ignore', detached: true }).unref()
}
