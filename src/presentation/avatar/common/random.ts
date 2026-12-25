import type {Correction,Groups,Random,Recipe,TraitsOf} from './types.ts'
export const clamp=(x:number,l=-1,h=1)=>Math.max(l,Math.min(h,x))
export function stream(seed:string|number,name:string,revision=0):Random{
  let s=2166136261
  for(const c of JSON.stringify([String(seed),name,revision]))
    s=Math.imul(s^c.codePointAt(0)!,16777619)
  return ()=>{
    s=(s+0x6D2B79F5)|0
    let t=Math.imul(s^(s>>>15),1|s)
    t^=t+Math.imul(t^(t>>>7),61|t)
    return ((t^(t>>>14))>>>0)/4294967296
  }
}
export function sampleGroups<G extends Groups>(groups:G,seed:string|number,revisions:Record<string,number>={}):TraitsOf<G>{
  const p:Record<string,number>={}
  for(const [key,fields] of Object.entries(groups)){
    const r=stream(seed,key,revisions[key])
    for(const k of fields.split(' ')) p[k]=(r()+r()-1)
  }
  return p as TraitsOf<G>
}

// Turn a form control into one of several distinct shapes, three by default.
export const formOf=(value:number,count=3)=>count===3?(value<-1/3?0:value>1/3?2:1):
  Math.min(count-1,Math.floor((value+1)/2*count))

// Apply overrides and widen the seeded values. Form keys use a scale that makes three or four forms about equally likely.
export function traits<P extends Record<string,number>>(base:P,overrides:NonNullable<Recipe["overrides"]>,forms:string[]){
  const p:Record<string,number>={},corrections:Correction[]=[]
  for(const [key,value] of Object.entries(base)){
    const target=overrides[key]??value*(forms.includes(key)?1.816:1.7)
    if(typeof target!=='number'||!Number.isFinite(target))throw Error('Invalid parameter')
    p[key]=clamp(target)
    if(p[key]!==target)corrections.push([key,target,p[key]])
  }
  return {p:p as P,corrections}
}
