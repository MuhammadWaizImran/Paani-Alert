'use client'
import {useState,type FormEvent} from 'react'
import {LockKeyhole,ArrowRight,ArrowLeft} from 'lucide-react'
import Brand from '../Brand'
export default function SignIn({local}:{local:boolean}){
 const [error,setError]=useState(''),[busy,setBusy]=useState(false)
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  const body=Object.fromEntries(new FormData(e.currentTarget))
  setBusy(true);setError('')
  try{
   const r=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
   if(r.ok){location.replace('/dashboard');return}
   setError((await r.json()).message)
  }catch{setError('Connection failed. Please try again.')}
  setBusy(false)
 }
 return <main className="access"><section className="loginCard"><Brand/><div className="locker"><LockKeyhole/></div>
 <h1>Owner access</h1><p>Sign in to manage Paani Alert repairs and your field team.</p>
 <form onSubmit={submit}>
 {local?<><label>One-time access code<input name="code" type="password" required autoComplete="one-time-code" placeholder="Enter your private code"/></label>
 <small>Run <code>npm run owner:code</code> in the project root. Your code expires in 10 minutes.</small></>:<>
 <label>Email<input required type="email" name="email" autoComplete="email"/></label>
 <label>Password<input required type="password" name="password" autoComplete="current-password"/></label></>}
 {error&&<p role="alert" className="error">{error}</p>}
 <button className="primary" disabled={busy}>{busy?'Checking…':'Open dashboard'} <ArrowRight size={18}/></button></form>
 <a href="/" className="back"><ArrowLeft size={16}/> Back to home</a></section></main>
}
