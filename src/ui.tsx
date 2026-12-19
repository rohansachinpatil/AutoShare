import {ArrowLeft, ArrowRight, House, Clock3, Settings, Star} from 'lucide-react'
import {auth} from './Auth'
import {AutoIcon} from './Icons'
import type {Place,State} from './types'
import RouteMap from './RouteMap'

export const go=(page:string)=>{window.location.hash=page}
export type Pair={from:Place;to:Place}

export function Header({driver,name}:{driver:boolean;name:string}){
  return <header className={'masthead'+(driver?' driving':'')}>
    <button className="brand" onClick={()=>go('home')} aria-label="AutoShare home"><img src="/icon.svg" alt=""/>AutoShare</button>
    <div className="modes">
      <button aria-pressed={!driver} onClick={()=>go('home')}>Rider</button>
      <button aria-pressed={driver} onClick={()=>go('driver')}>Driver</button>
    </div>
    {!driver && <Avatar name={name}/>}
  </header>
}
export function Avatar({name}:{name:string}){
  return <button className="avatar" onClick={()=>go('settings')} aria-label="Rider profile">
    {!auth&&name==='Alex'?<img src="/alex.webp" alt=""/>:name.split(' ').slice(0,2).map(s=>Array.from(s)[0]).join('').toUpperCase()}
  </button>
}
export function Back({onClick}:{onClick:()=>void}){
  return <button aria-label="Back" type="button" className="back" onClick={onClick}><ArrowLeft size={24}/></button>
}
export function Navigation({current,active}:{current:string;active:boolean}){
  const sections=[
    ['home','Home',<House fill="currentColor"/>],
    [active?'ride':'route',active?'Current ride':'Book an auto',<AutoIcon size={29}/>],
    ['history','Ride history',<Clock3 fill="currentColor" className="clock"/>],
    ['settings','Settings',<Settings fill="currentColor" className="gear"/>]
  ] as const
  return <nav className="bottom-nav" aria-label="Rider">
    {sections.map(([id,label,icon])=><button key={id} title={label} aria-label={label} aria-current={id===current?'page':undefined} onClick={()=>go(id)}>{icon}</button>)}
  </nav>
}
export function Summary({state}:{state:State}){
  return <div className="stats">
    <button onClick={()=>go('history')}><strong>{state.completedCount}</strong><small>Rides taken</small></button>
    <button onClick={()=>go('rewards')}><strong><Star fill="currentColor"/>{state.points} pts</strong><small>Rewards</small></button>
  </div>
}
export function Home({state,suggestion,choose}:{state:State;suggestion:Pair;choose:(pair:Pair|null)=>void}){
  const hour=new Date().getHours()
  const greeting=hour<12?'morning':hour<17?'afternoon':'evening'
  const first=state.name.split(' ')[0]
  const active=state.ride
  const {from,to}=active||suggestion
  const book=()=>active?go('ride'):choose(null)
  const label=active?'Your current ride':"Today’s Pune suggestion"
  return <main className="home">
    <section className="hello">
      <h1 className={'display '+greeting}>Good<br/>{greeting},<br/><span style={first.length>7?{fontSize:Math.max(.51,7/first.length)+'em'}:undefined}>{first}</span></h1>
      <Avatar name={state.name}/>
    </section>
    <div className="home-label">{label}</div>
    <section className="hero-map" aria-label={label}>
      <RouteMap expand from={from} to={to} location={active?.driver?.location}/>
      <h2>{label}</h2>
      <button className="confirm" onClick={()=>active?go('ride'):choose(suggestion)}>{active?'View ride':'Confirm'}</button>
    </section>
    <div className="home-tools">
      <button className="book" onClick={book}>
        <span>{active?'View your ride':'Share an auto'}<small>{active?active.status==='requested'?'Finding a driver':active.status==='started'?'On the way to '+to.name:active.departure?active.departure.filled+' of '+active.departure.capacity+' seats filled':'Your auto is on the way':'One route. Shared seats.'}</small></span>
        <i><ArrowRight size={25} strokeWidth={2.5}/></i>
      </button>
      <Summary state={state}/>
      <Navigation current="home" active={!!active}/>
    </div>
  </main>
}
