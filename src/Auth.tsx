import {useEffect,useState,type ReactNode} from 'react'
import {initializeApp} from 'firebase/app'
import {getAuth,GoogleAuthProvider,onAuthStateChanged,signInWithPopup,signOut,type User} from 'firebase/auth'
import {ArrowRight,UserRound} from 'lucide-react'
import {AutoIcon} from './Icons'

const config={
  apiKey:import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain:import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId:import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId:import.meta.env.VITE_FIREBASE_APP_ID
}
export const auth=Object.values(config).every(Boolean)?getAuth(initializeApp(config)):null
const local=!auth && !config.projectId && import.meta.env.DEV
// Keep browser preferences scoped to the signed-in account so switching Google
// accounts never carries over the previous rider's or driver's local state.
export const userKey=(name:string)=>'autoshare:'+(auth?.currentUser?.uid||'local')+':'+name
export type Role='rider'|'driver'
const PENDING_ROLE='autoshare:pending-role'
const roleKey=(uid:string)=>'autoshare:'+uid+':role'
const asRole=(value:string|null):Role|null=>value==='rider'||value==='driver'?value:null
// The chosen role is locked for the session so a rider only sees the rider
// panel and a driver only sees the driver panel. Signing out resets it.
export function currentRole():Role{
  const uid=auth?.currentUser?.uid||'local'
  return asRole(localStorage.getItem(roleKey(uid)))||'rider'
}
export async function logout(){
  sessionStorage.removeItem('preview')
  for(let i=sessionStorage.length-1;i>=0;i--){
    const key=sessionStorage.key(i)
    if(key?.startsWith('autoshare:'))sessionStorage.removeItem(key)
  }
  localStorage.removeItem('pickup')
  localStorage.removeItem('last-receipt')
  for(let i=localStorage.length-1;i>=0;i--){
    const key=localStorage.key(i)
    if(key?.startsWith('autoshare:'))localStorage.removeItem(key)
  }
  if(auth)await signOut(auth)
  location.replace('/#home')
  if(!auth)location.reload()
}

const rolePage=(role:Role)=>role==='driver'?'driver':'home'
function GoogleMark(){
  return <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.99.66-2.25 1.05-3.72 1.05-2.86 0-5.3-1.93-6.17-4.53H2.15v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.83 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.15a11 11 0 0 0 0 9.88Z"/><path fill="#EA4335" d="M12 5.37a6 6 0 0 1 4.21 1.65l3.15-3.15A10.56 10.56 0 0 0 12 1a11 11 0 0 0-9.85 6.06L5.83 9.9C6.7 7.3 9.14 5.37 12 5.37Z"/></svg>
}
function signInError(error:unknown){
  const code=(error as {code?:string}).code||''
  if(code==='auth/popup-blocked')return 'Allow pop-ups for this site to sign in with Google.'
  if(code==='auth/popup-closed-by-user'||code==='auth/cancelled-popup-request')return 'Sign-in cancelled.'
  if(code==='auth/unauthorized-domain')return 'This web address isn’t authorized for Google sign-in yet.'
  if(code==='auth/operation-not-allowed')return 'Google sign-in isn’t enabled for this project yet.'
  if(code==='auth/network-request-failed')return 'Network problem. Check your connection and try again.'
  return 'Couldn’t sign in. Try again in your browser.'
}

export function AuthGate({children}:{children:ReactNode}){
  const [user,setUser]=useState<User|null|undefined>(auth?undefined:null)
  const [preview,setPreview]=useState(local && sessionStorage.getItem('preview')==='yes')
  const [message,setMessage]=useState('')
  const [pending,setPending]=useState<Role|null>(null)
  useEffect(()=>{
    if(!auth)return
    return onAuthStateChanged(auth,next=>{
      if(next){
        const chosen=asRole(sessionStorage.getItem(PENDING_ROLE))
        if(chosen){
          localStorage.setItem(roleKey(next.uid),chosen)
          sessionStorage.removeItem(PENDING_ROLE)
        }else if(!asRole(localStorage.getItem(roleKey(next.uid)))){
          // Sessions created before roles existed keep whatever panel they are on.
          localStorage.setItem(roleKey(next.uid),window.location.hash==='#driver'?'driver':'rider')
        }
      }
      setUser(next)
    })
  },[])
  async function login(role:Role){
    if(!auth)return
    setPending(role)
    setMessage('')
    // Set the destination and chosen role before Firebase mounts the app so the
    // first render after sign-in lands in the right panel.
    sessionStorage.setItem(PENDING_ROLE,role)
    window.location.hash=rolePage(role)
    try{
      const provider=new GoogleAuthProvider()
      provider.setCustomParameters({prompt:'select_account'})
      await signInWithPopup(auth,provider)
    }catch(error){
      sessionStorage.removeItem(PENDING_ROLE)
      setMessage(signInError(error))
    }finally{setPending(null)}
  }
  function openPreview(role:Role){
    localStorage.setItem(roleKey('local'),role)
    sessionStorage.setItem('preview','yes')
    window.location.hash=rolePage(role)
    setPreview(true)
  }
  const choose=(role:Role)=>auth?void login(role):local?openPreview(role):undefined
  if(user===undefined)return <div className="loading"><img src="/icon.svg" alt="AutoShare"/></div>
  if(user||preview)return <div key={user?.uid||'local'}>{children}</div>
  const available=auth||local
  return <main className="welcome"><section><div className="brand"><img src="/icon.svg" alt=""/>AutoShare</div>
    <h1 className="display">Share an auto.<br/>Split the fare.</h1>
    <img src="/auto.svg" alt="Green and yellow auto rickshaw"/>
    </section><aside><h2 className="display">Let’s ride.</h2>
    <p>{available?(auth?'Choose how you want to continue with Google.':'Choose how you want to try AutoShare.'):'Find a seat or drive a route in Pune.'}</p>
    {available?<>
      <div className="role-options" aria-busy={Boolean(pending)}>
        <button type="button" className="role-option rider" disabled={Boolean(pending)} onClick={()=>choose('rider')}>
          <span className="role-icon"><UserRound size={23}/></span>
          <span className="role-copy"><strong>Continue as rider</strong><small>{pending==='rider'?'Signing in…':'Book a seat or full auto'}</small></span>
          <span className="role-go">{pending==='rider'?<span className="role-spin"/>:<ArrowRight size={20}/>}</span>
        </button>
        <button type="button" className="role-option driver" disabled={Boolean(pending)} onClick={()=>choose('driver')}>
          <span className="role-icon"><AutoIcon size={25}/></span>
          <span className="role-copy"><strong>Continue as driver</strong><small>{pending==='driver'?'Signing in…':'Register your auto and go online'}</small></span>
          <span className="role-go">{pending==='driver'?<span className="role-spin"/>:<ArrowRight size={20}/>}</span>
        </button>
      </div>
      <small className="role-note">{auth?<><GoogleMark/> Rider and driver panels stay separate. Sign out to switch roles.</>:'Local preview. Rider and driver panels stay separate.'}</small>
    </>:<p role="alert">Google sign-in is currently unavailable.</p>}
    {message&&<p className="welcome-error" role="alert">{message}</p>}
    </aside></main>
}
