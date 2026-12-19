import {useEffect,useState,type ReactNode} from 'react'
import {initializeApp} from 'firebase/app'
import {getAuth,GoogleAuthProvider,onAuthStateChanged,signInWithPopup,signOut,type User} from 'firebase/auth'

const config={
  apiKey:import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain:import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId:import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId:import.meta.env.VITE_FIREBASE_APP_ID
}
export const auth=Object.values(config).every(Boolean)?getAuth(initializeApp(config)):null
const local=!auth && !config.projectId && import.meta.env.DEV
export async function logout(){
  sessionStorage.removeItem('preview')
  localStorage.removeItem('pickup')
  localStorage.removeItem('last-receipt')
  if(auth)await signOut(auth)
  location.replace('/#home')
  if(!auth)location.reload()
}
export function AuthGate({children}:{children:ReactNode}){
  const [user,setUser]=useState<User|null|undefined>(auth?undefined:null)
  const [preview,setPreview]=useState(local && sessionStorage.getItem('preview')==='yes')
  const [message,setMessage]=useState('')
  const [waiting,setWaiting]=useState(false)
  useEffect(()=>auth?onAuthStateChanged(auth,setUser):undefined,[])
  async function login(){
    if(!auth)return
    setWaiting(true)
    setMessage('')
    try{
      const provider=new GoogleAuthProvider()
      provider.setCustomParameters({prompt:'select_account'})
      await signInWithPopup(auth,provider)
    }catch(e){
      const code=(e as {code:string}).code
      setMessage(code==='auth/popup-blocked'?'Allow pop-ups to sign in with Google.':code==='auth/popup-closed-by-user'?'Sign-in cancelled.':'Couldn’t sign in. Try again in your browser.')
    }finally{setWaiting(false)}
  }
  if(user===undefined)return <div className="loading"><img src="/icon.svg" alt="AutoShare"/></div>
  if(user||preview)return <div key={user?.uid||'local'}>{children}</div>
  return <main className="welcome"><section><div className="brand"><img src="/icon.svg" alt=""/>AutoShare</div>
    <h1 className="display">Share an auto.<br/>Split the fare.</h1>
    <img src="/auto.svg" alt="Green and yellow auto rickshaw"/>
    </section><aside><h2 className="display">Let’s ride.</h2><p>Find a seat or drive a route in Pune.</p>
    {auth?<button className="google" disabled={waiting} onClick={login}><svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09Z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.99.66-2.25 1.05-3.72 1.05-2.86 0-5.3-1.93-6.17-4.53H2.15v2.84A11 11 0 0 0 12 23Z"/><path fill="#FBBC05" d="M5.83 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.15a11 11 0 0 0 0 9.88Z"/><path fill="#EA4335" d="M12 5.37a6 6 0 0 1 4.21 1.65l3.15-3.15A10.56 10.56 0 0 0 12 1a11 11 0 0 0-9.85 6.06L5.83 9.9C6.7 7.3 9.14 5.37 12 5.37Z"/></svg>{waiting?'Signing in…':'Continue with Google'}</button>:
    local?<button className="primary" onClick={()=>{sessionStorage.setItem('preview','yes');setPreview(true)}}>Open local preview</button>:<p role="alert">Google sign-in is currently unavailable.</p>}
    {message&&<p role="alert">{message}</p>}</aside></main>
}
