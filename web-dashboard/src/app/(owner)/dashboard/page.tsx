import {redirect} from 'next/navigation'
import {isOwner,session,voice,local} from '@/server'
import Console from './Console'
export const metadata={title:'Operations · Paani Alert',robots:{index:false,follow:false}}
export default async function Dashboard(){
 const authorized=await isOwner(await session()).catch(()=>false)
 if(!authorized)redirect('/login')
 return <Console apiOrigin={voice} local={local}/>
}
