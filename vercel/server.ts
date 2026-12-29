import { waitUntil } from '@vercel/functions'
import { app } from './app'
import { RedisStore } from './redis'

/** Set by the Redis store that is connected to the project in Vercel, which may put a word of its own in front. */
const url = Object.entries(process.env).find(([name, value]) => /(^|_)(REDIS|KV)_URL$/.test(name) && /^rediss?:\/\//.test(value ?? ''))?.[1]
if (!url) console.error('No REDIS_URL: connect a Redis store to this project under Storage, then deploy again.')

export default app({ store: url ? RedisStore.at(url) : null, linger: waitUntil })
