import {redirect,notFound} from 'next/navigation'
const routes:Record<string,string>={overview:'overview',repairs:'repairs',map:'map',points:'water-points',team:'technicians',workers:'ai-workers',alerts:'alerts',insights:'insights',settings:'settings'}
export default async function Legacy({params}:{params:Promise<{route:string[]}>}){
  const {route}=await params
  if(!Object.hasOwn(routes,route[0]))notFound()
  redirect('/dashboard#'+routes[route[0]])
}
