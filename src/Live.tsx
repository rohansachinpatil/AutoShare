import {useState,useEffect} from 'react'
import {ArrowRight} from 'lucide-react'
import {places} from '../shared/places.js'
import {quote} from '../shared/fares.js'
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
  const [id,select]=useState(listings[0].id)
  const now=useClock(offset)
  const eligible=(d:Departure)=>d.leavesAt>now && d.capacity-d.filled>=seats
  const selected=listings.find(d=>d.id===id && eligible(d))
  const {km}=quote(from,to,'shared',seats)
  const total=(d:Departure)=>quote(from,to,'shared',seats,d.filled).fare
  const book=async()=>{
    if(selected&&await act('request',{from,to,kind:'shared',seats,departureId:selected.id,expectedFare:total(selected)}))go('ride')
  }
  return <main className="split timetable">
    <section className="stage-map"><RouteMap from={from} to={to} expand/></section>
    <section className="sheet">
      <div className="section-heading"><Back onClick={()=>go('route')}/><h1 className="display">Choose<br/>your auto</h1>
        <select aria-label="Seats" value={seats} onChange={e=>setSeats(Number(e.target.value))}>{[1,2,3].map(n=><option key={n} value={n}>{n} seat{n>1?'s':''}</option>)}</select>
      </div>
      <button className="route-info" onClick={()=>go('route')}>{from.name} → {to.name} · {km} km</button>
      {listings.map((d,i)=><button className="auto-card" key={d.id} disabled={!eligible(d)} aria-pressed={selected===d} onClick={()=>select(d.id)}>
        <b>{i===0?'Soonest':i===1?'Next':d.stand}</b>
        <small>{d.plate} · {d.filled} of {d.capacity} filled · {Math.max(0,Math.ceil((d.leavesAt-now)/60000))} min</small>
        <Dots d={d}/><strong>₹{total(d)}</strong><img src="/auto.svg" alt=""/>
      </button>)}
      <small className="cash">Each filled seat adds ₹1 per person. Your fare locks at booking.</small>
      <button className="ride-again" onClick={other}>Other pickup options <ArrowRight size={17}/></button>
      <div className="reserve"><small>{selected?selected.stand+' · Pay in cash':'Choose an auto with enough seats'}</small>
      <button className="primary" disabled={!selected||busy} onClick={book}>{selected?'Book '+(seats===1?'seat':seats+' seats')+' — ₹'+total(selected):'Choose an auto'}</button></div>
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
  if(d)return <article className="drv-request">
    <strong>{d.from.name} → {d.to.name}</strong>
    <small>{d.stand} · {d.filled}/{d.capacity} seats · {d.leavesAt>now?'Leaves in '+remaining(d,now):'Boarding closed'}</small>
    <Dots d={d}/>
    {!d.filled&&<button className="drv-action" disabled={busy} onClick={()=>act('withdraw',{id:d.id})}>Close departure</button>}
  </article>
  if(!visible)return <button className="drv-action" onClick={()=>show(true)}>Post a departure <span><ArrowRight/></span></button>
  const options=places.map(p=><option value={p.id} key={p.id}>{p.name}</option>)
  return <form className="drv-form posting" onSubmit={async e=>{
    e.preventDefault()
    if(await act('publish',{from,to,stand,wait}))show(false)
  }}>
    <label>From<select value={from.id} onChange={e=>start(places.find(p=>p.id===e.target.value)!)}>{options}</select></label>
    <label>To<select value={to.id} onChange={e=>end(places.find(p=>p.id===e.target.value)!)}>{options}</select></label>
    <label>Meeting point<input required maxLength={45} placeholder="Stand 2, main gate" value={stand} onChange={e=>setStand(e.target.value)}/></label>
    <label>Leaves in<select value={wait} onChange={e=>setWait(Number(e.target.value))}>{[5,10,15,20].map(n=><option key={n} value={n}>{n} minutes</option>)}</select></label>
    <button className="drv-action" disabled={busy||from===to||!stand.trim()}>Post 3 seats · from ₹{quote(from,to,'shared',1).fare}</button>
    <button type="button" className="drv-text" onClick={()=>show(false)}>Cancel</button>
  </form>
}

export function Boarding({departure:d,ride,act,busy,offset}:Actions&{departure:Departure;ride:Ride}){
  const now=useClock(offset)
  const [map,show]=useState(false)
  const [cancel,setCancel]=useState(false)
  const [feedback,setFeedback]=useState('')
  const full=d.filled===d.capacity
  const due=d.leavesAt<=now
  const gps=ride.driver?.location
  const share=async()=>{
    const arrival=new Date(d.leavesAt+ride.minutes*60000).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'numeric',minute:'2-digit'})
    const text='My AutoShare ride from '+d.from.name+' to '+d.to.name+' is waiting at '+d.stand+'. Auto '+d.plate+'. '+(due?'Waiting for departure.':'Estimated arrival '+arrival+' IST.')
    try{
      if(navigator.share)await navigator.share({text})
      else{await navigator.clipboard.writeText(text);setFeedback('Trip details copied')}
    }catch(e){if((e as Error).name!=='AbortError')setFeedback(text)}
  }
  return <main className="boarding">
    <section className="lime-panel">
      <Back onClick={()=>go('home')}/>
      <aside><small>{due?'Scheduled':'Leaves in'}</small><b>{due?'Due':remaining(d,now)}</b><small>{full?'Auto full':due?'Seats closed':'Seats filling'}</small></aside>
      <h1 className="display">{due?'Waiting for departure.':full?'Your auto is full.':'Your auto is filling up.'}</h1>
      <span>{d.filled} of {d.capacity} seats filled</span>
      <img src="/auto.svg" alt="Auto rickshaw"/>
    </section>
    <section className="boarding-details">
      <small>Meet at {d.from.name}</small>
      <a href={'https://www.google.com/maps/dir/?api=1&travelmode=walking&destination='+d.from.lat+','+d.from.lng} target="_blank" rel="noreferrer">{d.stand} ↗</a>
      <small>{ride.seats} seat{ride.seats>1?'s':''} to {d.to.name} · ₹{ride.fare} cash</small>
      <div className="plate"><div><small>{d.plate}</small>{ride.driver?.name} · Auto</div><button onClick={()=>show(!map)}>{map?'Hide map':gps?'Live track':'View route'}</button></div>
      {map&&<><div className="stage-map"><RouteMap expand from={d.from} to={d.to} location={gps}/></div><small>{gps?'Driver location shared':'Waiting for the driver to share location.'}</small></>}
      {cancel?<div className="cancel-confirm"><p>Release your seats?</p><button onClick={()=>setCancel(false)}>Keep ride</button><button disabled={busy} onClick={async()=>{if(await act('cancel',{id:ride.id}))go('home')}}>Yes, cancel</button></div>:
      <div className="boarding-actions"><button onClick={()=>setCancel(true)}>Cancel seat{ride.seats>1?'s':''}</button><button onClick={share}>Share arrival →</button></div>}
      {feedback&&<small role="status">{feedback}</small>}
    </section>
  </main>
}
