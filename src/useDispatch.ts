import {useCallback, useEffect, useRef, useState} from 'react'
import type {State,Act} from './types'

import {auth,logout} from './Auth'
const key = 'auto-session'
function makeId(){
  if (crypto.randomUUID) return crypto.randomUUID()
  const raw = crypto.getRandomValues(new Uint8Array(16))
  raw[6] = (raw[6]&15)|64
  raw[8] = (raw[8]&63)|128
  return Array.from(raw,(n,i)=>([4,6,8,10].includes(i)?'-':'')+n.toString(16).padStart(2,'0')).join('')
}
const session = auth?'':localStorage.getItem(key) || makeId()
if(!auth)localStorage.setItem(key,session)

export function useDispatch(choosing:boolean) {
  const user=auth?.currentUser
  const [state,setState] = useState<State>()
  const [busy,setBusy] = useState(false)
  const [offline,setOffline] = useState(false)
  const [notice,setNotice] = useState('')
  const timer = useRef(0)
  const notify = useCallback((s:string)=>{
    window.clearTimeout(timer.current)
    setNotice(s)
    timer.current = window.setTimeout(()=>setNotice(''),3700)
  },[])
  const locked = useRef(false)
  const revision = useRef(0)
  const request = useCallback(async (action?:string,payload?:Record<string,unknown>)=>{
    if(locked.current) return false
    const id=++revision.current
    const mutation=!!action && action!=='location'
    if(mutation) {
      locked.current=true
      setBusy(true)
    }
    try {
      const token=user?await user.getIdToken():session
      const response = await fetch('/api/dispatch',{
        method: action?'POST':'GET',
        headers: {Authorization:'Bearer '+token, ...(action?{'Content-Type':'application/json'}:{})},
        body:action?JSON.stringify({action,...payload}):undefined,
        signal:AbortSignal.timeout(15000), cache:'no-store'
      })
      const json=await response.json()
      if(response.status===401 && user && user===auth?.currentUser){await logout();return false}
      if(!response.ok || !json.driver) {
        if(response.status>=500||!action) throw Error()
        if(response.status===409)window.dispatchEvent(new Event('rides-changed'))
        notify(json.error || 'Could not save. Please try again.')
        return false
      }
      if(id===revision.current) {
        setState({...json,offset:Date.now()-json.now})
        setOffline(false)
      }
      return true
    } catch {
      if(id===revision.current) setOffline(true)
      if(action) notify('Could not connect. Check your connection and try again.')
      return false
    } finally {
      if(mutation) {
        setBusy(false)
        locked.current=false
      }
    }
  },[notify,user])
  const frequency=choosing || state?.ride || state?.driver.online?3000:20000
  useEffect(()=>{
    let stopped=false
    let timeout:number
    const poll=async()=>{
      if(!document.hidden) await request()
      if(!stopped) timeout=window.setTimeout(poll,frequency)
    }
    const resume=()=>{if(!document.hidden) void request()}
    void poll()
    const changed=()=>{void Promise.resolve().then(resume)}
    window.addEventListener('rides-changed',changed)
    document.addEventListener('visibilitychange',resume)
    return ()=>{
      stopped=true
      clearTimeout(timeout)
      window.removeEventListener('rides-changed',changed)
      document.removeEventListener('visibilitychange',resume)
    }
  },[frequency,request])
  return {state,act:request as Act,busy,offline,notice,notify,refresh:()=>request()}
}
