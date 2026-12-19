import {places} from '../shared/places.js'
import {auth,logout} from './Auth'
import {useState} from 'react'
import {ArrowRight,Clock3,Gift,Star} from 'lucide-react'
import type {Act,Ride,State} from './types'
import {Back,Navigation,go} from './ui'
import type {Pair} from './ui'

type Props={state:State;page:string;act:Act;busy:boolean;notify:(message:string)=>void;select:(ride:Ride)=>void;choose:(pair:Pair|null)=>void}
const cash=(n:number)=>'₹'+n.toLocaleString('en-IN')
export default function Account({state,page,act,busy,notify,select,choose}:Props){
 const [name,setName]=useState(state.name)
 const title=page==='history'?'Your rides':page==='rewards'?'Your rewards':'Your profile'
 const history=state.history
 const [home,setHome]=useState(state.home)
 const [office,setOffice]=useState(state.office)
 const changed=name.trim()!==state.name || home!==state.home || office!==state.office
 const save=async()=>{
   if(await act('profile',{name:name.trim(),home,office})){go('home')}
 }
 return <main className="account-page">
  <div className="account-top"><Back onClick={()=>go('home')}/><div><h1 className="display">{title}</h1><small>Pune, Maharashtra</small></div></div>
  {page==='history'?<>
   <section className="account-stats">
    <div><b>{state.completedCount}</b><small>Rides taken</small></div>
    <div><b>{state.points}</b><small>Points earned</small></div>
   </section>
   {history.length?<div className="history-list">
    {history.map(ride=><button className="history-card" key={ride.id} onClick={()=>select(ride)}>
      <span className="history-icon">{ride.status==='completed'?<CheckIcon/>:<Clock3 size={19}/>}</span>
      <span className="history-copy"><strong>{ride.to.name}</strong><small>{ride.from.name} · {new Date(ride.createdAt).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</small></span>
      <span className="history-total"><strong>{ride.status==='completed'?cash(ride.fare+ride.tip):'Cancelled'}</strong><small>{ride.status==='completed'?'Completed':'Ride'}</small></span>
    </button>)}
   </div>:<section className="empty-history"><Clock3 size={26}/><strong>No rides yet</strong><small>Your completed trips will show up here.</small><button className="primary" onClick={()=>choose(null)}>Book a ride</button></section>}
  </>:page==='rewards'?<>
    <section className="points-card"><Star fill="currentColor" size={23}/><span><b>{state.points}</b><small>ride points</small></span><small>Earn 20 points every time you complete a ride.</small></section>
    <div className="reward-progress"><div><strong>Ride milestone</strong><small>{Math.max(0,180-(state.points%180))} points to the next milestone</small></div><b>{state.points%180}/180</b></div>
    <div className="progress-bar"><i style={{width:(state.points%180/180*100)+'%'}}/></div>
    <section className="rewards-note"><Gift size={23}/><span><strong>Ride points</strong><small>Points track completed rides and have no cash value.</small></span></section>
    <button className="primary" onClick={()=>choose(null)}>Book a ride <ArrowRight size={19}/></button>
  </>:<>
    <label className="name-field">Your name
      <input maxLength={45} autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/>
    </label>
    <div className="saved-stops">
      <h2>Daily route</h2>
      <small>Choose your usual stops. Your rides help us suggest the right direction.</small>
      {(['Home','Office'] as const).map(label=><label key={label}>{label}
        <select aria-label={label} value={label==='Home'?home:office} onChange={e=>(label==='Home'?setHome:setOffice)(e.target.value)}>
          <option value="">Choose a stop</option>
          {places.map(p=><option key={p.id} value={p.id} disabled={p.id===(label==='Home'?office:home)}>{p.name}</option>)}
        </select>
      </label>)}
    </div>
    {!changed&&<button className="account-link" onClick={logout}>{auth?'Sign out':'Exit preview'} {auth?.currentUser?.email}</button>}
    {changed&&<button className="primary" disabled={busy||!name.trim()} onClick={save}>Save changes</button>}
  </>}
  {!(page==='settings'&&changed)&&<Navigation current={page} active={!!state.ride}/>}
 </main>
}
function CheckIcon(){return <span className="check-icon">✓</span>}
