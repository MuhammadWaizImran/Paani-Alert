import {redirect} from 'next/navigation'
import {isOwner,session,local} from '@/server'
import SignIn from './SignIn'
export const metadata={title:'Owner access · Paani Alert',robots:{index:false,follow:false}}
export default async function Login(){
 if(await isOwner(await session()).catch(()=>false))redirect('/dashboard')
 return <SignIn local={local}/>
}
