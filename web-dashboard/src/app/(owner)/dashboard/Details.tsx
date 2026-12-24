import {useEffect,useRef,useState,type ReactNode,type FormEvent} from 'react'
import {Phone,MapPin,X,Sparkles,Download,Clock3,Camera,ChevronRight} from 'lucide-react'
import {api,Data,Change,Job,RecordDetail,Person,Site,short,place,tech,date,faults,statuses,title,badge} from './data'

export function Panel({children,close,name}:{children:ReactNode;close:()=>void;name:string}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const el=ref.current!;el.showModal();return()=>el.close()},[])
 return <dialog className="sheet" ref={ref} aria-label={name} onCancel={close} onClick={e=>{if(e.target===ref.current)close()}}><section><header><b>{name}</b><button aria-label="Close panel" onClick={close}><X/></button></header><div className="detail">{children}</div></section></dialog>
}
export function PointInfo({data,p,open}:{data:Data;p:Site;open:(id:string)=>void}){
 const src='/api/points/'+p.id+'/qr'
 return <><h1>{p.name}</h1><p>{p.id} · {p.lat}, {p.lng}</p><div className="qr"><img src={src} alt={'QR code for '+p.name} width="200" height="200"/><a className="line" download={p.id+'.png'} href={src}><Download size={16}/> Download QR</a></div><h3>Reports at this point</h3>
 {!data.tickets.some(t=>t.point===p.id)&&<p>No reports yet.</p>}{data.tickets.filter(t=>t.point===p.id).map(t=><button key={t.id} className="row" onClick={()=>open(t.id)}>{faults[t.fault]} · {short(t.id)}<ChevronRight/></button>)}</>
}
export function MemberInfo({person,change}:{person?:Person;change:Change}){
 const [busy,set]=useState(false)
 async function save(e:FormEvent<HTMLFormElement>){
 e.preventDefault()
 const f=new FormData(e.currentTarget),active=f.has('active')
 set(true)
 await change('members',{id:person?.id||String(f.get('id')).trim(),name:String(f.get('name')).trim(),phone:f.get('phone')||null,active,role:'tech',worker:active&&!!person?.worker},person?'Technician updated':'Technician added')
 set(false)
 }
 return <form onSubmit={save}><h1>{person?.name||'Add technician'}</h1>{!person&&<label>Registered account ID<input required name="id" placeholder="Supabase user UUID"/><small>Use an existing, registered account.</small></label>}<label>Full name<input name="name" required maxLength={80} defaultValue={person?.name}/></label><label>Phone<input name="phone" type="tel" pattern="[+]?[0-9]{7,15}" defaultValue={person?.phone||''}/></label><label className="check"><input type="checkbox" name="active" defaultChecked={person?.active??true}/>Active technician</label><button className="primary" disabled={busy}>Save technician</button></form>
}
export function JobInfo({id,data,change,dial}:{id:string;data:Data;change:Change;dial:(id:string)=>void}){
 const [r,record]=useState<RecordDetail>(),[error,fail]=useState(''),[busy,set]=useState(false),[zoom,enlarge]=useState('')
 const [action,choose]=useState('')
 const current=data.tickets.find(x=>x.id===id)
 const path='reports/'+id
 useEffect(()=>{let active=true;api<RecordDetail>(path).then(v=>{if(active){record(v);fail('');choose('')}}).catch(e=>active&&fail(e.message));return()=>{active=false}},[id,current?.version])
 if(error||!r)return <p>{error||'Opening repair record…'}</p>
 const t=r,person=tech(data,t),available=data.members.filter(m=>m.available)
 const review=t.status==='review',proof=t.status==='proof_review',assigned=t.status==='assigned',onSite=t.status==='on_site'
 const options=review?['triage']:proof?['verify']:t.status==='ready'?['assign']:assigned?['confirm-arrival','reassign']:onSite?[...(t.misses>=3&&!t.deadline?['extend-deadline']:[]),'reassign']:[]
 const op=options.includes(action)?action:options[0]
 const ai=[...t.history].reverse().find(h=>h.detail?.source==='gemini'&&h.detail.round===t.round)
 const latest=data.focus.items.find(x=>x.ticketId===id)
 async function submit(e:FormEvent<HTMLFormElement>){
 e.preventDefault()
 const f=Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>
 const intervention={expectedVersion:t.version,expectedTech:t.tech,reason:f.reason}
 let payload:object=intervention
 if(op==='triage')payload={...f,priority:+f.priority,minutes:+f.minutes}
 if(op==='assign')payload={tech:f.tech,minutes:+f.minutes}
 if(op==='reassign')payload={...intervention,tech:f.tech,minutes:+f.minutes}
 if(op==='verify')payload={approved:f.decision==='accept',reason:f.reason,expectedVersion:t.version}
 if(op==='extend-deadline')payload={...intervention,extraMinutes:+f.extraMinutes}
 if(['verify','confirm-arrival','reassign'].includes(op)&&!confirm('Confirm this update to '+short(id)+'?'))return
 set(true);await change(path+'/'+op,payload,'Repair record updated');set(false)
 }
 return <><div className="pair"><small>{short(id)}</small><span className={'status '+badge(t)}>{t.escalated?'Escalated':statuses[t.status]}</span></div>
 <h1>{faults[t.fault]}</h1><p className="inline"><MapPin size={16}/>{place(data,t)} · {t.lat.toFixed(5)}, {t.lng.toFixed(5)} ±{Math.round(t.accuracy)} m</p>
 <dl><dt>Captured</dt><dd>{date(t.captured)}</dd><dt>Received</dt><dd>{date(t.created)}</dd><dt>Priority</dt><dd>{['','Routine','Urgent','Critical'][t.priority]}</dd><dt>Repair estimate</dt><dd>{t.minutes} min</dd>
 {person&&<><dt>Technician</dt><dd>{person.name} {person.phone}</dd><dt>Tracking</dt><dd>{title(t.locationState)} {t.lastGps&&'· '+date(t.lastGps)}</dd><dt>GPS reminders</dt><dd>{t.gpsWarnings} / 3</dd><dt>Missed deadlines</dt><dd>{t.misses}</dd><dt>Deadline</dt><dd>{date(t.deadline)}</dd></>}</dl>
 {person&&['assigned','on_site','proof_review'].includes(t.status)&&<button className="line" onClick={()=>dial(t.id)}><Phone size={15}/>Call {person.name}</button>}
 {latest?.lastReply&&<blockquote>{latest.lastReply.text}</blockquote>}
 {ai&&<div className="gem"><Sparkles size={17}/> Gemini suggestion<p>{String(ai.detail.reason)}</p></div>}
 <h3><Camera size={17}/> Repair evidence</h3><div className="photos">{t.evidence.map(photo=><button key={photo.id} onClick={()=>enlarge(zoom===photo.id?'':photo.id)} className={photo.id===zoom?'enlarge':''}><img loading="lazy" src={'/api/media/'+photo.id} alt={photo.kind+' repair'}/><small>{title(photo.kind)} · Round {photo.round} · {date(photo.created)}</small></button>)}</div>
 {!t.evidence.length&&<p>No images attached.</p>}
 {op&&<form key={t.version+'-'+op} onSubmit={submit}><h3>Next action</h3>{options.length>1&&<select aria-label="Action" value={op} onChange={e=>choose(e.target.value)}>{options.map(x=><option key={x} value={x}>{title(x.replace('-',' '))}</option>)}</select>}
 {(review||proof)&&<label>Decision<select name="decision" required defaultValue=""><option disabled value="">Select a decision</option><option value="accept">{review?'Accept report':'Verify repair'}</option><option value="invalid">{proof?'Request rework':(t as Job&{retakes?:number}).retakes?'Decline second submission':'Request new photos'}</option></select></label>}
 {review&&<><label>Visible fault<select name="fault" defaultValue={t.fault}>{Object.entries(faults).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label><label>Priority<select name="priority" defaultValue={t.priority}><option value="1">Routine</option><option value="2">Urgent</option><option value="3">Critical</option></select></label></>}
 {['assign','reassign'].includes(op)&&<label>Available technician<select required name="tech" defaultValue=""><option disabled value="">{available.length?'Choose technician':'No available technician'}</option>{available.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
 {['assign','reassign','triage'].includes(op)&&<label>Estimated minutes<input type="number" name="minutes" required defaultValue={t.minutes} min={5} max={1440}/></label>}
 {op==='extend-deadline'&&<label>Extra minutes<input type="number" name="extraMinutes" min={5} max={90} defaultValue={30} required/></label>}
 {op!=='assign'&&<label>Reason<textarea name="reason" required maxLength={350}/></label>}
 <button className="primary" disabled={busy||current?.version!==t.version}>{busy?'Saving…':({'assign':'Assign technician','verify':'Submit decision','triage':'Save review','reassign':'Reassign technician','confirm-arrival':'Confirm arrival','extend-deadline':'Extend deadline'} as Record<string,string>)[op]}</button></form>}
 <h3><Clock3 size={17}/> Ticket history</h3><div className="timeline">{[...t.history].reverse().map((h,i)=><div key={i}><b>{title(h.action)}</b><small>{date(h.created)}</small><p>{String(h.detail?.reason||h.detail?.text||h.detail?.note||'')}</p></div>)}</div></>
}
