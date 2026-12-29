import type {Analysis,Item} from "./types";
export interface Saved {
  id:string;title:string;at:number;analysis:Analysis;items:Item[];
  brief?:string;qtext?:string;briefDirty?:boolean;qDirty?:boolean;
  done?:Record<string,boolean>;tab?:"lanes"|"brief"|"checklist"|"questions";
}
export const KEY="briefready.saved.v1";
export const ACTIVE="briefready.active.v1";
export function parseSaved(raw:string|null):Saved[] {
  try {
    const arr:unknown=JSON.parse(raw??"[]");
    if(!Array.isArray(arr))return [];
    return arr.filter((s):s is Saved=>!!s&&typeof s.id==="string"&&typeof s.title==="string"&&typeof s.at==="number"&&
      typeof s.analysis?.text==="string"&&typeof s.analysis?.typeName==="string"&&
      Array.isArray(s.analysis?.items)&&Array.isArray(s.analysis?.slots)&&!!s.analysis?.stats&&Array.isArray(s.items)&&
      s.items.every((i:Item)=>i&&typeof i.id==="string"&&typeof i.text==="string"&&["CONFIRMED","UNCLEAR","MISSING"].includes(i.status))
    ).slice(0,12);
  } catch {return [];}
}
export function loadSaved():Saved[] { try{return parseSaved(localStorage.getItem(KEY));}catch{return [];} }
export function storeSaved(xs:Saved[]):boolean {
  try{localStorage.setItem(KEY,JSON.stringify(xs.slice(0,12)));return true;}catch{return false;}
}
export function activeId():string|null {try{return localStorage.getItem(ACTIVE);}catch{return null;}}
export function setActive(id:string|null) {try{if(id)localStorage.setItem(ACTIVE,id);else localStorage.removeItem(ACTIVE);}catch{/* private mode */}}
