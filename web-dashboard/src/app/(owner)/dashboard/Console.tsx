'use client'
import {useState,useEffect,useRef,useCallback} from 'react'
import {LayoutGrid,ClipboardList,MapPinned,Droplets,UsersRound,Bot,Bell,ChartNoAxesCombined,Settings,LogOut,Search,RefreshCw,Menu,X,ArrowUpRight,ChevronRight,MapPin,Clock3,CheckCheck,Wrench,Inbox,Plus,ShieldCheck,Phone,PhoneOff,Mic,MicOff,TriangleAlert,ChevronDown,Radio,CheckCircle2,ArrowRight,QrCode,Timer,Activity} from 'lucide-react'
import Brand from '../Brand'
import {Data,Job,Site,Person,Change,age,short,tech,place,faults,statuses,api,date,badge,duration,title} from './data'
import {JobInfo,PointInfo,MemberInfo,Panel} from './Details'
import {StaffCalls,CallEvent} from './staff-calls'
import CityMap from './Map'
import House from './AgentTown'
import './console.css'

const pages=['Overview','Repairs','Map','Water points','Technicians','AI workers','Alerts','Insights','Settings']
const icons=[LayoutGrid,ClipboardList,MapPinned,Droplets,UsersRound,Bot,Bell,ChartNoAxesCombined,Settings]
type Selection={id:string}|{point:Site}|{person?:Person}|{worker:Person}|{alertId:string}
function Empty({text,detail}:{text:string;detail?:string}){return <div className="empty"><Inbox/><b>{text}</b>{detail&&<p>{detail}</p>}</div>}
function Avatar({name}:{name:string}){return <i className="avatar">{name.split(' ').map(x=>x[0]).slice(0,2).join('').toUpperCase()}</i>}
function Flag({t}:{t:Job}){return <span className={'status '+badge(t)}>{t.escalated?'Escalated':statuses[t.status]}</span>}

export default function Console({apiOrigin,local}:{apiOrigin:string;local:boolean}){
 const [page,setPage]=useState(0),[mobile,drawer]=useState(false),[q,query]=useState(''),[filter,by]=useState('all')
 const [d,update]=useState<Data>(),[sel,select]=useState<Selection>(),[msg,note]=useState(''),[problem,setProblem]=useState(''),[loading,wait]=useState(false)
 const [last,stamp]=useState(''),[mute,muted]=useState(false),[call,signal]=useState<CallEvent>(),[ready,online]=useState(false),[line,retry]=useState(0)
 const [period,rate]=useState(30)
 const socket=useRef<StaffCalls|null>(null),seq=useRef(0),search=useRef<HTMLInputElement>(null)
 const load=useCallback(async()=>{
 const key=++seq.current
 wait(true)
 try{const data=await api<Data>('owner/overview')
 if(key===seq.current){update(data);stamp(new Date().toLocaleTimeString('en-GB',{timeZone:'Asia/Karachi',hour:'2-digit',minute:'2-digit'}));setProblem('')}}
 catch(e){if(key===seq.current)setProblem('Refresh failed. '+(e as Error).message)}
 finally{if(key===seq.current)wait(false)}
 },[])
 function go(index:number,state='all'){setPage(index);drawer(false);select(undefined);by(state);query('');window.scrollTo({top:0});location.hash=pages[index].toLowerCase().replace(' ','-')}
 function open(id:string){note('');select({id})}
 function site(point:Site){note('');select({point})}
 const change:Change=async(route,body,text)=>{
 try{await api(route,body);note(text);select(undefined);await load();return true}
 catch(e){note((e as Error).message);await load();return false}
 }
 useEffect(()=>{const hash=()=>{const i=pages.findIndex(x=>x.toLowerCase().replace(' ','-')===location.hash.slice(1));setPage(Math.max(0,i))}
 hash();addEventListener('hashchange',hash)
 const handler=(e:KeyboardEvent)=>{if(e.key==='Escape')drawer(false);if((e.metaKey||e.ctrlKey)&&e.key==='k'){e.preventDefault();search.current?.focus()}}
 addEventListener('keydown',handler)
 rate(Number(localStorage.getItem('pa-period'))===60?60:30)
 return()=>{removeEventListener('hashchange',hash);removeEventListener('keydown',handler)}},[])
 useEffect(()=>{void load();const id=setInterval(()=>{if(!document.hidden)void load()},period*1000)
 const fresh=()=>{if(!document.hidden)void load()};document.addEventListener('visibilitychange',fresh)
 return()=>{clearInterval(id);document.removeEventListener('visibilitychange',fresh)}},[load,period])
 useEffect(()=>{if(!msg)return;const id=setTimeout(()=>note(''),4800);return()=>clearTimeout(id)},[msg])
 useEffect(()=>{
 let dead=false,client:StaffCalls|undefined,timer:ReturnType<typeof setTimeout>|undefined
 function reconnect(){if(dead||timer)return;timer=setTimeout(()=>{timer=undefined;void connect()},9000)}
 async function connect(){
 try{const {pass,origin}=await api<{pass:string;origin?:string}>('owner/call-pass',{})
 if(dead)return
 client=new StaffCalls(origin||apiOrigin,pass,event=>{
 if(dead)return
 switch(event.type){
 case 'ready':online(true);break
 case 'prompt':void load();note('Worker escalation received. Check alerts.');break
 case 'incoming':case 'ringing':case 'connected':signal(event);break
 case 'disconnected':online(false);signal(undefined);reconnect();break
 default:signal(undefined);muted(false);note(event.type==='audio_error'?'Microphone unavailable':event.type==='unavailable'?'Technician unavailable':'Call ended')
 }
 });socket.current=client
 }catch{if(!dead){online(false);reconnect()}}
 }
 void connect()
 return()=>{dead=true;clearTimeout(timer);client?.close();socket.current=null}
 },[apiOrigin,line,load])
 async function subscribe(){try{const {code}=await api<{code:string}>("push/link",{});window.location.assign("/notifications.html#"+code)}catch{note("Notification setup is unavailable. Please retry.")}}
 async function logout(){socket.current?.close();try{await api('logout',{});location.replace('/login')}catch{note('Could not sign out. Please retry.')}}
 function dial(id:string){if(!ready){retry(x=>x+1);note('Reconnecting voice channel. Try again in a moment.');return}if(!call)socket.current?.dial(id)}
 if(!d)return <div className="preparing"><Brand/><p>{problem||'Loading operations…'}</p>{problem&&<button className="line" onClick={load}>Try again</button>}</div>
 const team=d.members.filter(m=>m.role==='tech'),owner=d.members.find(m=>m.id===d.owner)
 const tickets=d.tickets,focus=d.focus.items.map(a=>tickets.find(t=>t.id===a.ticketId)).filter((x):x is Job=>!!x)
 const active=tickets.filter(t=>['on_site','assigned'].includes(t.status))
 const unread=d.alerts.filter(a=>!a.reply)
 const rows=tickets.filter(t=>(filter==='all'||(filter==='open'&&!['verified','rejected'].includes(t.status))||(filter==='active'&&active.includes(t))||(filter==='attention'&&focus.includes(t))||filter===t.status)&&[t.id,short(t.id),place(d,t),t.point,faults[t.fault],tech(d,t)?.name].join(' ').toLowerCase().includes(q.toLowerCase().trim()))
 const metrics=[{name:'Open reports',n:d.stats.open,icon:ClipboardList,key:'open',color:'blue'},{name:'Needs attention',n:d.focus.total,icon:TriangleAlert,key:'attention',color:'orange'},{name:'In progress',n:active.length,icon:Wrench,key:'active',color:'purple'},{name:'Verified repairs',n:d.stats.verified,icon:CheckCircle2,key:'verified',color:'green'}]
 const repairs=(list:Job[])=>list.length?<div className="table">{list.map(t=><button key={t.id} onClick={()=>open(t.id)} className="tr"><span><b>{faults[t.fault]}</b><small>{short(t.id)} · {age(t.created)}</small></span><span>{place(d,t)}</span><span>{tech(d,t)?.name||'Unassigned'}</span><Flag t={t}/><ChevronRight size={16}/></button>)}</div>:<Empty text="No matching repairs" detail="Received reports will appear here."/>
 const queue=<section className="panel queue"><header><h2>Action queue <em>{focus.length}</em></h2><button className="link" onClick={()=>go(1,'attention')}>View all <ArrowUpRight/></button></header>
 {focus.length?<div className="scroll">{focus.map(t=><button className="qrow" key={t.id} onClick={()=>open(t.id)}><i className={'mark p'+t.priority}/><span><b>{faults[t.fault]}</b><small>{place(d,t)} · {age(t.created)}</small></span><Flag t={t}/><ChevronRight size={15}/></button>)}</div>:<Empty text="Queue is clear" detail="New reports, delays and repair evidence will show up here."/>}</section>
 const selectedWorker=sel&&'worker' in sel?sel.worker:undefined
 const house=<House compact={page===0} data={d} manage={id=>{const m=team.find(p=>p.id===id);if(m)select({worker:m});else go(5)}}/>
 return <div className="ops">
 {mobile&&<button aria-label="Close menu" className="shade" onClick={()=>drawer(false)}/>}
 <aside className={mobile?'rail shown':'rail'}><Brand/><nav>
 {pages.map((name,i)=>{const Icon=icons[i];return <div key={name}>{[0,4,8].includes(i)&&<small>{i===0?'Operations':i===4?'Management':'Workspace'}</small>}<button onClick={()=>go(i)} className={page===i?'chosen':''} aria-current={page===i?'page':undefined}><Icon size={19}/>{name}{i===6&&!!unread.length&&<em>{unread.length}</em>}</button></div>})}</nav>
 <div className="foot"><div className="profile"><Avatar name={owner?.name||'Owner'}/><span><b>{owner?.name||'Owner'}</b><small>Administrator</small></span><button title="Sign out" aria-label="Sign out" onClick={logout}><LogOut size={17}/></button></div></div></aside>
 <main className="workspace">
 <div className="toolbar"><button className="mobile" aria-label="Open menu" onClick={()=>drawer(true)}><Menu/></button><label className="find"><Search size={18}/><input ref={search} aria-label="Search repairs" placeholder="Search reports, locations, technicians…" value={q} onChange={e=>{query(e.target.value);if(page!==1){by('all');setPage(1);location.hash='repairs'}}}/>{q?<button aria-label="Clear search" onClick={()=>query('')}><X size={17}/></button>:<kbd>Ctrl K</kbd>}</label>
 <div className="tools"><span className={'connected '+(problem?'bad':'')}><i/>{problem?'Offline':local?'Local demo':'Connected'}</span><button aria-label="Refresh" title={'Updated '+last+' PKT'} onClick={load}><RefreshCw className={loading?'spinning':''} size={18}/></button><button aria-label="Alerts" className="notify" onClick={()=>go(6)}><Bell size={20}/>{!!unread.length&&<i/>}</button><button aria-label="Account" onClick={()=>go(8)}><Avatar name={owner?.name||'Owner'}/></button></div></div>
 <div className="inner" key={page}>
 <div className="pageTitle"><div><small className="eyebrow"><MapPin size={14}/>Karachi · Pakistan</small><h1>{page===0?'Operations overview':pages[page]}</h1></div>
 {page===4?<button className="primary" onClick={()=>select({person:undefined})}><Plus size={17}/>Add technician</button>:<div className="today"><Clock3 size={15}/>Updated {last} PKT</div>}</div>
 {problem&&<p className="bad" role="alert">{problem}</p>}
 {page===0&&<><div className="metrics">{metrics.map(({name,n,icon:Icon,key,color},i)=><button key={name} className={'panel metric '+color} onClick={()=>go(1,key)}><span><i><Icon size={19}/></i>{name}</span><b>{n}</b><svg viewBox="0 0 122 48" aria-hidden="true">{[0,1,2,3].map(j=><path key={j} d={'M-3 '+(30+j*5)+' Q28 '+(3+j*6+i*4)+' 54 '+(23+j*6)+' T137 '+(2+j*6)} stroke="currentColor" strokeWidth="1.6" opacity={.6-j*.115} fill="none"/>)}</svg></button>)}</div>
 <div className="split"><CityMap data={d} open={open} site={site}/>{queue}</div><div className="split"><section className="panel"><header><h2>Recent reports</h2><button className="link" onClick={()=>go(1)}>View repairs <ArrowUpRight/></button></header>{repairs(tickets.slice(0,4))}</section>{house}</div></>}
 {page===1&&<section className="panel"><header><h2>Reports <em>{rows.length}</em></h2><select aria-label="Status filter" value={filter} onChange={e=>by(e.target.value)}>{Object.entries({all:'All statuses',open:'Open reports',attention:'Needs attention',active:'In progress',...statuses}).map(([v,name])=><option key={v} value={v}>{name}</option>)}</select></header>{repairs(rows)}</section>}
 {page===2&&<><CityMap large data={d} open={open} site={site}/><section className="panel"><header><h2>Open reports</h2></header>{repairs(tickets.filter(t=>!['rejected','verified'].includes(t.status)))}</section></>}
 {page===3&&<div className="cards">{d.points.map(p=><button className="panel pointCard" key={p.id} onClick={()=>site(p)}><span className="pair"><Droplets/><QrCode/></span><h2>{p.name}</h2><p>{p.id} · {p.lat}, {p.lng}</p><span className="link">View QR & reports <ArrowRight/></span></button>)}</div>}
 {page===5&&house}
 {[4,5].includes(page)&&<section className="panel"><header><h2>{page===5?'Automatic dispatch':'Field team'}</h2><small>{team.filter(m=>m.available).length} available</small></header>
 {!team.length&&<Empty text="No technicians registered" detail="Open Technicians to add an existing user."/>}
 {team.filter(p=>page===4||p.active).map(p=>{const t=tickets.find(t=>t.tech===p.id&&['assigned','on_site','proof_review'].includes(t.status));return <div className="teamrow" key={p.id}><Avatar name={p.name}/><span><b>{p.name}</b><small>{p.active?p.available?'Available':'On assignment':'Disabled'} {page===4&&p.phone}</small></span>{t&&<button className="link" onClick={()=>open(t.id)}>{short(t.id)} · {statuses[t.status]}</button>}<button className={'line '+(p.worker?'enabled':'')} onClick={()=>page===4?select({person:p}):select({worker:p})}>{page===4?'Edit':p.worker?'Worker on':'Enable'}</button></div>})}</section>}
 {page===5&&<section className="panel"><header><h2>Shared queue</h2></header>{repairs(focus.filter(t=>t.status==='ready'))}</section>}
 {page===6&&<section className="panel"><header><h2>Activity <em>{unread.length} unacknowledged</em></h2></header>{!d.alerts.length&&<Empty text="No alerts yet"/>}{d.alerts.map(a=><div className="teamrow" key={a.id}><Bell size={17}/><span><b>{title(a.kind)} · {age(a.created)}</b><small>{a.text}</small>{a.reply&&<small>Reply · {a.reply}</small>}</span><button className="link" onClick={()=>open(a.ticketId)}>Ticket <ArrowUpRight/></button>{!a.reply&&<button className="line" onClick={()=>select({alertId:a.id})}>Reply</button>}</div>)}</section>}
 {page===7&&<><div className="cards">{[['Median repair',duration(d.stats.medianMinutes)],['Average repair',duration(d.stats.averageMinutes)],['Reopened',d.stats.reopened]].map(([n,v])=><div key={n} className="panel pointCard"><p>{n}</p><h1>{v}</h1></div>)}</div><section className="panel"><header><h2>Fault frequency</h2><small>Reports · median repair</small></header>{!d.stats.byFault.length&&<Empty text="No classified reports yet"/>}{d.stats.byFault.map(f=><div key={f.fault} className="bar"><span>{faults[f.fault]}</span><progress max={Math.max(...d.stats.byFault.map(x=>x.count))} value={f.count}/><b>{f.count} · {duration(f.medianMinutes)}</b></div>)}</section><p>Repair time runs from receipt to accepted evidence for verified tickets only.</p></>}
 {page===8&&<section className="panel"><header><h2>Workspace settings</h2><ShieldCheck/></header><div className="settings"><h3>{owner?.name} · Sole administrator</h3>{!local&&<button className="line" onClick={subscribe}>Manage browser alerts</button>}<label>Refresh interval<select value={period} onChange={e=>{rate(+e.target.value);localStorage.setItem('pa-period',e.target.value)}}><option value="30">30 seconds</option><option value="60">1 minute</option></select></label><dl>{Object.entries({backend:d.health.mode,voice:ready?'Connected':'Disconnected',pending:d.health.jobs.pending,failed:d.health.jobs.failed,...d.health.configuration}).map(([k,v])=><div key={k}><dt>{title(k.replace(/([A-Z])/g,' $1').toLowerCase())}</dt><dd>{String(v).replaceAll('_',' ')}</dd></div>)}</dl>{!ready&&<button className="line" onClick={()=>retry(x=>x+1)}>Reconnect calls</button>} <button className="line" onClick={logout}>Sign out</button></div></section>}
 </div></main>
 {sel&&<Panel close={()=>select(undefined)} name={'id' in sel?'Repair record':'point' in sel?'Water point':'worker' in sel?'AI worker':'alertId' in sel?'Alert reply':'Technician'}>
 {'id' in sel?<JobInfo id={sel.id} data={d} change={change} dial={dial}/>: 'point' in sel?<PointInfo p={sel.point} data={d} open={open}/>: 'person' in sel?<MemberInfo person={sel.person} change={change}/>: 'alertId' in sel?<form onSubmit={e=>{e.preventDefault();void change('alerts/'+sel.alertId+'/reply',{text:new FormData(e.currentTarget).get('text')},'Reply saved')}}><p>{d.alerts.find(a=>a.id===sel.alertId)?.text}</p><label>Reply<textarea name="text" required maxLength={350}/></label><button className="primary">Acknowledge</button></form>:null}
 {selectedWorker&&<><h1>{selectedWorker.name}</h1><p>{selectedWorker.worker?'Disable automatic dispatch for this technician? Their current ticket stays assigned.':'Enable automatic dispatch? This technician can immediately receive the next eligible report from the shared queue.'}</p><button className="primary" onClick={()=>change('workers/'+selectedWorker.id,{enabled:!selectedWorker.worker},'Worker settings updated')}>{selectedWorker.worker?'Disable worker':'Enable worker'}</button></>}
 {msg&&<p role="status" className="inlineMsg">{msg}</p>}
 {call&&<CallControl call={call} client={socket.current} mute={mute} set={muted}/>}
 </Panel>}
 {msg&&!sel&&<div role="status" className="toast">{msg}</div>}
 {call&&!sel&&<CallControl call={call} client={socket.current} mute={mute} set={muted}/>}
 </div>
}
function CallControl({call,client,mute,set}:{call:CallEvent;client:StaffCalls|null;mute:boolean;set:(m:boolean)=>void}){
 return <div className="calling"><b>{title(call.type)} · {short(call.ticketId||'')}</b>{call.type==='incoming'&&<button className="answer" aria-label="Accept" onClick={()=>client?.accept(call.id!)}><Phone/></button>}{call.type==='connected'&&<button aria-label="Mute" onClick={()=>{if(client)client.muted=!mute;set(!mute)}}>{mute?<MicOff/>:<Mic/>}</button>}<button aria-label="Hang up" onClick={()=>client?.end(call.id!)}><PhoneOff/></button></div>
}
