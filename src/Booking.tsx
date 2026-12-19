import {useState, useRef, useEffect} from 'react'
import {ArrowDownUp, ArrowRight, Check, LocateFixed, MapPin, Minus, Plus, Search, X} from 'lucide-react'
import {places} from '../shared/places.js'
import {quote} from '../shared/fares.js'
import {Autos} from './Live'
import type {Act,Kind,Place,Ride,State} from './types'
import {go, Back} from './ui'
import type {Pair} from './ui'
import RouteMap from './RouteMap'

type PickerProps = {
  from:Place; to?:Place; setFrom:(value:Place)=>void; setTo:(value?:Place)=>void
  history:Ride[]; notify:(message:string)=>void
}
export function PickRoute({from,to,setFrom,setTo,history,notify}:PickerProps) {
  const [picking,setPicking]=useState<'from'|'to'>('to')
  const [search,setSearch]=useState('')
  const [locating,setLocating]=useState(false)
  const [reason,setReason]=useState('')
  const dialog=useRef<HTMLDialogElement>(null)
  const input=useRef<HTMLInputElement>(null)
  const recent=Array.from(new Set(history.map(r=>r.to.id))).filter(id=>id!==from.id)
  const quick=Array.from(new Set([...recent,...['station','airport','swargate','deccan']])).filter(id=>id!==from.id).slice(0,3)
  const options=places.filter(p=>p.id!==(picking==='from'?to:from)?.id&&p.name.toLowerCase().includes(search.trim().toLowerCase()))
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
      <h3>{recent.length>=3?'Recent places':'Suggested places'}</h3>
      <div className="quick">{quick.map(id=>{
        const place=places.find(p=>p.id===id)!
        return <button key={id} aria-pressed={id===to?.id} onClick={()=>setTo(place)}>{place.name}</button>
      })}</div>
      <div className="continue">
        <button className="primary" onClick={()=>to?go('choose'):pick('to')}>Continue</button>
        <button aria-label="Find nearest pickup" onClick={()=>{pick('from');nearest()}}><LocateFixed/></button>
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
  const listings=state.departures.filter(d=>d.from.id===from.id&&d.to.id===to.id)
  const [kind,setKind]=useState<Kind>('shared')
  const [seats,setSeats]=useState(1)
  const estimate=quote(from,to,kind,seats)
  useEffect(()=>{localStorage.setItem('pickup',from.id)},[from])
  const request=async()=>{
    if(await act('request',{from,to,kind,seats}))go('ride')
  }
  if(!other && listings.length)return <Autos {...{from,to,act,busy,seats,setSeats,listings}} offset={state.offset} other={()=>setOther(true)}/>
  return <main className="split choose">
    <section className="stage-map"><RouteMap from={from} to={to} expand/></section>
    <section className="sheet">
      <div className="section-heading"><Back onClick={()=>go('route')}/><h1 className="display">Choose<br/>your ride</h1></div>
      <button className="route-info" onClick={()=>go('route')}>{from.name}<ArrowRight size={15}/>{to.name}</button>
      {listings.length>0?<button className="route-info" onClick={()=>setOther(false)}>View scheduled autos →</button>:<small className="cash">No scheduled autos on this route. Request a pickup below.</small>}
      <div className="seat-row"><div><b>Passengers</b><small>~{estimate.km} km · {estimate.minutes} min</small></div>
        <div className="stepper">
          <button aria-label="Fewer passengers" disabled={seats===1} onClick={()=>setSeats(s=>s-1)}><Minus size={17}/></button>
          {seats}
          <button aria-label="More passengers" disabled={seats===3} onClick={()=>setSeats(s=>s+1)}><Plus size={17}/></button>
        </div>
      </div>
      {(['shared','private'] as Kind[]).map(type=><button className={'vehicle '+type} key={type} aria-pressed={type===kind} onClick={()=>{setOther(true);setKind(type)}}>
        <span>{type==='shared'?'Shared auto':'Private auto'}</span>
        <small>{type==='shared'?seats+' seat'+(seats===1?'':'s')+' · Same route':'Entire auto · Up to 3'}</small>
        <strong>₹{quote(from,to,type,seats).fare}</strong>
        <img src="/auto.svg" alt=""/>
      </button>)}
      <small className="cash">Pay the driver in cash after your ride</small>
      <button className="primary" onClick={request} disabled={busy}>{busy?'Requesting…':(kind==='shared'?'Book shared':'Book private')+' — ₹'+estimate.fare}</button>
    </section>
  </main>
}
