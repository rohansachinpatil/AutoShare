import { createHash } from 'node:crypto'
import { dispatch, DispatchError } from '../server/dispatch.mjs'
import { tokenVerifier } from '../server/firebase.mjs'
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

// Raw Firebase ID token claims use `sub` (mirrored in `user_id`), not the
// Admin SDK's synthetic `uid`. Every account must map to its own `sub`.
export function identityFromClaims(claims, projectId) {
  if(!claims?.email_verified || claims.firebase?.sign_in_provider!=='google.com')
    throw new DispatchError('Sign in again with Google.',401)
  const uid=typeof claims.sub==='string'?claims.sub:''
  if(!uid) throw new DispatchError('Sign in again.',401)
  const name=String(claims.name||'Rider').replace(/[<>\p{Cc}]/gu,'').trim().slice(0,45)||'Rider'
  return {name,account:createHash('sha256').update(projectId+':'+uid).digest('hex')}
}

async function googleIdentity(header) {
  const projectId=process.env.VITE_FIREBASE_PROJECT_ID
  if(!projectId || process.env.FIREBASE_AUTH_EMULATOR_HOST)
    throw new DispatchError('Sign-in is unavailable.',503)
  const token=/^Bearer (\S+)$/i.exec(header)?.[1]
  if(!token || token.length>8192) throw new DispatchError('Sign in again.',401)
  const claims=await tokenVerifier(projectId)(token)
  return identityFromClaims(claims, projectId)
}

export function createHandler(loadStore, local=false) {
  return async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'private, no-store')
    try {
      if (req.method !== 'GET' && req.method !== 'POST') {
        res.setHeader('Allow', 'GET, POST')
        throw new DispatchError('Use GET or POST.', 405)
      }
      const header=req.headers.authorization ?? ''
      const identity=local ? undefined : await googleIdentity(header)
      const token=bearer.exec(header)?.[1]
      if(!identity && !token) throw new DispatchError('Missing or invalid session.',401)
      const account=identity?.account ?? createHash('sha256').update(token.toLowerCase()).digest('hex')
      const body = req.method === 'POST' ? await readBody(req) : undefined
      const result = await dispatch(await loadStore(), account, body, identity)
      res.statusCode = 200
      res.end(JSON.stringify({...result,now:Date.now()}))
    } catch (error) {
      const expected = error instanceof DispatchError
      if (!expected) console.error('Dispatch unavailable', error.name, error.code)
      res.statusCode = expected ? error.status : 503
      res.end(JSON.stringify({ error: expected ? error.message : 'Ride service unavailable. Try again shortly.' }))
    }
  }
}

export default createHandler(getStore)
