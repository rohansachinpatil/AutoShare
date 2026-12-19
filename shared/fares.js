import distances from './km.json' with { type: 'json' }

const radians = degrees => degrees * Math.PI / 180

// Fallback for a new stop added before the routing data is rebuilt.
function estimateKm(from, to) {
  const dLat = radians(to.lat - from.lat)
  const dLng = radians(to.lng - from.lng)
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(dLng / 2) ** 2
  return 1.3 * 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)))
}

export function quote(from, to, kind, seats, filled = 0) {
  const route = distances[`${from.id}:${to.id}`] ?? estimateKm(from, to)
  const km = Math.max(0.5, Math.round(route * 10) / 10)
  const minutes = Math.max(2, Math.ceil(km * 3))
  const fare = kind === 'private'
    ? Math.max(30, Math.round(15 + 15 * km))
    : (Math.max(15, Math.round(9 + 5 * km)) + filled) * seats
  return { fare, km, minutes }
}
