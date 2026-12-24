import type {Data} from './data'
export function populate(canvas:HTMLCanvasElement,workers:Data['roster']['workers'],pick:(id:string)=>void,onFailure:()=>void):()=>void
