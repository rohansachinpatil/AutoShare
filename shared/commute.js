import {places} from './places.js'

// Compare departure times in Pune, with a circular window across midnight.
export function commute(state, now) {
  const local = t => new Date(t + 330*60000)
  const weekend = t => [0,6].includes(local(t).getUTCDay())
  const hour = local(now).getUTCHours()
  const saved = id => places.find(p=>p.id===id)
  const home=saved(state.home), office=saved(state.office)
  const trips=state.history.filter(r=>r.status==='completed' && now-r.createdAt<60*86400000)
  const scores=new Map()
  for (const trip of trips) {
    const gap=Math.abs(hour-local(trip.createdAt).getUTCHours())
    if (Math.min(gap,24-gap)>3) continue
    const key=trip.from.id+'-'+trip.to.id
    const item=scores.get(key) || {score:0,from:trip.from,to:trip.to}
    item.score+=(weekend(now)===weekend(trip.createdAt)?1:.35)*Math.pow(.5,(now-trip.createdAt)/(30*86400000))
    scores.set(key,item)
  }
  const best=[...scores.values()].sort((a,b)=>b.score-a.score)[0]
  if(best && (best.score>=1.25 || (!home&&!office)))return best
  const outbound=hour>=5 && hour<15
  const to=(outbound?office:home) || best?.to || trips[0]?.to || office || home || places[1]
  const from=[trips.find(r=>r.to.id===to.id)?.from,outbound?home:office,trips[0]?.to,places[0],places[1]].find(p=>p && p.id!==to.id)
  return {from,to}
}
