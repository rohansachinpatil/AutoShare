import test from 'node:test'
import assert from 'node:assert/strict'
import { createPublicKey, generateKeyPairSync, sign } from 'node:crypto'
import { createTokenVerifier } from '../server/firebase.mjs'

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey
const projectId = 'autoshare-test'
const kid = 'test-key'
const publicJwk = { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' }
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const seconds = () => Math.floor(Date.now() / 1000)

function token(overrides = {}, { signer = privateKey, header = {}, headerKid = kid } = {}) {
  const issued = seconds()
  const claims = {
    aud: projectId,
    iss: 'https://securetoken.google.com/' + projectId,
    sub: 'uid-123',
    iat: issued - 10,
    auth_time: issued - 10,
    exp: issued + 3600,
    email_verified: true,
    name: 'Asha',
    firebase: { sign_in_provider: 'google.com' },
    ...overrides,
  }
  const head = encode({ alg: 'RS256', kid: headerKid, typ: 'JWT', ...header })
  const body = encode(claims)
  const signature = sign('RSA-SHA256', Buffer.from(head + '.' + body), signer).toString('base64url')
  return head + '.' + body + '.' + signature
}

function setup({ ttl = 60_000, fail = false } = {}) {
  let calls = 0
  let clock = Date.now()
  const verifier = createTokenVerifier({
    projectId,
    now: () => clock,
    fetchKeys: async () => {
      calls++
      if (fail) throw new Error('Google signing keys unavailable.')
      return { keys: new Map([[kid, createPublicKey({ key: publicJwk, format: 'jwk' })]]), ttl }
    },
  })
  return {
    verifier,
    calls: () => calls,
    advance: ms => { clock += ms },
  }
}

test('verifies a Google Firebase ID token and caches the signing keys', async () => {
  const { verifier, calls } = setup()
  const claims = await verifier(token())
  assert.equal(claims.sub, 'uid-123')
  assert.equal(claims.email_verified, true)
  assert.equal(claims.firebase.sign_in_provider, 'google.com')
  assert.equal(calls(), 1)
  assert.ok(await verifier(token()))
  assert.equal(calls(), 1)
})

test('rejects malformed, tampered and wrongly signed tokens', async () => {
  const { verifier, calls } = setup()
  assert.equal(await verifier(''), null)
  assert.equal(await verifier('not-a-jwt'), null)
  assert.equal(await verifier('a.b'), null)
  assert.equal(await verifier('a.b.c'), null)
  const valid = token()
  const [head, body, signature] = valid.split('.')
  assert.equal(await verifier(head + '.' + body + '.' + signature.slice(0, -4) + 'AAAA'), null)
  const tampered = encode({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), sub: 'someone-else' })
  assert.equal(await verifier(head + '.' + tampered + '.' + signature), null)
  assert.equal(await verifier(token({}, { signer: other })), null)
  assert.equal(await verifier(token({}, { header: { alg: 'none' } })), null)
  assert.equal(await verifier(token({}, { header: { alg: 'HS256' } })), null)
  assert.equal(await verifier(token({}, { headerKid: '' })), null)
  assert.equal(calls(), 1)
})

test('rejects tokens with invalid claims', async () => {
  const { verifier } = setup()
  const issued = seconds()
  assert.equal(await verifier(token({ aud: 'another-project' })), null)
  assert.equal(await verifier(token({ iss: 'https://securetoken.google.com/another-project' })), null)
  assert.equal(await verifier(token({ iss: 'https://accounts.google.com' })), null)
  assert.equal(await verifier(token({ exp: issued - 1 })), null)
  assert.equal(await verifier(token({ iat: issued + 300 })), null)
  assert.equal(await verifier(token({ auth_time: issued + 300 })), null)
  assert.equal(await verifier(token({ sub: '' })), null)
  assert.equal(await verifier(token({ sub: 'x'.repeat(129) })), null)
  assert.equal(await verifier(token({ sub: 'uid-123', user_id: 'another-uid' })), null)
  assert.ok(await verifier(token({ sub: 'uid-123', user_id: 'uid-123' })))
  assert.equal(await verifier(token({ aud: ['other', projectId] })) !== null, true)
})

test('refreshes keys when the cache expires or an unknown key id appears', async () => {
  const { verifier, calls, advance } = setup({ ttl: 60_000 })
  assert.ok(await verifier(token()))
  assert.equal(calls(), 1)
  assert.equal(await verifier(token({}, { headerKid: 'unknown' })), null)
  assert.equal(calls(), 1)
  advance(31_000)
  assert.equal(await verifier(token({}, { headerKid: 'unknown' })), null)
  assert.equal(calls(), 2)
  advance(61_000)
  assert.ok(await verifier(token()))
  assert.equal(calls(), 3)
})

test('keeps serving cached keys during a key-endpoint outage and fails closed without keys', async () => {
  const cached = setup({ ttl: 60_000 })
  assert.ok(await cached.verifier(token()))
  assert.equal(cached.calls(), 1)

  let fail = false
  let clock = Date.now()
  const verifier = createTokenVerifier({
    projectId,
    now: () => clock,
    fetchKeys: async () => {
      if (fail) throw new Error('offline')
      return { keys: new Map([[kid, createPublicKey({ key: publicJwk, format: 'jwk' })]]), ttl: 60_000 }
    },
  })
  assert.ok(await verifier(token()))
  fail = true
  clock += 120_000
  assert.ok(await verifier(token()))
  clock += 60_000
  await assert.rejects(() => createTokenVerifier({
    projectId,
    fetchKeys: async () => { throw new Error('offline') },
  })(token()), /offline/)
})
