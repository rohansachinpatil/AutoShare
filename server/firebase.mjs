import { createPublicKey, verify } from 'node:crypto'

// Google's rotating public keys for Firebase ID tokens.
const keySetUrl = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
const minCache = 60_000
const maxCache = 24 * 60 * 60 * 1000
const retryAfterFailure = 30_000

async function fetchGoogleKeys() {
  const response = await fetch(keySetUrl, { signal: AbortSignal.timeout(5000) })
  if (!response.ok) throw new Error('Google signing keys unavailable.')
  const body = await response.json()
  if (!Array.isArray(body?.keys)) throw new Error('Google signing keys malformed.')
  const keys = new Map()
  for (const jwk of body.keys) {
    if (jwk?.kty !== 'RSA' || typeof jwk.kid !== 'string' || !jwk.kid) continue
    try {
      keys.set(jwk.kid, createPublicKey({ key: jwk, format: 'jwk' }))
    } catch {}
  }
  if (!keys.size) throw new Error('Google signing keys empty.')
  const maxAge = /max-age=(\d+)/i.exec(response.headers.get('cache-control') ?? '')
  const ttl = Math.min(maxCache, Math.max(minCache, maxAge ? Number(maxAge[1]) * 1000 : 60 * 60 * 1000))
  return { keys, ttl }
}

// Verifies Firebase ID tokens using Google's public keys. The checks match the
// Admin SDK: signature, project audience and issuer, lifetime, subject, and
// auth time. Callers still check email_verified and the Google sign-in provider.
export function createTokenVerifier({ projectId, fetchKeys = fetchGoogleKeys, now = Date.now }) {
  let keys
  let expiresAt = 0
  let refreshedAt = 0
  let inflight

  async function refresh() {
    if (inflight) return inflight
    inflight = (async () => {
      refreshedAt = now()
      try {
        const result = await fetchKeys()
        keys = result.keys
        expiresAt = now() + result.ttl
      } catch (error) {
        // Keep serving cached keys for a short grace period during key-endpoint outages.
        if (keys) {
          expiresAt = now() + retryAfterFailure
          return
        }
        throw error
      } finally {
        inflight = undefined
      }
    })()
    return inflight
  }

  async function keyFor(kid) {
    if (!keys || now() >= expiresAt) await refresh()
    let key = keys?.get(kid)
    if (!key && now() - refreshedAt > retryAfterFailure) {
      await refresh()
      key = keys?.get(kid)
    }
    return key ?? null
  }

  return async function verifyIdToken(token) {
    if (typeof token !== 'string' || token.length > 8192) return null
    const parts = token.split('.')
    if (parts.length !== 3) return null
    let header, claims
    try {
      header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'))
      claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    } catch {
      return null
    }
    if (header?.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) return null
    if (!claims || typeof claims !== 'object' || Array.isArray(claims)) return null
    const key = await keyFor(header.kid)
    if (!key) return null
    let valid = false
    try {
      valid = verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, Buffer.from(parts[2], 'base64url'))
    } catch {
      return null
    }
    if (!valid) return null
    const seconds = Math.floor(now() / 1000)
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
    if (!audiences.includes(projectId)) return null
    if (claims.iss !== 'https://securetoken.google.com/' + projectId) return null
    if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128) return null
    if (claims.user_id !== undefined && claims.user_id !== claims.sub) return null
    if (typeof claims.exp !== 'number' || !Number.isFinite(claims.exp) || claims.exp <= seconds) return null
    if (typeof claims.iat !== 'number' || !Number.isFinite(claims.iat) || claims.iat > seconds) return null
    if (typeof claims.auth_time !== 'number' || !Number.isFinite(claims.auth_time) || claims.auth_time > seconds) return null
    return claims
  }
}

const verifiers = new Map()
export function tokenVerifier(projectId) {
  let verifier = verifiers.get(projectId)
  if (!verifier) {
    verifier = createTokenVerifier({ projectId })
    verifiers.set(projectId, verifier)
  }
  return verifier
}
