import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronRight, LocateFixed, Navigation, Pencil, UserRound } from 'lucide-react'
import {Publish} from './Live'
import RouteMap from './RouteMap'
import type { Act, Ride, State } from './types'
import './driver.css'

type Props = { state: State; busy: boolean; act: Act }
type DriverInfo = State['driver']
const cash = (amount: number) => '₹' + amount.toLocaleString('en-IN')
const sumFares = (rides: Ride[]) => rides.reduce((sum, ride) => sum + ride.fare + ride.tip, 0)
const seats = (ride: Ride) => ride.kind === 'private' ? 'Private auto' :
  `${ride.seats} shared seat${ride.seats === 1 ? '' : 's'}`

function Back({ onBack }: { onBack: () => void }) {
  return <button className="drv-back" type="button" aria-label="Back" onClick={onBack}><ArrowLeft size={21} /></button>
}

function DriverForm({ driver, defaultName, busy, act, close }: {
  driver: DriverInfo; defaultName: string; busy: boolean; act: Act; close: () => void
}) {
  const [name, setName] = useState(driver.name || defaultName)
  const [plate, setPlate] = useState(driver.plate)
  const editing = Boolean(driver.plate)
  return <form className="drv-form" onSubmit={async e => {
    e.preventDefault()
    if (await act('driver', { name: name.trim(), plate: plate.trim(), online: editing ? driver.online : true })) close()
  }}>
    <div className="drv-section-title">
      {editing && <Back onBack={close} />}
      <h2>{editing ? 'Driver details' : 'Register your auto'}</h2>
    </div>
    <p>{editing ? 'Riders will see your name and auto number.' : 'Add your name and auto number to start driving.'}</p>
    <label>Full name
      <input required autoComplete="name" maxLength={45} placeholder="Enter your name" value={name}
        onChange={e => setName(e.target.value)} />
    </label>
    <label>Auto number
      <input required autoCapitalize="characters" autoComplete="off" maxLength={16} minLength={4}
        placeholder="MH 12 AB 1234" value={plate} onChange={e => setPlate(e.target.value.toUpperCase())} />
    </label>
    <button className="drv-action" disabled={busy}>
      {busy ? 'Saving…' : editing ? 'Save details' : 'Go online'} <span><ArrowRight /></span>
    </button>
  </form>
}

function Route({ ride }: { ride: Ride }) {
  return <div className="drv-route">
    <div><span className="drv-sr">Pickup </span>{ride.from.name}</div>
    <div><span className="drv-sr">Drop-off </span>{ride.to.name}</div>
  </div>
}

function Requests({ requests, act, busy, matching }: {
  requests: Ride[]; act: Act; busy: boolean; matching?: boolean
}) {
  if (!requests.length) return matching ? null :
    <div className="drv-waiting" role="status"><span />Waiting for ride requests</div>
  return <section className="drv-requests">
    <h2>{matching ? 'Same route' : 'Ride requests'} · {requests.length}</h2>
    {requests.map(ride => <article key={ride.id} className="drv-request">
      <div className="drv-row">
        <div><strong>{ride.riderName}</strong><small>{seats(ride)} · ~{ride.km} km · ~{ride.minutes} min</small></div>
        <b>{cash(ride.fare)}</b>
      </div>
      <Route ride={ride} />
      <button className="drv-action" disabled={busy} onClick={() => act('accept', { id: ride.id })}>
        {matching ? 'Add to ride' : 'Accept ride'} <span><ArrowRight size={21} /></span>
      </button>
    </article>)}
  </section>
}

function Stats({ driver, open }: { driver: DriverInfo; open?: () => void }) {
  const count = driver.completedCount
  const Tag = open ? 'button' : 'div'
  return <Tag className="drv-stats" onClick={open} aria-label={open ? 'View driver history and earnings' : undefined}>
    <span><b>{count}</b><small>Completed</small></span>
    <span><b>{cash(driver.earnings)}</b><small>Total earnings</small>{open && <ChevronRight size={20} />}</span>
  </Tag>
}

function History({ driver, close }: { driver: DriverInfo; close: () => void }) {
  return <>
    <div className="drv-section-title"><Back onBack={close} /><h2>Ride history</h2></div>
    <Stats driver={driver} />
    {!driver.history.length && <p className="drv-waiting">No past rides yet</p>}
    {driver.history.map(ride => <article key={ride.id} className="drv-request">
      <div className="drv-row">
        <div>
          <strong>{ride.riderName}</strong>
          <small>{new Date(ride.createdAt).toLocaleString('en-IN', {
            day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit'
          })} · {seats(ride)}</small>
        </div>
        {ride.status === 'completed' ? <div className="drv-amount">
          <b>{cash(ride.fare + ride.tip)}</b>
          {ride.tip > 0 && <small>Includes {cash(ride.tip)} tip</small>}
        </div> : <strong>Cancelled</strong>}
      </div>
      <Route ride={ride} />
    </article>)}
  </>
}

// Only request coordinates after the driver opts in. The server also expires
// the last fix if this tab is closed or backgrounded during a ride.
function LiveLocation({ act, busy }: { act: Act; busy: boolean }) {
  const [sharing, setSharing] = useState(false)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const send = useRef(act)
  const locked = useRef(busy)
  useEffect(() => { send.current = act; locked.current = busy }, [act, busy])
  useEffect(() => {
    if (!sharing) return
    let stopped = false
    let pending: Promise<boolean> | undefined
    const update = () => navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      if (stopped || locked.current || pending) return
      pending = send.current('location', { lat: coords.latitude, lng: coords.longitude })
      const ok = await pending
      pending = undefined
      if (stopped) return
      setReady(ok)
      if (!ok) setSharing(false)
    }, reason => {
      if (stopped) return
      setError(reason.code === 1 ? 'Allow location access in your browser to share.' : 'Location unavailable. Try again.')
      setSharing(false)
    }, { enableHighAccuracy: true, timeout: 9500, maximumAge: 7000 })
    update()
    const timer = window.setInterval(update, 12000)
    return () => {
      stopped = true
      window.clearInterval(timer)
      // Invalidate any last fix after an in-flight update, including on role change.
      void Promise.resolve(pending).then(() => send.current('location', { lat: null, lng: null }))
    }
  }, [sharing])
  return <>
    <button className="drv-location" disabled={busy} aria-pressed={sharing} onClick={() => {
      setError('')
      if (!navigator.geolocation) {
        setError('Location access needs a supported browser and HTTPS.')
        return
      }
      setReady(false)
      setSharing(!sharing)
    }}>
      <LocateFixed size={19} />{sharing ? (ready ? 'Stop sharing location' : 'Locating… Tap to stop') : 'Share location with riders'}
    </button>
    {error && <small role="status">{error}</small>}
  </>
}

function ActiveTrip({ driver, act, busy }: { driver: DriverInfo; act: Act; busy: boolean }) {
  const [cancel, setCancel] = useState(false)
  const ride = driver.rides[0]
  const started = ride.status === 'started'
  const taken = driver.rides.reduce((sum, r) => sum + r.seats, 0)
  const total = sumFares(driver.rides)
  return <>
    <h1>{started ? 'On the way' : 'At pickup?'}</h1>
    <article className="drv-request">
      <div className="drv-row">
        <div><strong>{ride.kind === 'shared' ? `Shared · ${taken}/3 seats` : 'Private auto'}</strong>
          <small>~{ride.km} km · ~{ride.minutes} min</small></div>
        <div className="drv-amount"><b>{cash(total)}</b><small>{started ? 'Collect in cash' : 'Cash fare'}</small></div>
      </div>
      <Route ride={ride} />
      {driver.rides.map(rider => <div className="drv-rider" key={rider.id}>
        <UserRound size={18} /><strong>{rider.riderName}</strong>
        <span>{rider.kind === 'shared' ? `${rider.seats} × ${cash(rider.fare / rider.seats)}` : cash(rider.fare)}</span>
      </div>)}
    </article>
    <LiveLocation act={act} busy={busy} />
    {cancel && !started ? <>
      <p role="alert">Cancel this pickup for all riders?</p>
      <div className="drv-pair">
        <button disabled={busy} onClick={() => setCancel(false)}>Keep ride</button>
        <button disabled={busy} onClick={() => act('driverCancel', { id: ride.id })}>Cancel pickup</button>
      </div>
    </> : <>
      <button className="drv-action drive-primary" disabled={busy} onClick={() => act(started ? 'complete' : 'start', { id: ride.id })}>
        {busy ? 'Saving…' : started ? 'Complete ride' : 'Start ride'} <span>{started ? <Check /> : <ArrowRight />}</span>
      </button>
      {!started && <>
        <button className="drv-text" onClick={() => setCancel(true)}>Cancel pickup</button>
        <Requests matching requests={driver.requests} act={act} busy={busy} />
      </>}
    </>}
  </>
}

export default function Driver({ state, act, busy }: Props) {
  const { driver } = state
  const [view, setView] = useState<'home' | 'profile' | 'history'>('home')
  const [update, setUpdate] = useState('')
  const previous = useRef(driver.rides)
  const active = driver.rides[0]
  const destination = active?.status === 'started' ? active.to : active?.from
  const setup = !driver.plate || view === 'profile'
  const close = () => setView('home')

  useEffect(() => { window.scrollTo(0, 0) }, [view, Boolean(active)])
  useEffect(() => {
    const ended = driver.history.filter(ride => previous.current.some(old => old.id === ride.id))
    previous.current = driver.rides
    if (!ended.length) return
    const finished = ended.filter(ride => ride.status === 'completed')
    setUpdate(finished.length ? `Ride complete · ${cash(sumFares(finished))} cash` :
      driver.rides.length ? `${ended[0].riderName} cancelled` : 'Pickup cancelled')
  }, [driver])
  useEffect(() => {
    if (!update) return
    const timer = window.setTimeout(() => setUpdate(''), 4500)
    return () => window.clearTimeout(timer)
  }, [update])
  const departure=<Publish act={act} busy={busy} offset={state.offset} departure={driver.departure}/>
  return <main className="drv-page">
    {active ? <div className="drv-visual drv-map">
      <RouteMap expand from={active.from} to={active.to} location={driver.location} />
      <a className="drv-directions" target="_blank" rel="noreferrer"
        href={`https://www.google.com/maps/dir/?api=1&destination=${destination.lat},${destination.lng}&travelmode=driving`}>
        <Navigation size={17} fill="currentColor" /> {active.status === 'started' ? 'To drop-off' : 'To pickup'}
      </a>
    </div> : <div className={`drv-visual drv-hero ${setup || driver.online ? 'drv-bright' : ''}`}>
      <h1>{setup ? <>Drive with<br />AutoShare</> : view === 'history' ? <>Your<br />earnings</> :
        <>You’re<br />{driver.online ? 'online' : 'offline'}</>}</h1>
      <img src="/auto.svg" alt="" />
    </div>}
    <div className="drv-pane">
      {update && <div className="notice drv-update" role="status">{update}</div>}
      {active ? <>{driver.departure && departure}<ActiveTrip driver={driver} busy={busy} act={act} /></> :
        setup ? <>
          <DriverForm driver={driver} defaultName={state.name} busy={busy} act={act} close={close} />
        </> :
        view === 'history' ? <History driver={driver} close={close} /> :
        <>
          <div className="drv-row">
            {driver.departure
              ? <div className="drv-profile static">
                  <span><strong>{driver.name}</strong><small>{driver.plate}</small></span>
                </div>
              : <button className="drv-profile" onClick={() => setView('profile')} aria-label="Edit driver details">
                  <span><strong>{driver.name}</strong><small>{driver.plate}</small></span>
                  <Pencil size={16} />
                </button>}
            {driver.online && !driver.departure && <button className="drv-off" disabled={busy}
              onClick={() => act('driver', { name: driver.name, plate: driver.plate, online: false })}>Go offline</button>}
          </div>
          {driver.online ? <>
            {driver.departure ? departure : <>
              <Publish act={act} busy={busy} offset={state.offset} departure={null} />
              <Requests requests={driver.requests} act={act} busy={busy} />
            </>}
          </> : <>
            <button className="drv-action" disabled={busy}
              onClick={() => act('driver', { name: driver.name, plate: driver.plate, online: true })}>
              {busy ? 'Going online…' : 'Go online'} <span><ArrowRight /></span>
            </button>
            <small className="drv-hint">Go online to post a departure and accept ride requests.</small>
          </>}
          <Stats driver={driver} open={() => setView('history')} />
        </>}
    </div>
  </main>
}
