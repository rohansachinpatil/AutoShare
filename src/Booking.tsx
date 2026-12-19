import {useState, useRef, useEffect} from 'react'
import {ArrowDownUp, Check, LocateFixed, MapPin, Minus, Plus, Search, X} from 'lucide-react'
import {places} from '../shared/places.js'
import {quote} from '../shared/fares.js'
import {Autos} from './Live'
import type {Act,Departure,Kind,Place,Ride,State} from './types'
import {go, Back} from './ui'
import type {Pair} from './ui'
import {userKey} from './Auth'
import RouteMap from './RouteMap'

type PickerProps = {
  from:Place; to?:Place; setFrom:(value:Place)=>void; setTo:(value?:Place)=>void
  history:Ride[]; departures:Departure[]; notify:(message:string)=>void
}
export function PickRoute({from,to,setFrom,setTo,history,departures,notify}:PickerProps) {
  const [picking,setPicking]=useState<'from'|'to'>('to')
  const [search,setSearch]=useState('')
  const [locating,setLocating]=useState(false)
  const [reason,setReason]=useState('')
  const dialog=useRef<HTMLDialogElement>(null)
  const input=useRef<HTMLInputElement>(null)
  const recent=Array.from(new Set(history.map(r=>r.to.id))).filter(id=>id!==from.id)
  const quick=Array.from(new Set([...recent,...['station','airport','swargate','deccan']])).filter(id=>id!==from.id).slice(0,3)
  const options=places.filter(p=>p.id!==(picking==='from'?to:from)?.id&&p.name.toLowerCase().includes(search.trim().toLowerCase()))
  const destination=to&&to.id!==from.id?to:undefined
  const ready=Boolean(destination)
  const routeListings=destination?departures
    .filter(d=>d.from.id===from.id&&d.to.id===destination.id&&d.capacity>d.filled)
    .toSorted((a,b)=>a.leavesAt-b.leavesAt):[]
  const vacant=routeListings.reduce((sum,d)=>sum+Math.max(0,d.capacity-d.filled),0)
  const fareFrom=routeListings.length?Math.min(...routeListings.map(d=>quote(from,d.to,'shared',1,d.filled).fare)):null
  const pick=(action:'from'|'to')=>{
    setPicking(action)
    setSearch('')
    setReason('')
    dialog.current?.showModal()
    input.current?.focus()
  }
  const update=(stop:Place)=>{
    if(picking==='from')setFrom(stop)
    else setTo(stop)
    dialog.current?.close()
  }
  const nearest=()=>{
    if(!navigator.geolocation){setReason('Location unavailable. Choose a pickup below.');return}
    setLocating(true)
    navigator.geolocation.getCurrentPosition(({coords})=>{
      setLocating(false)
      if(!dialog.current?.open)return
      const km=(p:Place)=>Math.hypot((p.lat-coords.latitude)*111,(p.lng-coords.longitude)*105)
      const near=places.toSorted((a,b)=>km(a)-km(b))[0]
      if(km(near)>5){setReason('No pickup within 5 km. Choose a Pune stop below.');return}
      if(near.id===to?.id){setReason('The nearest stop is your destination. Choose another pickup.');return}
      setFrom(near)
      dialog.current.close()
      notify(near.name+' is '+Math.round(km(near)*1000)+' m away')
    },()=>{setLocating(false);setReason('Couldn’t locate you. Choose a pickup below.')},{timeout:8000})
  }
  return <main className="split planner">
    <section className="stage-map">
      <RouteMap from={from} to={to}/>
      <Back onClick={()=>go('home')}/>
    </section>
    <section className="sheet">
      <h1 className="display">Where to?</h1>
      <div className="stops">
        <button onClick={()=>pick('from')}><small>Pickup</small>{from.name}</button>
        <button onClick={()=>pick('to')}><small>Destination</small>{to?.name||<span>Where are you going?</span>}</button>
        <button className="swap" aria-label="Swap stops" disabled={!to} onClick={()=>{if(to){setTo(from);setFrom(to)}}}><ArrowDownUp size={21}/></button>
      </div>
      {ready&&<div className={`route-availability${routeListings.length?'':' unserved'}`} role="status">
        {routeListings.length
          ? <>
              <span><b>{routeListings.length}</b> auto{routeListings.length===1?'':'s'}</span>
              <span><b>{vacant}</b> vacant seat{vacant===1?'':'s'}</span>
              <span>from <b>₹{fareFrom}</b></span>
            </>
          : <span>No autos on this route yet · on-demand available</span>}
      </div>}
      <h3>{recent.length>=3?'Recent places':'Suggested places'}</h3>
      <div className="quick">{quick.map(id=>{
        const place=places.find(p=>p.id===id)!
        return <button key={id} aria-pressed={id===to?.id} onClick={()=>setTo(place)}>{place.name}</button>
      })}</div>
      <div className="continue">
        <button className="primary" onClick={()=>ready?go('choose'):pick('to')}>
          {ready?(routeListings.length?`See ${routeListings.length} auto${routeListings.length===1?'':'s'}`:'Continue'):'Choose destination'}
        </button>
      </div>
    </section>
    <dialog className="picker" ref={dialog} aria-label="Choose a Pune stop">
      <div className="picker-head">
        <h2 className="display">{picking==='from'?'Pick up at':'Where to?'}</h2>
        <button aria-label="Close" onClick={()=>dialog.current?.close()}><X/></button>
      </div>
      <label className="search"><Search size={20}/><input type="search" ref={input} placeholder="Search Pune stops" value={search}
        onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&options[0])update(options[0])}}/></label>
      {picking==='from' && <button className="near" disabled={locating} onClick={nearest}><LocateFixed size={19}/>{locating?'Locating…':'Use nearest pickup stop'}</button>}
      {reason&&<small role="status">{reason}</small>}
      <div className="place-options">
        {options.map(place=><button key={place.id} onClick={()=>update(place)}>
          <i><MapPin size={19} fill="black" color="white"/></i>{place.name}
          {place.id===(picking==='from'?from:to)?.id && <Check size={18}/>}
        </button>)}
        {!options.length && <p>No matching stops in Pune.</p>}
      </div>
    </dialog>
  </main>
}

type ChooseProps=Pair&{act:Act;busy:boolean;state:State}
export function ChooseRide({from,to,act,busy,state}:ChooseProps){
  const [other,setOther]=useState(false)
  const [kind,setKind]=useState<Kind>('shared')
  const [seats,setSeats]=useState(1)
  const listings=state.departures
    .filter(d=>d.from.id===from.id&&d.to.id===to.id&&d.capacity>d.filled)
    .toSorted((a,b)=>a.leavesAt-b.leavesAt)
  useEffect(()=>{localStorage.setItem(userKey('pickup'),from.id)},[from])
  if(!other&&listings.length)return <Autos {...{from,to,act,busy,seats,setSeats,listings}} offset={state.offset} other={()=>setOther(true)}/>
  const estimate=quote(from,to,kind,seats)
  const request=async()=>{ if(await act('request',{from,to,kind,seats}))go('ride') }
  return <main className="split choose">
    <section className="stage-map"><RouteMap from={from} to={to} expand/></section>
    <section className="sheet">
      <div className="section-heading"><Back onClick={()=>listings.length?setOther(false):go('route')}/><h1 className="display">Choose<br/>your auto</h1></div>
      <button className="route-info route-change" onClick={()=>go('route')} title="Change route" aria-label={`Change route, currently ${from.name} to ${to.name}`}>
        {from.name} → {to.name} · {estimate.km} km
      </button>
      {listings.length
        ? <button className="route-info scheduled-link" onClick={()=>setOther(false)}>View {listings.length} scheduled auto{listings.length===1?'':'s'} →</button>
        : <small className="cash">No scheduled autos posted on this route yet · request an on-demand auto</small>}
      <div className="seat-row"><div><b>Passengers</b><small>~{estimate.km} km · {estimate.minutes} min</small></div>
        <div className="stepper">
          <button aria-label="Fewer passengers" disabled={seats===1} onClick={()=>setSeats(s=>s-1)}><Minus size={17}/></button>
          {seats}
          <button aria-label="More passengers" disabled={seats===3} onClick={()=>setSeats(s=>s+1)}><Plus size={17}/></button>
        </div>
      </div>
      {(['shared','private'] as Kind[]).map(type=><button className={'vehicle '+type} key={type} aria-pressed={type===kind} onClick={()=>setKind(type)}>
        <span>{type==='shared'?'Shared auto':'Private auto'}</span>
        <small>{type==='shared'?seats+' seat'+(seats===1?'':'s')+' · On-demand':'Entire auto · Up to 3'}</small>
        <strong>₹{quote(from,to,type,seats).fare}</strong>
        <img src="/auto.svg" alt=""/>
      </button>)}
      <div className="pay-bar"><small className="cash">{kind==='shared'?'On-demand shared uses the base fare (3 vacant seats)':'Flat fare for the whole auto'} · pay the driver in cash</small>
      <button className="primary" onClick={request} disabled={busy}>{busy?'Requesting…':(kind==='shared'?'Book shared':'Book private')+' — ₹'+estimate.fare}</button></div>
    </section>
  </main>
}
