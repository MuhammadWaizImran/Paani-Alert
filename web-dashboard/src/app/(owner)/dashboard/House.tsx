import {Bot,ArrowUpRight} from 'lucide-react'
import {Data} from './data'

export default function House({data,manage}:{data:Data,manage:(id?:string)=>void}) {
 const list=data.roster.workers
 return <section className="panel house"><header><h2>Worker house</h2><button className="link" onClick={()=>manage()}>Manage <ArrowUpRight size={15}/></button></header>
 <div className="office"><div className="window"><div/></div><div className="clock"/><div className="pipework"/><div className="rack"><i/><i/><i/></div>
 <div className="people">{list.map((w,i)=><button key={w.techId} title={w.name+' · '+w.state} aria-label={w.name+' worker'} onClick={()=>manage(w.techId)} style={{'--suit':['#176bea','#047d84','#774ed8','#b85c1d'][i%4],'--delay':-i*.57+'s'} as React.CSSProperties}>
 <svg width="82" height="86" viewBox="0 0 88 94" aria-hidden="true"><ellipse cx="44" cy="82" rx="35" ry="7" fill="#234b7e" opacity=".17"/><path d="M26 70V47Q26 32 43 32T61 47V70Z" fill="var(--suit)"/><path d="M34 47l9 10 10-10" fill="none" stroke="#afedff" strokeWidth="4"/><g className="head"><rect x="19" y="14" width="50" height="33" rx="15" fill="#fff" stroke="#abc8e0"/><rect x="25" y="21" width="38" height="21" rx="10" fill="#102d50"/><g fill="#57eeef" className="eyes"><rect x="34" y="27" width="5" height="9" rx="2"/><rect x="49" y="27" width="5" height="9" rx="2"/></g><path d="M22 18q1-16 22-16t22 16" fill="var(--suit)"/><rect x="17" y="15" width="54" height="5" fill="var(--suit)" rx="2"/><path d="M44 4l-4 6a4 4 0 1 0 8 0Z" fill="white"/></g><path d="M4 71h80v6H4zM11 76h6v9h-6zM71 76h6v9h-6z" fill="#366491"/><path d="M21 51h46l-3 20H24Z" fill="#1d3a62"/><circle r="3" fill="#57e5e7" cx="44" cy="61"/></svg><span>{w.name}</span></button>)}</div>
 {!list.length&&<button className="addbot" onClick={()=>manage()}><Bot size={19}/> Enable a worker</button>}</div>
 <footer><b>{list.length} enabled</b><span>{data.roster.waiting} jobs waiting</span></footer></section>
}
