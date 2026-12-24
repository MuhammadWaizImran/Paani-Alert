'use client'
import {useEffect,useRef,useState,type PointerEvent} from 'react'
import {Castle,Pause,Play,Maximize,Minus,Plus,UsersRound,ArrowUpRight} from 'lucide-react'
import {populate} from './town'
import {Data,title} from './data'
import './town.css'
type Workers=Data['roster']['workers']
function Floor({workers,index,paused,speed,selected,pick}:{workers:Workers;index:number;paused:boolean;speed:number;selected:string;pick:(id:string)=>void}){
 const ref=useRef<HTMLCanvasElement>(null),handler=useRef(pick)
 const [failed,error]=useState(false)
 const serialized=JSON.stringify(workers)
 useEffect(()=>{handler.current=pick},[pick])
 useEffect(()=>{
 const canvas=ref.current!
 return populate(canvas,JSON.parse(serialized),id=>handler.current(id),()=>error(true))
 },[serialized])
 return <div className="town-floor">
 <canvas width={1672} height={941} ref={ref} aria-label={'Office '+(index+1)+' · '+workers.length+' workers'} data-speed={speed} data-paused={paused} data-selected={selected}/>
 {failed&&<span>Office unavailable. Use the worker list below.</span>}
 </div>
}
export default function AgentTown({data,manage,compact=false}:{data:Data;manage:(id?:string)=>void;compact?:boolean}) {
 const list=data.roster.workers
 const [paused,pause]=useState(false),[speed,rate]=useState(1),[zoom,scale]=useState(1)
 const [selected,choose]=useState(''),[roster,show]=useState(false),[full,expand]=useState(false)
 const ref=useRef<HTMLElement>(null),scene=useRef<HTMLDivElement>(null)
 const pointer=useRef<number[]|null>(null)
 const current=list.find(w=>w.techId===selected)
 const floors=Array.from({length:Math.max(1,Math.ceil(list.length/12))},(_,i)=>list.slice(12*i,12*i+12))
 useEffect(()=>{pause(matchMedia('(prefers-reduced-motion: reduce)').matches)
 const changed=()=>expand(document.fullscreenElement===ref.current)
 document.addEventListener('fullscreenchange',changed)
 return()=>document.removeEventListener('fullscreenchange',changed)},[])
 const pick=(id:string)=>{choose(id);show(false);if(compact)manage(id)}
 function drag(e:PointerEvent<HTMLDivElement>){
 if(!pointer.current||!scene.current||e.pointerType==='touch')return
 const [x,y,left,top]=pointer.current
 scene.current.scrollTo(left+x-e.clientX,top+y-e.clientY)
 }
 return <section className={'panel town '+(compact?'mini':'wide')+(full?' expanded':'')} ref={ref}>
 <header><h2><Castle size={19}/>Agent Town</h2>
 {compact?<button className="link" onClick={()=>manage()}>Open town <ArrowUpRight/></button>:<button className="counter" aria-label="Town roster" aria-expanded={roster} onClick={()=>show(!roster)}><UsersRound size={16}/><span data-testid="agent-count">{list.length} {list.length===1?'agent':'agents'}</span></button>}</header>
 <div className="town-view" ref={scene} style={{maxHeight:compact?undefined:floors.length===1?'none':'72vh'}} onPointerDown={e=>{const el=e.currentTarget;pointer.current=[e.clientX,e.clientY,el.scrollLeft,el.scrollTop]}} onPointerMove={drag} onPointerUp={()=>pointer.current=null} onPointerLeave={()=>pointer.current=null} onPointerCancel={()=>pointer.current=null}>
 <div style={{width:zoom*100+'%'}}>{floors.map((group,i)=><Floor key={i} workers={group} index={i} selected={current?.techId||''} pick={pick} speed={speed} paused={paused}/>)}</div>
 </div>
 {roster&&!compact&&<div className="town-roster">{!list.length&&<span>No workers enabled</span>}{list.map((w,n)=><button key={w.techId} onClick={()=>{pick(w.techId);const floor=scene.current?.querySelectorAll('canvas')[Math.floor(n/12)];floor?.scrollIntoView({block:'nearest'})}}><b>{w.name}</b><small>{title(w.state)} · Floor {Math.floor(n/12)+1}</small></button>)}</div>}
 {!compact&&<div className="town-controls">
 <div><button aria-label={paused?'Play':'Pause'} onClick={()=>pause(!paused)}>{paused?<Play/>:<Pause/>}</button><button title="Change speed" onClick={()=>rate(speed===1?2:speed===2?.5:1)}>{speed}×</button></div>
 <div><button aria-label="Zoom out of town" onClick={()=>scale(Math.max(1,zoom-.5))}><Minus/></button><button title="Fit office" onClick={()=>scale(1)}>{Math.round(zoom*100)}%</button><button aria-label="Zoom into town" onClick={()=>scale(Math.min(5,zoom+.5))}><Plus/></button></div>
 <button aria-label="Fullscreen" onClick={()=>{if(document.fullscreenElement)void document.exitFullscreen();else if(ref.current?.requestFullscreen)void ref.current.requestFullscreen().catch(()=>expand(true));else expand(!full)}}><Maximize/></button>
 </div>}
 {current&&!compact?<footer><b>{current.name} · {title(current.state)}</b><button className="link" onClick={()=>manage(current.techId)}>Manage worker <ArrowUpRight/></button></footer>:<footer><b>{list.length} enabled</b><span>{data.roster.waiting} jobs waiting</span></footer>}
 </section>
}
