import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openStore } from '../server/store.mjs'
import { createHandler, identityFromClaims } from '../api/dispatch.mjs'
import { dispatch } from '../server/dispatch.mjs'
import { places } from '../shared/places.js'
import { quote } from '../shared/fares.js'
import distances from '../shared/km.json' with { type: 'json' }

const [from, to, elsewhere] = places
const request = { action: 'request', from, to, kind: 'shared', seats: 1 }
const register = { action: 'driver', name: 'Sam', plate: 'MH 12 ZZ 0001', online: true }
const location = { action: 'location', lat: 18.517, lng: 73.84 }

// Run on isolated SQLite by default. Optionally exercise PostgreSQL using
// a separate test connection with permission to create temporary schemas.
async function setup(t) {
  const url = process.env.AUTOSHARE_TEST_DATABASE_URL
  let cleanup, store
  if (url) {
    const { default: postgres } = await import('postgres')
    const sql = postgres(url, { onnotice() {} })
    const schema = 'autoshare_test_' + randomUUID().replaceAll('-', '')
    await sql`CREATE SCHEMA ${sql(schema)}`
    cleanup = async () => {
      await sql`DROP SCHEMA ${sql(schema)} CASCADE`
      await sql.end()
    }
    const connection = new URL(url)
    connection.searchParams.set('search_path', schema)
    store = await openStore({ url: connection.toString() })
  } else {
    store = await openStore()
  }
  t.after(async () => {
    await store.close()
    await cleanup?.()
  })
  return { store, act: (account, payload) => dispatch(store, account, payload) }
}

test('all meeting points use directional route distances and consistent per-seat or whole-auto prices', () => {
  for (const pickup of places) {
    for (const drop of places) {
      if (pickup.id === drop.id) continue
      const first = quote(pickup, drop, 'shared', 1)
      assert.equal(first.km, distances[`${pickup.id}:${drop.id}`])
      assert.ok(first.km > 0 && first.minutes > 0 && first.fare >= 15)
      assert.equal(quote(pickup, drop, 'shared', 3).fare, 3 * first.fare)
      assert.equal(quote(pickup, drop, 'private', 1).fare, quote(pickup, drop, 'private', 3).fare)
      // More vacant seats must cost less than a fuller auto.
      const twoFilled = quote(pickup, drop, 'shared', 1, 2).fare
      const oneFilled = quote(pickup, drop, 'shared', 1, 1).fare
      assert.ok(first.fare < oneFilled && oneFilled < twoFilled)
      assert.equal(quote(pickup, drop, 'shared', 2, 1).fare, 2 * oneFilled)
    }
  }
})

test('waiting screen counts down a two-minute window capped by the departure time', async () => {
  const { WAIT_MS, waitingSeconds, clockTime } = await import('../shared/waiting.js')
  const booked = 1_000_000
  assert.equal(WAIT_MS, 120_000)
  assert.equal(waitingSeconds(booked, booked + 900_000, booked), 120)
  assert.equal(clockTime(waitingSeconds(booked, booked + 900_000, booked)), '2:00')
  assert.equal(clockTime(waitingSeconds(booked, booked + 900_000, booked + 61_000)), '0:59')
  assert.equal(clockTime(waitingSeconds(booked, booked + 900_000, booked + 121_000)), '0:00')
  assert.equal(waitingSeconds(booked, booked + 30_000, booked), 30)
  assert.equal(waitingSeconds(undefined, booked, booked - 120_000), 120)
  assert.equal(waitingSeconds(undefined, booked, booked), 0)
})

test('pool accepts matching stops up to three seats, then starts and completes together', async t => {
  const { act } = await setup(t)
  await act('a', { action: 'profile', name: 'Asha Patil' })
  const first = (await act('a', { ...request, fare: 1, from: { ...from, lat: 0 } })).ride
  const second = (await act('b', { ...request, seats: 2 })).ride
  const extra = (await act('c', { ...request, seats: 3 })).ride
  const other = (await act('d', { ...request, to: elsewhere })).ride
  const fullAuto = (await act('e', { ...request, kind: 'private' })).ride
  assert.equal(first.fare, quote(from, to, 'shared', 1).fare)
  assert.equal(first.from.lat, from.lat)
  assert.equal(second.fare, 2 * first.fare)
  const online = await act('driver', register)
  assert.equal(online.driver.requests.find(r => r.id === first.id).riderName, 'Asha')
  const join = ride => act('driver', { action: 'accept', id: ride.id })
  const matched = await join(first)
  assert.deepEqual(matched.driver.requests.map(r => r.id), [second.id])
  for (const ride of [extra, other, fullAuto]) await assert.rejects(join(ride), { status: 409 })
  const full = await join(second)
  assert.equal(full.driver.rides.length, 2)
  assert.deepEqual(full.driver.requests, [])
  await act('driver', location)
  assert.equal((await act('b')).ride.driver.location.lat, location.lat)
  assert.equal((await act('d')).ride.driver, null)
  assert.equal((await act('visitor')).driver.requests.length, 0)
  await act('driver', { action: 'start', id: first.id })
  assert.equal((await act('b')).ride.status, 'started')
  await assert.rejects(act('a', { action: 'cancel', id: first.id }), { status: 409 })
  const done = await act('driver', { action: 'complete', id: second.id })
  assert.equal(done.driver.location, null)
  assert.equal(done.driver.completedCount, 2)
  const passenger = await act('a', { action: 'tip', id: first.id, tip: 10 })
  assert.equal(passenger.ride, null)
  assert.equal(passenger.points, 20)
  assert.equal(passenger.history[0].driver.location, null)
  assert.equal(passenger.history[0].tip, 10)
  assert.equal((await act('driver')).driver.earnings, first.fare + second.fare + 10)
  await assert.rejects(act('driver', { action: 'complete', id: second.id }), { status: 409 })
})

test('concurrent duplicate requests and competing drivers have just one winner', async t => {
  const { act } = await setup(t)
  const claims = await Promise.allSettled([act('rider', request), act('rider', request)])
  assert.equal(claims.filter(c => c.status === 'fulfilled').length, 1)
  const { id } = (await act('rider')).ride
  const drivers = ['d1', 'd2']
  await Promise.all(drivers.map(d => act(d, register)))
  const match = await Promise.allSettled(drivers.map(d => act(d, { action: 'accept', id })))
  assert.equal(match.filter(r => r.status === 'fulfilled').length, 1)
  const winner = drivers[match.findIndex(r => r.status === 'fulfilled')]
  await assert.rejects(act(winner, { ...register, online: false }), { status: 409 })
  await assert.rejects(act('stranger', { action: 'cancel', id }), { status: 404 })
  await assert.rejects(act('stranger', { action: 'start', id }), { status: 404 })
  await assert.rejects(act(winner, { action: 'complete', id }), { status: 409 })
  await act(winner, location)
  await act('rider', { action: 'cancel', id })
  assert.equal((await act(winner)).driver.location, null)
  assert.equal((await act('rider')).points, 0)
})

test('private bookings can run in one browser, never pool and never leak GPS to history', async t => {
  const { act } = await setup(t)
  const { id } = (await act('browser', { ...request, kind: 'private' })).ride
  const extra = (await act('other', request)).ride
  await act('browser', register)
  const matched = await act('browser', { action: 'accept', id })
  assert.equal(matched.driver.requests.length, 0)
  await assert.rejects(act('browser', { action: 'accept', id: extra.id }), { status: 409 })
  await act('browser', location)
  const cancelled = await act('browser', { action: 'driverCancel', id })
  assert.equal(cancelled.ride, null)
  assert.equal(cancelled.history[0].status, 'cancelled')
  assert.equal(cancelled.driver.location, null)
  await act('browser', { action: 'accept', id: extra.id })
  await act('browser', location)
  assert.equal((await act('browser')).history[0].driver.location, null)
  await act('browser', { action: 'location', lat: null, lng: null })
  assert.equal((await act('other')).ride.driver.location, null)
})

test('HTTP adapter rejects invalid sessions and malformed inputs without creating rides', async t => {
  const { store } = await setup(t)
  const server = createServer(createHandler(() => store, true))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/api/dispatch'
  const token = randomUUID()
  const headers = { authorization: 'Bearer ' + token, 'content-type': 'application/json' }
  const post = body => fetch(url, { method: 'POST', headers, body })
  assert.equal((await fetch(url)).status, 401)
  assert.equal((await post('[bad')).status, 400)
  assert.equal((await post(JSON.stringify({ ...request, padding: '0'.repeat(8500) }))).status, 413)
  for (const invalid of [{ seats: 4 }, { seats: 1.5 }, { to: from }, { kind: 'free' }, { from: { id: 'unknown' } }]) {
    assert.equal((await post(JSON.stringify({ ...request, ...invalid }))).status, 400)
  }
  const initial = await fetch(url, { headers })
  assert.match(initial.headers.get('cache-control'), /no-store/)
  assert.equal((await initial.json()).ride, null)
  const booked = await post(JSON.stringify(request))
  assert.equal(booked.status, 200)
  const body = await booked.text()
  assert.ok(!body.includes(token))
  assert.equal(JSON.parse(body).ride.status, 'requested')
})

test('local SQLite resumes the latest trip after a restart', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'auto-test-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const options = { filename: join(dir, 'rides.db') }
  const initial = await openStore(options)
  const booking = await dispatch(initial, 'me', request)
  await initial.close()
  const restored = await openStore(options)
  assert.deepEqual(await dispatch(restored, 'me'), booking)
  await restored.close()
})

test('drivers can sign in and register directly, and departures use vacancy pricing, seat limits and closing', async t=>{
  const {store,act}=await setup(t)
  await act('driver',register)
  const listing=await act('driver',{action:'publish',from,to,wait:5,stand:'Stand 2'})
  const id=listing.driver.departure.id
  const base=quote(from,to,'shared',1).fare
  const join={...request,departureId:id,seats:2,expectedFare:base*2}
  assert.equal((await act('a')).departures[0].filled,0)
  await assert.rejects(act('driver',join))
  await assert.rejects(act('a',{...join,to:elsewhere}))
  const results=await Promise.allSettled(['a','b'].map(r=>act(r,join)))
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
  const rider=results[0].status==='fulfilled'?'a':'b'
  const {ride}=await act(rider)
  assert.equal(ride.departure.filled,2)
  await assert.rejects(act('driver',{action:'withdraw',id}))
  const thirdFare=quote(from,to,'shared',1,2).fare
  assert.ok(thirdFare>base)
  await assert.rejects(act('c',{...join,seats:1,expectedFare:base}),/fare changed/)
  await assert.rejects(act('c',{...join,seats:1,expectedFare:base+1}),/fare changed/)
  const last=await act('c',{...join,seats:1,expectedFare:thirdFare})
  assert.equal(last.ride.fare,thirdFare)
  assert.equal((await act(rider)).ride.fare,base*2)
  assert.equal((await act(rider)).ride.departure.filled,3)
  assert.equal((await act('d')).departures.length,0)
  await act('c',{action:'cancel',id:last.ride.id})
  assert.equal((await act('d')).departures[0].filled,2)
  await store.transaction(true,q=>q('UPDATE autoshare_departures SET leaves_at=1'))
  await assert.rejects(act('d',{...join,seats:1}))
  await act('driver',{action:'start',id:ride.id})
  assert.equal((await act(rider)).ride.status,'started')
  await act('driver',{action:'complete',id:ride.id})
  assert.equal((await act('driver')).driver.departure,null)
})

test('each Google account maps to a separate rider and driver data space', async t=>{
  const claims = sub => ({sub,email_verified:true,name:'Asha',firebase:{sign_in_provider:'google.com'}})
  const first = identityFromClaims(claims('firebase-uid-a'),'autoshare-test')
  const second = identityFromClaims(claims('firebase-uid-b'),'autoshare-test')
  assert.equal(first.account,createHash('sha256').update('autoshare-test:firebase-uid-a').digest('hex'))
  assert.notEqual(first.account,second.account)
  assert.equal(identityFromClaims({...claims('firebase-uid-a'),uid:'someone-else'},'autoshare-test').account,first.account)
  assert.throws(()=>identityFromClaims({uid:'firebase-uid-a',email_verified:true,firebase:{sign_in_provider:'google.com'}},'autoshare-test'),{status:401})
  assert.throws(()=>identityFromClaims({...claims('x'),email_verified:false},'autoshare-test'),{status:401})

  const {act}=await setup(t)
  await act(first.account,{action:'profile',name:'Asha Patil',home:from.id,office:to.id})
  await act(first.account,{...request,kind:'private'})
  await act(second.account,register)
  const asha=await act(first.account)
  const sam=await act(second.account)
  assert.equal(asha.name,'Asha Patil')
  assert.equal(asha.home,from.id)
  assert.equal(asha.ride.kind,'private')
  assert.equal(sam.name,'Alex')
  assert.equal(sam.home,'')
  assert.equal(sam.ride,null)
  assert.equal(sam.history.length,0)
  assert.equal(sam.driver.plate,register.plate)
  assert.equal(asha.driver.plate,'')
  assert.equal(asha.driver.requests.length>0,false)
})

test('deployed API rejects a local UUID before opening storage', async t=>{
  const old=process.env.VITE_FIREBASE_PROJECT_ID
  process.env.VITE_FIREBASE_PROJECT_ID='demo-autoshare'
  t.after(()=>{
    if(old===undefined)delete process.env.VITE_FIREBASE_PROJECT_ID
    else process.env.VITE_FIREBASE_PROJECT_ID=old
  })
  let opened=false
  const server=createServer(createHandler(()=>{opened=true}))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const url='http://127.0.0.1:'+server.address().port+'/api/dispatch'
  const response=await fetch(url,{headers:{authorization:'Bearer '+randomUUID()}})
  assert.equal(response.status,401)
  assert.equal(opened,false)
})

test('saved places are private and commute suggestions follow Pune hours and completed trips', async t=>{
  const {act}=await setup(t)
  const {commute}=await import('../shared/commute.js')
  const settings={action:'profile',name:'Asha',home:from.id,office:to.id}
  await act('a',settings)
  await assert.rejects(act('a',{...settings,office:from.id}))
  const state=await act('a')
  assert.equal((await act('b')).home,'')
  const morning=Date.parse('2026-12-16T08:00:00+05:30')
  assert.equal(commute(state,morning).to.id,to.id)
  assert.equal(commute(state,morning+10*3600000).to.id,from.id)
  state.history=[1,2].map(days=>({from,to:elsewhere,createdAt:morning-days*86400000,status:'completed'}))
  assert.equal(commute(state,morning).to.id,elsewhere.id)
  state.history[0].status='cancelled'
  assert.equal(commute(state,morning).to.id,to.id)
})
