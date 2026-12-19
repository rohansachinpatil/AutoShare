import {createRoot} from 'react-dom/client'
import {useState,useEffect} from 'react'
import '@fontsource-variable/urbanist'
import '@fontsource-variable/inter'
import './style.css'
import './flows.css'
import {commute} from '../shared/commute.js'
import {places} from '../shared/places.js'
import {useDispatch} from './useDispatch'
import {Header, Home, go} from './ui'
import type {Pair} from './ui'
import type {Place,Ride} from './types'
import Driver from './Driver'
import {PickRoute,ChooseRide} from './Booking'
import {Trip,Receipt} from './Trip'
import Account from './Account'
import {AuthGate,currentRole,logout,userKey} from './Auth'
import './live.css'
import './mobile.css'

const pageFromHash=()=>window.location.hash.slice(1)||'home'
const place=(key:string,base:Place)=>places.find(p=>p.id===localStorage.getItem(userKey(key)))||base
function App(){
  const [page,setPage]=useState(pageFromHash)
  const role=currentRole()
  // Riders can never render the driver panel (and vice versa), even via a
  // pasted #hash URL or the browser back button.
  const gated=role==='driver'?'driver':page==='driver'?'home':page
  const {state,act,busy,offline,notice,notify,refresh}=useDispatch(gated==='choose'||gated==='route')
  const [from,setFrom]=useState(()=>place('pickup',places[0]))
  const [to,setTo]=useState<Place>()
  const [selected,setSelected]=useState<string>()
  useEffect(()=>{
    const navigate=()=>{setPage(pageFromHash());window.scrollTo(0,0)}
    window.addEventListener('hashchange',navigate)
    return ()=>window.removeEventListener('hashchange',navigate)
  },[])
  useEffect(()=>{
    const target=role==='driver'?'driver':page==='driver'?'home':page
    if(pageFromHash()!==target) window.history.replaceState(null,'','#'+target)
  },[page,role])
  const current=state?.ride
  const latest=state?.history[0]
  const completed=latest?.status==='completed'?latest:undefined
  const unseen=completed&&completed.id!==localStorage.getItem(userKey('last-receipt'))
  const receipt=state?.history.find(r=>r.id===selected)
  const activePage=gated==='driver'?'driver':!current && unseen && ['ride','home','choose'].includes(gated)?'receipt':
    current && ['route','choose'].includes(gated)?'ride':gated
  const leave=()=>{
    if(completed) localStorage.setItem(userKey('last-receipt'),completed.id)
    go('home')
    setPage('home')
  }
  const choose=(pair:Pair|null)=>{
    if(pair) {
      setFrom(pair.from)
      setTo(pair.to)
    } else setTo(undefined)
    go(pair?'choose':'route')
  }
  const accountProps={act,busy,notify}
  const suggestion=state && commute(state,Date.now()-state.offset)
  const view=()=>{
    if(!state) return <div className="loading"><img src="/icon.svg" alt="AutoShare"/>{offline?<><button className="primary" onClick={refresh}>Retry connection</button><button onClick={logout}>Sign out</button></>:'Connecting…'}</div>
    switch(activePage){
      case 'driver':return <Driver state={state} act={act} busy={busy}/>
      case 'history':case 'settings':case 'rewards':return <Account key={activePage} state={state} page={activePage} {...accountProps}
        select={(ride:Ride)=>{setSelected(ride.id);go('detail')}} choose={choose}/>
      case 'route':case 'choose':
        if(activePage==='choose'&&to&&from.id!==to.id)return <ChooseRide state={state} from={from} to={to} {...accountProps}/>
        return <PickRoute {...{from,to,setFrom,setTo,notify}} history={state.history} departures={state.departures} />
      case 'ride':if(current)return <Trip offset={state.offset} key={current.id} ride={current} {...accountProps}/>
        if(latest?.status==='cancelled')return <Receipt ride={latest} {...accountProps} close={leave} choose={choose}/>
        break
      case 'detail':if(receipt)return <Receipt key={receipt.id} ride={receipt} {...accountProps} close={()=>go('history')} choose={current?undefined:choose} historic/>
        break
      case 'receipt':if(completed)return <Receipt key={completed.id} ride={completed} {...accountProps} close={leave} choose={choose} />
    }
    return <Home state={state} suggestion={suggestion!} choose={choose} edit={()=>{setFrom(suggestion!.from);setTo(suggestion!.to);go('route')}}/>
  }
  const driver=activePage==='driver'
  return <div className={'shell page-'+activePage}>
    <Header driver={driver} name={state?.name||'Alex'}/>
    <div className="page" key={activePage}>{view()}</div>
    {state && offline && <button className="offline" onClick={refresh}>Connection lost · Retry</button>}
    {notice && <div className="notice" role="status">{notice}</div>}
    {state?.storage==='preview'&&<footer className="preview">Preview · Ride data is temporary</footer>}
  </div>
}
createRoot(document.getElementById('root')!).render(<AuthGate><App/></AuthGate>)
