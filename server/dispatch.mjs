import { randomUUID } from 'node:crypto'
import { quote } from '../shared/fares.js'
import { places } from '../shared/places.js'

const stops = new Map(places.map(p => [p.id, p]))
const ongoing = ride => ['requested', 'accepted', 'started'].includes(ride.status)
const seatCount = rides => rides.reduce((sum, ride) => sum + ride.seats, 0)
const emptyProfile = { name: 'Alex', driver_name: '', plate: '', online: 0 }

export class DispatchError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}

function validate(condition, message, status) {
  if (!condition) throw new DispatchError(message, status)
}

function cleanName(name) {
  const value = typeof name === 'string' ? name.trim().replace(/\s+/gu, ' ') : ''
  validate(value.length > 0 && value.length <= 45 && !/[\p{Cc}<>]/u.test(value),
    'Enter a name up to 45 characters long.')
  return value
}

function locationOf(row) {
  const at = Number(row.located_at)
  return at > Date.now() - 45000 ? { lat: row.lat, lng: row.lng, at } : null
}

function publicRide(row) {
  const { id, kind, status, fare, seats, minutes, km, tip } = row
  return {
    id, kind, status, fare, seats, minutes, km, tip,
    from: stops.get(row.pickup), to: stops.get(row.destination),
    riderName: row.rider_name,
    createdAt: Number(row.created_at),
    acceptedAt: Number(row.accepted_at) || null,
    startedAt: Number(row.started_at) || null,
    completedAt: Number(row.completed_at) || null,
    cancelledAt: Number(row.cancelled_at) || null,
    driver: row.driver ? {
      name: row.driver_name, plate: row.plate,
      location: ongoing(row) ? locationOf(row) : null,
    } : null,
  }
}

function canPool(pool) {
  return pool.length > 0 && pool[0].kind === 'shared' &&
    pool[0].status === 'accepted' && seatCount(pool) < 3
}

async function requestsFor(query, pool) {
  if (pool.length && !canPool(pool)) return []
  const clause = pool.length ? "AND kind = 'shared' AND pickup = ? AND destination = ? AND seats <= ?" : ''
  const args = pool.length ? [pool[0].pickup, pool[0].destination, 3 - seatCount(pool)] : []
  const rows = await query(`SELECT * FROM autoshare_rides WHERE status = 'requested' ${clause}
    ORDER BY created_at LIMIT 100`, args)
  // Unmatched drivers only see the first name, stops and details of an open request.
  return rows.map(row => publicRide({ ...row, rider_name: row.rider_name.split(' ')[0] }))
}

async function state(query, account, storage) {
  const [profile] = await query('SELECT * FROM autoshare_profiles WHERE account = ?', [account])
  const user = profile ?? emptyProfile
  const result = {
    storage, name: user.name, points: 0, completedCount: 0, ride: null, history: [],
    driver: {
      name: user.driver_name, plate: user.plate, online: Boolean(user.online),
      location: locationOf(user), requests: [], rides: [], history: [], completedCount: 0, earnings: 0,
    },
  }
  if (!profile) return result

  const [passenger, driving, [totals]] = await Promise.all([
    query(`SELECT r.*, p.lat, p.lng, p.located_at FROM autoshare_rides r
      LEFT JOIN autoshare_profiles p ON r.driver = p.account
      WHERE r.rider = ? ORDER BY CASE WHEN r.status IN ('completed','cancelled') THEN 1 ELSE 0 END,
      r.created_at DESC LIMIT 101`, [account]),
    query(`SELECT * FROM autoshare_rides WHERE driver = ?
      ORDER BY CASE WHEN status IN ('completed','cancelled') THEN 1 ELSE 0 END,
      created_at DESC LIMIT 103`, [account]),
    query(`SELECT
      (SELECT count(*) FROM autoshare_rides WHERE rider = ? AND status = 'completed') AS trips,
      count(*) AS bookings, coalesce(sum(fare + tip), 0) AS earnings
      FROM autoshare_rides WHERE driver = ? AND status = 'completed'`, [account, account]),
  ])
  const pool = driving.filter(ongoing)
  const current = passenger.find(ongoing)
  result.completedCount = Number(totals.trips)
  result.points = 20 * result.completedCount
  result.ride = current ? publicRide(current) : null
  result.history = passenger.filter(r => !ongoing(r)).slice(0, 100).map(publicRide)
  result.driver.completedCount = Number(totals.bookings)
  result.driver.earnings = Number(totals.earnings)
  result.driver.rides = pool.map(row => publicRide({ ...row, ...result.driver.location, located_at: user.located_at }))
  result.driver.history = driving.filter(r => !ongoing(r)).slice(0, 100).map(publicRide)
  if (user.online) result.driver.requests = await requestsFor(query, pool)
  return result
}

const driverPool = (query, account) => query(`SELECT * FROM autoshare_rides
  WHERE driver = ? AND status IN ('accepted','started')`, [account])

const clearLocation = (query, account) => query(`UPDATE autoshare_profiles
  SET lat = NULL, lng = NULL, located_at = NULL WHERE account = ?`, [account])

async function mutate(query, account, body) {
  const { action, id } = body
  const now = Date.now()
  await query('INSERT INTO autoshare_profiles(account) VALUES (?) ON CONFLICT (account) DO NOTHING', [account])

  if (action === 'profile') {
    return query('UPDATE autoshare_profiles SET name = ? WHERE account = ?', [cleanName(body.name), account])
  }

  if (action === 'driver') {
    const name = cleanName(body.name)
    const plate = typeof body.plate === 'string' ? body.plate.trim().toUpperCase() : ''
    validate(/^[A-Z0-9 -]{4,16}$/.test(plate) && /[0-9]/.test(plate), 'Enter a valid registration number.')
    validate(typeof body.online === 'boolean', 'Choose your driver availability.')
    validate(!(await driverPool(query, account)).length, 'Finish your current trip before changing driver details.', 409)
    return query(`UPDATE autoshare_profiles SET driver_name = ?, plate = ?, online = ?,
      lat = NULL, lng = NULL, located_at = NULL WHERE account = ?`, [name, plate, Number(body.online), account])
  }

  if (action === 'location') {
    const { lat, lng } = body
    if (lat === null && lng === null) return clearLocation(query, account)
    validate(Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180,
      'Invalid location. Please try again.')
    validate((await driverPool(query, account)).length, 'Accept a ride before sharing location.', 409)
    return query('UPDATE autoshare_profiles SET lat = ?, lng = ?, located_at = ? WHERE account = ?',
      [lat, lng, now, account])
  }

  const [profile] = await query('SELECT * FROM autoshare_profiles WHERE account = ?', [account])
  if (action === 'request') {
    const from = stops.get(body.from?.id)
    const to = stops.get(body.to?.id)
    const { kind, seats } = body
    validate(from && to && from.id !== to.id, 'Choose two different stops.')
    validate(['shared', 'private'].includes(kind), 'Select a ride type.')
    validate([1, 2, 3].includes(seats), 'Select one to three seats.')
    const active = await query(`SELECT id FROM autoshare_rides
      WHERE rider = ? AND status IN ('requested','accepted','started')`, [account])
    validate(!active.length, 'You already have an active ride.', 409)
    const { fare, km, minutes } = quote(from, to, kind, seats)
    return query(`INSERT INTO autoshare_rides
      (id, rider, rider_name, pickup, destination, kind, seats, fare, km, minutes, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'requested', ?)`,
    [randomUUID(), account, profile.name, from.id, to.id, kind, seats, fare, km, minutes, now])
  }

  validate(typeof id === 'string' && id.length === 36, 'Select a ride.')
  const [ride] = await query('SELECT * FROM autoshare_rides WHERE id = ?', [id])
  validate(ride, 'Ride not found.', 404)

  if (action === 'tip' || action === 'cancel') {
    validate(ride.rider === account, 'Ride not found.', 404)
    if (action === 'tip') {
      const tip = body.tip
      validate(ride.status === 'completed', 'Wait until the trip ends to tip.', 409)
      validate(Number.isInteger(tip) && tip >= 0 && tip <= 500, 'Choose a cash tip between ₹0 and ₹500.')
      return query('UPDATE autoshare_rides SET tip = ? WHERE id = ?', [tip, id])
    }
    validate(['requested', 'accepted'].includes(ride.status), 'This ride can no longer be cancelled.', 409)
    await query("UPDATE autoshare_rides SET status = 'cancelled', cancelled_at = ? WHERE id = ?", [now, id])
    if (ride.driver && !(await driverPool(query, ride.driver)).length) await clearLocation(query, ride.driver)
    return
  }

  const pool = await driverPool(query, account)
  if (action === 'accept') {
    validate(profile.online, 'Go online to accept a request.', 409)
    validate(ride.status === 'requested', 'That request is no longer available.', 409)
    validate(!pool.length || (canPool(pool) && ride.kind === 'shared' &&
      ride.pickup === pool[0].pickup && ride.destination === pool[0].destination &&
      seatCount(pool) + ride.seats <= 3), 'This request cannot join your trip.', 409)
    return query(`UPDATE autoshare_rides SET status = 'accepted', accepted_at = ?,
      driver = ?, driver_name = ?, plate = ? WHERE id = ?`, [now, account, profile.driver_name, profile.plate, id])
  }

  validate(['start', 'complete', 'driverCancel'].includes(action), 'Unknown action.')
  validate(ride.driver === account, 'Ride not found.', 404)
  const required = action === 'complete' ? 'started' : 'accepted'
  validate(ride.status === required, 'This ride has already changed. Check its status.', 409)
  const status = action === 'start' ? 'started' : action === 'complete' ? 'completed' : 'cancelled'
  await query(`UPDATE autoshare_rides SET status = ?, ${status}_at = ? WHERE driver = ? AND status = ?`,
    [status, now, account, required])
  if (status !== 'started') await clearLocation(query, account)
}

export function dispatch(store, account, body) {
  return store.transaction(body !== undefined, async query => {
    if (body !== undefined) await mutate(query, account, body)
    return state(query, account, store.storage)
  })
}
