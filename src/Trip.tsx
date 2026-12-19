import {useEffect,useState} from 'react'
import {ArrowRight,Check,Clock3,MapPin,Navigation,Star,UserRound} from 'lucide-react'
import {Back,Navigation as BottomNav,go} from './ui'
import type {Act,Ride} from './types'
import {Boarding} from './Live'
import RouteMap from './RouteMap'

const cash=(n:number)=>'₹'+n.toLocaleString('en-IN')
type Props={ride:Ride;act:Act;busy:boolean}
function Route({ride}:{ride:Ride}) {
 return <div className="trip-route">
   <div><i/><span><small>Pickup</small>{ride.from.name}</span></div>
   <div><i/><span><small>Drop-off</small>{ride.to.name}</span></div>
 </div>
}
export function Trip({ride,act,busy,offset}:Props&{offset:number}){
 const [cancel,setCancel]=useState(false)
 const [expanded,setExpanded]=useState(false)
 const started=ride.status==='started'
 const accepted=ride.status==='accepted'
 useEffect(()=>{window.scrollTo(0,0)},[ride.status])
 if(ride.departure && accepted)return <Boarding {...{ride,act,busy,offset}} departure={ride.departure}/>
 return <main className="split trip">
   <section className="stage-map">
     <RouteMap from={ride.from} to={ride.to} location={ride.driver?.location} expand/>
     <Back onClick={()=>go('home')}/>
   </section>
   <section className="sheet">
     <div className="section-heading">
       <span className="trip-state"><i className={started?'moving':''}/>{started?'On the way':accepted?'Your auto is coming':'Finding your auto'}</span>
       <button className="map-expand" onClick={()=>setExpanded(!expanded)}>{expanded?'Hide map':'View route'}</button>
     </div>
     <h1 className="display trip-title">{started?'You’re on your way.':accepted?'Your auto is on its way.':'Finding an auto.'}</h1>
     <div className="driver-info">
       <img src="/auto.svg" alt="" />
       <div>{ride.driver?<><strong>{ride.driver.name}</strong><small>{ride.driver.plate} · Auto rickshaw</small></>:<><strong>Looking for a driver</strong><small>This usually takes a moment</small></>}</div>
       {ride.driver&&<span className="driver-badge"><Check size={18}/></span>}
     </div>
     {ride.driver&&<div className="pickup-note">
       <Clock3 size={18}/><span>{started?'On your way to':accepted?'Meet your auto at':'Pickup at'} <b>{started?ride.to.name:ride.from.name}</b>
       {ride.driver.location&&<small><span className="live-dot"/> Live location sharing</small>}</span>
     </div>}
     <Route ride={ride}/>
     <button className="fare-summary" onClick={()=>setExpanded(!expanded)}>
       <span><strong>{ride.km} km</strong><small>Distance</small></span>
       <span><strong>{cash(ride.fare)}</strong><small>Cash fare</small></span>
       <ArrowRight/>
     </button>
     {expanded&&<div className="stage-map"><RouteMap expand from={ride.from} to={ride.to} location={ride.driver?.location}/></div>}
     {cancel?<div className="cancel-confirm"><p>Cancel this ride request?</p>
       <button onClick={()=>setCancel(false)}>Keep ride</button>
       <button disabled={busy} onClick={async()=>{if(await act('cancel',{id:ride.id}))go('home')}}>Yes, cancel</button>
     </div>:<>
       {ride.status!=='started'&&<button className="primary" disabled={busy} onClick={()=>setCancel(true)}>Cancel ride</button>}
       {started&&<a className="directions-link" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${ride.to.lat},${ride.to.lng}&travelmode=driving`}>
         <Navigation size={18} fill="currentColor"/> Open directions
       </a>}
     </>}
     <BottomNav current="ride" active/>
   </section>
 </main>
}

export function Receipt({ride,act,busy,close,choose,historic}:Props&{close:()=>void;choose?:(pair:null)=>void;historic?:boolean}){
 const done=ride.status==='completed'
 const [tip,setTip]=useState(ride.tip)
 useEffect(()=>{setTip(ride.tip)},[ride.tip,ride.id])
 const addTip=async(amount:number)=>{if(await act('tip',{id:ride.id,tip:amount}))setTip(amount)}
 return <main className="split receipt">
   <section className="stage-map"><RouteMap from={ride.from} to={ride.to}/><Back onClick={close}/></section>
   <section className="sheet">
     {!historic&&<div className="arrived"><Check size={20}/> {done?'You arrived':'Ride cancelled'}</div>}
     <h1 className="display trip-title">{done?'All done.':ride.status==='cancelled'?'No worries.':'Your ride summary.'}</h1>
     <p className="ride-caption">{done?'Hope you had a smooth ride.':ride.status==='cancelled'?'Your ride has been cancelled.':'Trip details'}</p>
     <div className="fare-summary receipt-fares">
       <span><strong>{ride.km} km</strong><small>Distance</small></span>
       <span><strong>{cash(done?ride.fare+tip:0)}</strong><small>{!done?'No charge':tip?'Total with tip':ride.kind==='shared'?'Your fare':'Cash fare'}</small></span>
     </div>
     <Route ride={ride}/>
     {ride.driver&&<div className="driver-info compact"><div className="driver-badge"><UserRound size={19}/></div>
       <div><strong>{ride.driver.name}</strong><small>{ride.driver.plate} · Auto rickshaw</small></div></div>}
     {done&&!historic&&<div className="tip-box">
       <span><strong>Tip your driver</strong><small>Optional · Cash only</small></span>
       <div className="tip-choices">{[0,10,20,50].map(amount=><button key={amount} aria-pressed={tip===amount} disabled={busy}
         onClick={()=>void addTip(amount)}>{amount===0?'No tip':'₹'+amount}</button>)}</div>
     </div>}
     {done&&<div className="reward-note"><Star size={19} fill="currentColor"/><span>+20 ride points</span><small>Added to your rewards</small></div>}
     <button className="primary" onClick={close}>Done</button>
     {!historic&&<button className="ride-again" onClick={()=>{close();choose?.(null)}}>Book another ride <ArrowRight size={18}/></button>}
     <BottomNav current="history" active={false}/>
   </section>
 </main>
}
