"use client";
import {useEffect,useRef,useState} from "react";
import Scenes from "./scenes";
import maplibregl from "maplibre-gl";
export default function Home(){
 const el=useRef<HTMLDivElement>(null), map=useRef<maplibregl.Map|null>(null);
 const [status,setStatus]=useState("Connecting to spatial database…"),[point,setPoint]=useState("Select a point on the map"),[tilt,setTilt]=useState(false),[show,setShow]=useState(true);
 useEffect(()=>{
  if(!el.current)return;
  const m=new maplibregl.Map({container:el.current,style:"https://demotiles.maplibre.org/style.json",center:[73.8567,18.5204],zoom:11});
  map.current=m;m.addControl(new maplibregl.NavigationControl(),"top-right");
  let active=true;let request:AbortController|undefined;
  m.on("load",async()=>{
   try{const r=await fetch("/api/areas");if(!r.ok)throw Error();const areas=await r.json();if(!active)return;
    m.addSource("areas",{type:"geojson",data:{type:"FeatureCollection",features:areas.map((a:{id:string;name:string;geometry:GeoJSON.Polygon})=>({type:"Feature",properties:{id:a.id,name:a.name},geometry:a.geometry}))}});
    m.addLayer({id:"pilot",type:"fill",source:"areas",paint:{"fill-color":"#14b8a6","fill-opacity":0.13}});
    m.addLayer({id:"outline",type:"line",source:"areas",paint:{"line-color":"#14b8a6","line-width":2}});
    setStatus("PostGIS connected");
   }catch{if(active)setStatus("Spatial database unavailable");}
  });
  m.on("click",async e=>{request?.abort();request=new AbortController();const controller=request;const {lat,lng}=e.lngLat;setPoint("Inspecting…");
   try{const r=await fetch("/api/inspect?"+new URLSearchParams({lat:String(lat),lon:String(lng)}),{signal:controller.signal});if(!r.ok)throw Error();const d=await r.json();if(active&&!controller.signal.aborted)setPoint(lat.toFixed(5)+", "+lng.toFixed(5)+" · "+(d.area_id?"Inside pilot area":"Outside pilot area")+" · No observations");}catch{if(active&&!controller.signal.aborted)setPoint("Inspection unavailable");}
  });
  return()=>{active=false;request?.abort();m.remove();map.current=null;};
 },[]);
 useEffect(()=>{map.current?.easeTo({pitch:tilt?55:0,bearing:tilt?-20:0});},[tilt]);
 useEffect(()=>{for(const id of ["pilot","outline"]){if(map.current?.getLayer(id))map.current.setLayoutProperty(id,"visibility",show?"visible":"none");}},[show,status]);
 return <main><header><strong>◈ TerraMind AI</strong><span>EARTH OBSERVATION / PUNE</span></header><section className="workspace"><aside><p className="eyebrow">MISSION CONTROL</p><h1>Pune Explorer</h1><p>Spatial intelligence research pilot</p><div className="status">{status}</div><h2>Layers</h2><label><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/> Pilot bounding box</label><p className="note">Approximate study area, not an official municipal boundary.</p><button onClick={()=>setTilt(!tilt)}>{tilt?"Return to 2D":"Tilt map"}</button><button onClick={()=>map.current?.flyTo({center:[73.8567,18.5204],zoom:11})}>Reset Pune view</button><h2>Point inspector</h2><p aria-live="polite">{point}</p><Scenes/><h2>Data readiness</h2><p className="note">Satellite observations and ML predictions are not yet available.</p></aside><div className="mapwrap"><div ref={el} className="map" aria-label="Interactive map of Pune"/><div className="maptag">PUNE · RESEARCH DEMO</div></div></section></main>
}
