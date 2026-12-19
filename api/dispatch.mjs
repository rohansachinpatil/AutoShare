import { createHash } from 'node:crypto'
import { dispatch, DispatchError } from '../server/dispatch.mjs'
import { getStore } from '../server/store.mjs'

const limit = 8192
const bearer = /^Bearer ([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})$/i

async function readBody(req) {
  if (Number(req.headers['content-length']) > limit) throw new DispatchError('Request too large.', 413)
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) {
    throw new DispatchError('Expected JSON.', 415)
  }
  try {
    // Vercel supplies a parsed body, while Vite passes the raw Node stream.
    let body = req.body
    if (body === undefined) {
      const chunks = []
      let length = 0
      for await (const chunk of req) {
        length += chunk.length
        if (length > limit) throw new DispatchError('Request too large.', 413)
        chunks.push(chunk)
      }
      body = Buffer.concat(chunks).toString('utf8')
    }
    if (typeof body === 'string' || Buffer.isBuffer(body)) body = JSON.parse(body)
    if (Buffer.byteLength(JSON.stringify(body)) > limit) throw new DispatchError('Request too large.', 413)
    if (typeof body?.action !== 'string') throw new DispatchError('Missing action.')
    return body
  } catch (error) {
    if (error instanceof DispatchError) throw error
    throw new DispatchError('Invalid JSON.')
  }
}

export function createHandler(loadStore) {
  return async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'private, no-store')
    try {
      if (req.method !== 'GET' && req.method !== 'POST') {
        res.setHeader('Allow', 'GET, POST')
        throw new DispatchError('Use GET or POST.', 405)
      }
      const token = bearer.exec(req.headers.authorization ?? '')?.[1]
      if (!token) throw new DispatchError('Missing or invalid session.', 401)
      // The random browser session is a bearer credential. Store and join only its digest.
      const account = createHash('sha256').update(token.toLowerCase()).digest('hex')
      const body = req.method === 'POST' ? await readBody(req) : undefined
      const result = await dispatch(await loadStore(), account, body)
      res.statusCode = 200
      res.end(JSON.stringify(result))
    } catch (error) {
      const expected = error instanceof DispatchError
      if (!expected) console.error('Dispatch unavailable', error.name, error.code)
      res.statusCode = expected ? error.status : 503
      res.end(JSON.stringify({ error: expected ? error.message : 'Ride service unavailable. Try again shortly.' }))
    }
  }
}

export default createHandler(getStore)
