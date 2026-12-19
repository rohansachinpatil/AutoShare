import {useState,useEffect,type CSSProperties} from 'react'
import {ArrowRight,Check} from 'lucide-react'
import {places} from '../shared/places.js'
import {quote} from '../shared/fares.js'
import {waitingSeconds,clockTime} from '../shared/waiting.js'
import type {Act,Departure,Ride} from './types'
import {Back,go,type Pair} from './ui'
import RouteMap from './RouteMap'

type Actions={act:Act;busy:boolean;offset:number}
function useClock(offset:number){
  const [time,setTime]=useState(Date.now)
  useEffect(()=>{
    const timer=setInterval(()=>setTime(Date.now()),1000)
    return ()=>clearInterval(timer)
  },[])
  return time-offset
}
function remaining(d:Departure,now:number){
  const s=Math.max(0,Math.ceil((d.leavesAt-now)/1000))
  return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
}
function Dots({d}:{d:Departure}){
  return <span className="dots" aria-hidden="true">{Array.from({length:d.capacity},(_,i)=><i key={i} className={i<d.filled?'taken':''}/>)}</span>
}
export function Autos({from,to,listings,seats,setSeats,act,busy,offset,other}:Actions&Pair&{
  listings:Departure[];seats:number;setSeats:(n:number)=>void;other:()=>void
}){
  const [id,select]=useState(listings[0]?.id)
  const now=useClock(offset)
  const vacantOf=(d:Departure)=>Math.max(0,d.capacity-d.filled)
  const available=listings
    .filter(d=>d.leavesAt>now&&vacantOf(d)>0)
    .toSorted((a,b)=>a.leavesAt-b.leavesAt)
  const eligible=(d:Departure)=>d.leavesAt>now&&vacantOf(d)>=seats
  const selected=available.find(d=>d.id===id&&eligible(d))??available.find(eligible)
  const {km}=quote(from,to,'shared',seats)
  const perSeat=(d:Departure)=>quote(from,to,'shared',1,d.filled).fare
  const total=(d:Departure)=>quote(from,to,'shared',seats,d.filled).fare
  const vacantSeats=available.reduce((sum,d)=>sum+vacantOf(d),0)
  const book=async()=>{
    if(selected&&await act('request',{from,to,kind:'shared',seats,departureId:selected.id,expectedFare:total(selected)}))go('ride')
  }
  return <main className="split timetable choose-auto">
    <section className="stage-map"><RouteMap from={from} to={to} expand/></section>
    <section className="sheet">
      <div className="section-heading"><Back onClick={()=>go('route')}/><h1 className="display">Choose<br/>your auto</h1>
        <select aria-label="Seats" value={seats} onChange={e=>setSeats(Number(e.target.value))}>{[1,2,3].map(n=><option key={n} value={n}>{n} seat{n>1?'s':''}</option>)}</select>
      </div>
      <button className="route-info route-change" onClick={()=>go('route')} title="Change route" aria-label={`Change route, currently ${from.name} to ${to.name}`}>
        {from.name} → {to.name} · {km} km · Live fare
      </button>
      <div className="auto-summary" role="status">
        <span><b>{available.length}</b> auto{available.length===1?'':'s'} available</span>
        <span><b>{vacantSeats}</b> vacant seat{vacantSeats===1?'':'s'}</span>
      </div>
      <div className="auto-list">
        {available.map((d,i)=>{
          const vacant=vacantOf(d)
          const fits=eligible(d)
          const eta=Math.max(1,Math.ceil((d.leavesAt-now)/60000))
          const reason=!fits?`Only ${vacant} vacant`:`${eta} min`
          return <button className="auto-card" key={d.id} style={{'--i':i} as CSSProperties}
            disabled={!fits} aria-pressed={selected?.id===d.id} onClick={()=>select(d.id)}>
            <span className="auto-copy">
              <b>{i===0?'Soonest':i===1?'Next':'Express'}</b>
              <small>{d.plate} · {d.filled} of {d.capacity} filled · {reason}</small>
              <Dots d={d}/>
              <strong className="auto-price" key={total(d)}>₹{total(d)}</strong>
              {seats>1&&<small className="auto-unit">₹{perSeat(d)} per seat × {seats}</small>}
            </span>
            <img src="/auto.svg" alt=""/>
          </button>
        })}
      </div>
      {!available.length&&<div className="auto-empty" role="status"><strong>No autos available right now</strong><small>All posted autos have left or filled up. Request an on-demand auto instead.</small></div>}
      <small className="cash">More vacant seats, lower fare · fare locks at booking · pay in cash</small>
      <button className="ride-again" onClick={other}>On-demand or private auto <ArrowRight size={17}/></button>
      <div className="reserve"><small>{selected?`${selected.stand} · ${vacantOf(selected)} vacant · pay in cash`:available.length?`No auto has ${seats} vacant seat${seats===1?'':'s'} right now`:'Request an on-demand auto'}</small>
        {selected?<button className="primary" disabled={busy} onClick={book}>{busy?'Booking…':`Book ${seats===1?'seat':seats+' seats'} — ₹${total(selected)}`}</button>
          :<button className="primary" disabled={busy} onClick={other}>See on-demand options</button>}</div>
    </section>
  </main>
}

export function Publish({act,busy,offset,departure:d}:{departure:Departure|null}&Actions){
  const [visible,show]=useState(false)
  const [from,start]=useState(places[0])
  const [to,end]=useState(places[1])
  const [stand,setStand]=useState('')
  const [wait,setWait]=useState(5)
  const now=useClock(offset)
  if(d){
    const vacant=Math.max(0,d.capacity-d.filled)
    const unit=quote(d.from,d.to,'shared',1,d.filled).fare
    return <article className="drv-request drv-departure">
      <div className="drv-row">
        <div><strong>{d.from.name} → {d.to.name}</strong><small>{d.stand} · {d.leavesAt>now?'Leaves in '+remaining(d,now):'Boarding closed'}</small></div>
        <div className="drv-amount"><b>₹{unit}</b><small>per seat now</small></div>
      </div>
      <div className="drv-seat-line"><Dots d={d}/><small>{d.filled} of {d.capacity} filled · {vacant} vacant</small></div>
      {!d.filled?<>
        <small>Riders can book your {vacant} vacant seats. Close it to see on-demand requests.</small>
        <button className="drv-action" disabled={busy} onClick={()=>act('withdraw',{id:d.id})}>Close departure <span><ArrowRight/></span></button>
      </>:<small>Riders are boarding. Start the ride below when ready.</small>}
    </article>
  }
  if(!visible)return <button className="drv-action" onClick={()=>show(true)}>Post a departure <span><ArrowRight/></span></button>
  const options=places.map(p=><option value={p.id} key={p.id}>{p.name}</option>)
  return <form className="drv-form posting" onSubmit={async e=>{
    e.preventDefault()
    if(await act('publish',{from,to,stand,wait}))show(false)
  }}>
    <p>Riders going your way will see your auto and can book seats.</p>
    <label>From<select value={from.id} onChange={e=>start(places.find(p=>p.id===e.target.value)!)}>{options}</select></label>
    <label>To<select value={to.id} onChange={e=>end(places.find(p=>p.id===e.target.value)!)}>{options}</select></label>
    <label>Meeting point<input required maxLength={45} placeholder="Stand 2, main gate" value={stand} onChange={e=>setStand(e.target.value)}/></label>
    <label>Leaves in<select value={wait} onChange={e=>setWait(Number(e.target.value))}>{[5,10,15,20].map(n=><option key={n} value={n}>{n} minutes</option>)}</select></label>
    <button className="drv-action" disabled={busy||from===to||!stand.trim()}>Post 3 seats · from ₹{quote(from,to,'shared',1).fare} <span><ArrowRight/></span></button>
    <button type="button" className="drv-text" onClick={()=>show(false)}>Cancel</button>
  </form>
}

export function Boarding({departure:d,ride,act,busy,offset}:Actions&{departure:Departure;ride:Ride}){
  const now=useClock(offset)
  const [map,show]=useState(false)
  const [cancel,setCancel]=useState(false)
  const [feedback,setFeedback]=useState('')
  const [toast,setToast]=useState(()=>{
    const key='autoshare:booked:'+ride.id
    if(sessionStorage.getItem(key))return false
    sessionStorage.setItem(key,'1')
    return true
  })
  useEffect(()=>{
    if(!toast)return
    const timer=window.setTimeout(()=>setToast(false),3400)
    return ()=>window.clearTimeout(timer)
  },[toast])
  const full=d.filled>=d.capacity
  const seconds=waitingSeconds(ride.acceptedAt,d.leavesAt,now)
  const clock=clockTime(seconds)
  const due=seconds<=0
  const leaving=full||due
  const seatLabel='seat'+(ride.seats>1?'s':'')
  const gps=ride.driver?.location
  const plate=ride.driver?.plate||d.plate
  const driverName=ride.driver?.name||'Driver'
  const share=async()=>{
    const arrival=new Date(now+ride.minutes*60000).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'numeric',minute:'2-digit'})
    const text='My AutoShare ride from '+d.from.name+' to '+d.to.name+' is '+(leaving?'leaving':'filling up')+' at '+d.stand+'. Auto '+plate+'. '+(leaving?'Leaves now.':'Leaves in '+clock+'.')+' Estimated arrival '+arrival+' IST.'
    try{
      if(navigator.share)await navigator.share({text})
      else{await navigator.clipboard.writeText(text);setFeedback('Trip details copied')}
    }catch(e){if((e as Error).name!=='AbortError')setFeedback(text)}
  }
  return <main className={'boarding waiting'+(leaving?' leaving':'')}>
    <section className="lime-panel">
      {toast&&<div className="wait-toast" role="status"><span>Seat booked · ₹{ride.fare}</span><i aria-hidden="true"><Check size={17} strokeWidth={3.2}/></i></div>}
      <Back onClick={()=>go('home')}/>
      <aside className="wait-timer" role="timer" aria-live="off" aria-label={leaving?`Auto leaving now. ${clock} remaining.`:`Leaves in ${clock}. Seats filling.`}>
        <small aria-hidden="true">{due?'Due':'Leaves in'}</small>
        <b key={clock} aria-hidden="true">{clock}</b>
        <small aria-hidden="true">{leaving?'Driver notified':'Seats filling'}</small>
      </aside>
      <h1 className="display" key={leaving?'leaving':'filling'}>{leaving?'Auto leaving now.':'Your auto is filling up.'}</h1>
      <div className="wait-chip" key={`${leaving}-${d.filled}`}>{d.filled} of {d.capacity} seats filled</div>
      <div className="wait-hero"><img src="/auto.svg" alt="Auto rickshaw"/></div>
    </section>
    <section className="boarding-details wait-sheet">
      <small className="wait-kicker">Walk to the stand</small>
      <a className="wait-stand" href={'https://www.google.com/maps/dir/?api=1&travelmode=walking&destination='+d.from.lat+','+d.from.lng} target="_blank" rel="noreferrer" title="Open walking directions">{d.stand} <span aria-hidden="true">↗</span></a>
      <small className="wait-trip">{ride.seats} {seatLabel} to {d.to.name} · ₹{ride.fare} cash</small>
      <small className="wait-rule">{full?'All seats are booked. The auto is leaving now.':due?'The waiting timer ended. The driver has been notified.':'Auto leaves when full or the 2-min timer ends'}</small>
      <div className="plate wait-car">
        <div><small>{plate}</small><strong>{driverName} · Auto</strong></div>
        <button onClick={()=>show(!map)} aria-expanded={map}>{map?'Hide map':'Live Track'}</button>
      </div>
      {map&&<div className="wait-map"><div className="stage-map"><RouteMap expand from={d.from} to={d.to} location={gps}/></div><small>{gps?'Driver location shared':'Waiting for the driver to share location.'}</small></div>}
      {feedback&&<small className="wait-feedback" role="status">{feedback}</small>}
      {cancel?<div className="cancel-confirm"><p>Release your {seatLabel}?</p>
        <button onClick={()=>setCancel(false)}>Keep {seatLabel}</button>
        <button disabled={busy} onClick={async()=>{if(await act('cancel',{id:ride.id}))go('home')}}>Yes, cancel</button>
      </div>:
      <div className="boarding-actions"><button onClick={()=>setCancel(true)}>Cancel {seatLabel}</button><button onClick={share}>Share arrival →</button></div>}
    </section>
  </main>
}
