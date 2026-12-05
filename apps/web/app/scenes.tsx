"use client";
import {useState} from "react";
type Scene={id:string;datetime:string|null;cloud_cover:number|null};
export default function Scenes(){
 const [start,setStart]=useState("2025-01-01"),[end,setEnd]=useState("2025-01-31"),[items,setItems]=useState<Scene[]>([]),[status,setStatus]=useState("Choose dates to discover real satellite scenes."),[busy,setBusy]=useState(false);
 async function search(){setBusy(true);setItems([]);setStatus("Searching Copernicus…");try{const r=await fetch("/api/scenes?"+new URLSearchParams({start,end}));if(!r.ok)throw Error();const d=await r.json();setItems(d.scenes);setStatus(d.scenes.length+" scenes returned (catalogue metadata only)");}catch{setStatus("Catalogue unavailable or invalid dates. Try again.");}finally{setBusy(false);}}
 return <section><h2>Satellite catalogue</h2><label>From <input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><label>To <input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label><button disabled={busy||!start||!end||start>end} onClick={search}>Search Sentinel-2</button><p aria-live="polite">{status}</p><ul style={{paddingLeft:16,overflowWrap:"anywhere"}}>{items.map(s=><li key={s.id}><small>{s.id}</small><p>{s.datetime??"Date unknown"} · Cloud: {s.cloud_cover==null?"Unknown":s.cloud_cover+"%"}</p></li>)}</ul><p className="note">Source: Copernicus Data Space. Scene-wide cloud estimate; no imagery or ML prediction is displayed.</p></section>;
}
