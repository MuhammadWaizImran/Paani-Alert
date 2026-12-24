import {useEffect,useRef,useState} from 'react'
import type * as L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {Locate,Minus,Plus,Layers} from 'lucide-react'
import {Data,Job,Site,faults} from './data'

const plan='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 680">'+
'<defs><pattern id="blocks" width="58" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(-27)"><rect width="58" height="44" fill="#edf0ed"/><path d="M0 0H58V44H0Z M19 0V44 M38 0V44 M0 22H58" fill="none" stroke="#fff" stroke-width="2.1"/></pattern><pattern id="east" href="#blocks" patternTransform="rotate(19)"/></defs>'+
'<rect width="1000" height="680" fill="url(#blocks)"/><path d="M0 0H660L544 270 360 331 0 230ZM650 680L580 377 1000 176V680Z" fill="url(#east)"/>'+
'<path fill="#cee6cf" d="M259 218l44-62 59 28-32 64zM679 270l72-37 19 32-59 53zM545 458l59-11 8 31-57 15zM831 48l40 15-25 73-44-13zM134 407l11-53 34 7-2 50zM451 291l22-9 15 36-22 7zM746 522l70-28 14 29-61 44z"/>'+
'<path d="M0 486L82 460 169 509 206 559 322 583 418 611 485 680H0Z M1000 552L964 533 918 563 873 602 819 615 779 680H1000Z" fill="#b9e0f4"/>'+
'<path d="M170 520Q262 421 268 375T401 302L530 199 641 137 689 0 M870 632L754 442 856 353 1000 330" stroke="#b3dced" stroke-width="9" fill="none"/>'+
['M75 440L206 379 324 347 487 262 769 119 998 128','M135 421L272 452 475 415 667 369 1000 263','M206 556L347 447 454 331 521 230 542 105 691 43','M171 0L151 177 214 278 341 443 390 551 590 618 754 586 978 458','M486 0L443 107 366 162 294 275 268 359 333 488 354 571','M14 272L134 242 246 263 388 251 606 309 831 226 944 0','M829 645L789 482 751 337 655 212 528 138 396 81 186 62','M8 115L350 206 512 296 580 447 553 628','M72 329L295 310 471 332 714 453 970 404','M242 448L350 396 554 367 721 275 822 100'].map((d,i)=>'<path d="'+d+'" stroke="#d8dfdc" stroke-width="9" fill="none"/><path d="'+d+'" stroke="'+(i<3?'#fff3cf':'white')+'" stroke-width="6" fill="none"/>').join('')+
'<g fill="#74878c" font-size="16" font-family="Arial" font-weight="bold" text-anchor="middle" letter-spacing="1.4">'+[['NORTH NAZIMABAD',375,91],['GULSHAN',690,194],['LIAQUATABAD',485,245],['PECHS',595,392],['SADDAR',368,485],['CLIFTON',488,592],['KORANGI',854,520],['ORANGI',158,186],['LYARI',212,399],['DHA',623,582],['JOHAR',867,279]].map(([label,x,y])=>'<text x="'+x+'" y="'+y+'">'+label+'</text>').join('')+'</g><text x="130" y="588" fill="#5799bb" font-size="18" font-family="Georgia" font-style="italic">Arabian Sea</text></svg>'
export default function CityMap({data,open,site,large=false}:{data:Data;open:(id:string)=>void;site:(p:Site)=>void;large?:boolean}){
 const box=useRef<HTMLDivElement>(null),map=useRef<L.Map|null>(null)
 const [street,streets]=useState(false),[failed,error]=useState(false)
 const ref=useRef({open,site});ref.current={open,site}
 const jobs=data.tickets.filter(x=>!['verified','rejected'].includes(x.status))
 const [gps,show]=useState(true)
 const pins=JSON.stringify({jobs:jobs.map(t=>[t.id,t.lat,t.lng,t.fault,t.priority,t.status,t.locationState,t.gpsLat,t.gpsLng]),points:data.points})
 const center=()=>map.current?.fitBounds([[24.842,66.991],[24.944,67.127]],{padding:[6,8],maxZoom:13})
 useEffect(()=>{
 let dead=false,resize:ResizeObserver|undefined
 void import('leaflet').then(l=>{
 if(dead||!box.current)return
 const m=map.current=l.map(box.current,{zoomControl:false,attributionControl:false,scrollWheelZoom:false,minZoom:10,maxZoom:street?18:15,zoomSnap:0.25})
 if(street){
 const layer=l.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,referrerPolicy:'origin'})
 layer.on('tileerror',()=>{if(!dead){error(true);streets(false)}}).addTo(m)
 }else{
 l.imageOverlay('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(plan),[[24.796,66.900],[25.002,67.234]]).addTo(m)
 m.setMaxBounds([[24.685,66.73],[25.147,67.45]])
 }
 center()
 resize=new ResizeObserver(()=>m.invalidateSize());resize.observe(box.current)
 const group=l.layerGroup().addTo(m)
 function draw(){
 group.clearLayers()
 const used=new Map<string,number>()
 function pin(lat:number,lng:number,type:string,name:string,action:()=>void){
 const key=lat.toFixed(4)+','+lng.toFixed(4),n=used.get(key)||0;used.set(key,n+1)
 const elem=document.createElement('span');elem.textContent=name
 const icon=l.divIcon({className:'pin '+type,iconSize:[30,30],iconAnchor:[15-24*(n%4),25+26*Math.floor(n/4)],html:'<i></i>'})
 l.marker([lat,lng],{icon,title:name,alt:name,riseOnHover:true}).bindTooltip(elem).on('click',action).addTo(group)
 }
 for(const p of data.points)pin(p.lat,p.lng,'point',p.name,()=>ref.current.site(p))
 for(const j of jobs){
 pin(j.lat,j.lng,j.priority===3?'urgent':'job',faults[j.fault],()=>ref.current.open(j.id))
 if(gps&&j.gpsLat!==null&&j.gpsLng!==null)pin(j.gpsLat,j.gpsLng,j.locationState==='stale'?'stale':'tech','Technician · '+j.locationState,()=>ref.current.open(j.id))
 }
 }
 draw()
 })
 return()=>{dead=true;resize?.disconnect();map.current?.remove();map.current=null}
 },[street,pins,gps])
 return <section className={'panel city'+(large?' tall':'')}><header><h2>Operations map</h2><button className="line" onClick={()=>{error(false);streets(!street)}}><Layers size={14}/>{street?'Pilot view':'Street map'}</button></header>
 <div className="atlas"><div ref={box} className="mapbox"/><div className="zoom"><button aria-label="Zoom in" onClick={()=>map.current?.zoomIn()}><Plus/></button><button aria-label="Zoom out" onClick={()=>map.current?.zoomOut()}><Minus/></button><button aria-label="Recenter Karachi" onClick={center}><Locate/></button></div>
 {street?<a className="attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>:<small className="attribution">{failed?'Tiles unavailable · ':''}Karachi · Schematic</small>}</div>
 <footer><span><i className="dot blue"/>Water point</span><span><i className="dot orange"/>Report</span><span><i className="dot red"/>Critical</span><button aria-pressed={gps} onClick={()=>show(!gps)}><i className="dot green"/>Technicians {gps?'':'off'}</button></footer></section>
}
