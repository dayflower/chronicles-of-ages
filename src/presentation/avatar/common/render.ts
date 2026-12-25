import type {Figure} from './types.ts'
import {debugSvg,type DebugOptions} from './debug.ts'
import {data} from './geometry.ts'

type Part='Hair'|'FacialHair'|'Clothing'|'Visor'|'Sensors'|'Armor'|'Crest'|'Mane'|'Hilt'|'Wrap'|'Flow'|'Motes'
type RenderOptions={color?:string,direction?:'left'|'right',debug?:DebugOptions}&Partial<Record<`show${Part}`,boolean>>
export function renderAvatar(a:Figure,{color='#292d34',direction='left',showHair=true,showFacialHair=true,showClothing=true,showVisor=true,showSensors=true,showArmor=true,showCrest=true,showMane=true,showHilt=true,showWrap=true,showFlow=true,showMotes=true,debug}:RenderOptions={}){
  if(!/^#(?:[a-f0-9]{3}|[a-f0-9]{6})$/i.test(color)) throw Error('Invalid color')
  const visible:Record<string,boolean>={body:true,hair:showHair,facialHair:showFacialHair,clothing:showClothing,visor:showVisor,sensors:showSensors,armor:showArmor,crest:showCrest,mane:showMane,shards:true,hilt:showHilt,wrap:showWrap,flow:showFlow,motes:showMotes}
  const paths=a.paths.filter(path=>visible[path.name])
  const colors:Record<string,string>={hair:'#5285ac',facialHair:'#c98444',clothing:'#669a91',visor:'#5285ac',sensors:'#c98444',armor:'#669a91',crest:'#c98444',mane:'#5285ac',shards:'#5285ac',hilt:'#c98444',wrap:'#669a91',flow:'#5285ac',motes:'#c98444',body:color}
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><g fill="${color}" transform="${direction==='right'?'translate(256 0) scale(-1 1)':'translate(0 0)'}">${paths.map(path=>`<path${debug?.layers?` fill="${colors[path.name]}"`:``}${path.holes?' fill-rule="evenodd"':''} d="${data(path)}"/>`).join('')}${debug?debugSvg(a,paths,debug,direction==='right'):''}</g></svg>`
}
