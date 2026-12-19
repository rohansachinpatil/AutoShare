import {useEffect,useRef,useState} from 'react'
import type {Place} from './types'
import { AutoIcon } from './Icons'
import {Maximize2, X} from 'lucide-react'
import './map.css'

type Base = Record<'minor'|'secondary'|'major'|'rivers',number[][]>
type Roads = {base:Base; routes:Record<string,number[]>}
type Point = {lng:number;lat:number}
type Props={from?:Place;to?:Place;location?:Point|null;expand?:boolean}
type XY=[number,number]
function xy(p:Point):XY { return [(p.lng-73.78)*100000,(18.595-p.lat)*100000] }
let data: Promise<Roads> | undefined
const getRoads = () => data ??= Promise.all(['/pune.json','/routes.json'].map(async path => {
  const response = await fetch(path)
  if(!response.ok) throw new Error('Map unavailable')
  return response.json()
})).then(([base,routes])=>({base,routes}))

function MapBody({from,to,location}:Props) {
  const el=useRef<HTMLDivElement>(null)
  const canvas=useRef<HTMLCanvasElement>(null)
  const [size,setSize]=useState({w:0,h:0})
  const [network,setNetwork]=useState<Roads>()
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    const resize=new ResizeObserver(entries=>{
      const {width,height}=entries[0].contentRect
      setSize({w:width,h:height})
    })
    resize.observe(el.current!)
    getRoads().then(setNetwork).catch(()=>{data=undefined;setFailed(true)})
    return ()=>resize.disconnect()
  },[])
  const {w,h}=size
  const a=from?xy(from):[7660,7450] as XY
  const b=to?xy(to):a
  const driver=location?xy(location):null
  const isLocal=driver && driver[0]>-3200 && driver[0]<19500 && driver[1]>-2500 && driver[1]<16000
  const key=from&&to?from.id+':'+to.id:''
  const route=network?.routes[key] || []
  const points=[a,b]
  for(let i=0;i<route.length;i+=2) points.push([route[i],route[i+1]])
  if(driver && isLocal) points.push(driver)
  const x=points.map(p=>p[0])
  const y=points.map(p=>p[1])
  const dx=Math.max(...x)-Math.min(...x)
  const dy=Math.max(...y)-Math.min(...y)
  const small=h<330
  const scale=Math.min(w/(Math.max(2350,dx*.948)*1.76),h/(Math.max(1200,dy)*(small?3.1:2.45)))
  const cx=(Math.max(...x)+Math.min(...x))/2
  const cy=(Math.max(...y)+Math.min(...y))/2
  const tx=w/2-cx*scale*.948
  const ty=h*(small?.535:.52)-cy*scale
  const project=(p:XY):XY=>[tx+p[0]*scale*.948,ty+p[1]*scale]
  const [ax,ay]=project(a)
  const [bx,by]=project(b)
  useEffect(()=>{
    if(!w||!h||!canvas.current) return
    const cv=canvas.current
    const dpr=Math.min(window.devicePixelRatio||1,2.5)
    cv.width=Math.ceil(w*dpr)
    cv.height=Math.ceil(h*dpr)
    const ctx=cv.getContext('2d')!
    ctx.scale(dpr,dpr)
    ctx.lineJoin='round'
    ctx.lineCap='round'
    const line=(points:number[])=>{
      for(let i=0;i<points.length;i+=2) {
        const px=tx+points[i]*.948*scale
        const py=ty+points[i+1]*scale
        if(i===0)ctx.moveTo(px,py)
        else ctx.lineTo(px,py)
      }
    }
    if(network) {
      function streets(layer:keyof Base,stroke:string,width:number) {
        ctx.beginPath()
        for(const road of network!.base[layer]) {
          line(road)
        }
        ctx.strokeStyle=stroke
        ctx.lineWidth=width
        ctx.stroke()
      }
      const density=Math.max(.66,Math.min(1.4,scale*8))
      streets('rivers','#080809',Math.max(6,scale*100))
      streets('minor','#202023',density*.85)
      streets('secondary','#272729',1.3*density)
      streets('major','#303033',2.4*density)
    }
    if(key) {
      ctx.beginPath()
      line(network?.routes[key]||[...a,...b])
      ctx.strokeStyle='#121212'
      ctx.lineWidth=w>500?6:4
      ctx.stroke()
      const gradient=ctx.createLinearGradient(ax,ay,bx,by)
      gradient.addColorStop(0,'#fff')
      gradient.addColorStop(.73,'#c7ff2a')
      ctx.strokeStyle=gradient
      ctx.lineWidth=w>500?3:1.85
      ctx.stroke()
    }
  },[w,h,tx,ty,scale,key,network,ax,ay,bx,by])
  const close=Math.abs(ax-bx)<Math.min(175,w*.43) && ay>by-20
  const labelLeft=(px:number)=>Math.max(70,Math.min(px,w-70))
  return <div className="roads" ref={el} role="group" aria-label={key ? from?.name+' to '+to?.name:'Pune map'}>
    <canvas ref={canvas}/>
    {!!w && <>
      {from && <>
        <span className="map-dot" style={{left:ax,top:ay}}/>
        <span className="map-name" style={{left:labelLeft(ax),top:ay}} data-below={close || undefined}>{from.name}</span>
      </>}
      {to && <>
        <span className="map-dot finish" style={{left:bx,top:by}}/>
        <span className="map-pin" style={{left:bx,top:by}}/>
        <span className="map-name destination" style={{left:labelLeft(bx),top:by}}>{to.name}</span>
      </>}
      {driver && isLocal && <span className="map-driver" aria-label="Auto location" style={{left:project(driver)[0],top:project(driver)[1]}}><AutoIcon size={24}/></span>}
    </>}
    {failed?<span className="map-credit">Street map unavailable</span>:<a className="map-credit" rel="noreferrer" target="_blank" href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>}
  </div>
}
export default function RouteMap(props:Props){
  const modal=useRef<HTMLDialogElement>(null)
  const [open,setOpen]=useState(false)
  return <>
    <MapBody {...props} />
    {props.expand && <>
      <button type="button" className="expand" aria-label="Expand map" onClick={()=>{setOpen(true);modal.current?.showModal()}}><Maximize2 size={19}/></button>
      <dialog ref={modal} className="full-map" onClose={()=>setOpen(false)}>
        {open && <MapBody {...props}/>}
        <button className="expand" type="button" onClick={()=>modal.current?.close()} aria-label="Close map"><X/></button>
      </dialog>
    </>}
  </>
}
