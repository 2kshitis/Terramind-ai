"use client";
import {useEffect,useRef,useState} from "react";
import Scenes from "./scenes";
import Analysis,{Mode,Result} from "./analysis";
import maplibregl from "maplibre-gl";
export default function Home(){
 const el=useRef<HTMLDivElement>(null), map=useRef<maplibregl.Map|null>(null);
 const [status,setStatus]=useState("Connecting to spatial database…"),[point,setPoint]=useState("Select a point on the map"),[tilt,setTilt]=useState(false),[show,setShow]=useState(true);
 const [raster,setRaster]=useState("No raster loaded");
 const [result,setResult]=useState<Result|null>(null),[mode,setMode]=useState<Mode>("ndvi"),[loaded,setLoaded]=useState(false);
 useEffect(()=>{
  if(!el.current)return;
  const m=new maplibregl.Map({container:el.current,style:"https://demotiles.maplibre.org/style.json",center:[73.8567,18.5204],zoom:11});
  map.current=m;m.addControl(new maplibregl.NavigationControl(),"top-right");
  let active=true;let request:AbortController|undefined;
  m.on("load",async()=>{
   m.addSource("terrain-dem",{type:"raster-dem",tiles:["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],tileSize:256,encoding:"terrarium",maxzoom:15,attribution:"Mapzen / AWS Open Data terrain"});
   m.addSource("samples",{type:"geojson",data:{type:"FeatureCollection",features:[]}});
   m.addLayer({id:"samples",type:"circle",source:"samples",paint:{"circle-radius":6,"circle-color":"#14b8a6","circle-stroke-color":"#fff","circle-stroke-width":1}});setLoaded(true);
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
 useEffect(()=>{if(loaded&&map.current){map.current.setTerrain(tilt?{source:"terrain-dem",exaggeration:1}:null);map.current.easeTo({pitch:tilt?55:0,bearing:tilt?-20:0});}},[tilt,loaded]);
 useEffect(()=>{const m=map.current;if(!loaded||!m||!result)return;const features=result.geojson.features.filter(f=>f.properties?.[mode]!=null);(m.getSource("samples") as maplibregl.GeoJSONSource).setData({type:"FeatureCollection",features});const palette:maplibregl.ExpressionSpecification=mode==="ndvi"?["interpolate",["linear"],["get","ndvi"],-1,"#d97706",0,"#eab308",1,"#16a34a"]:mode==="lst_c"?["interpolate",["linear"],["get","lst_c"],10,"#2563eb",30,"#facc15",50,"#dc2626"]:mode==="flood_candidate"?["case",["==",["get","flood_candidate"],true],"#2563eb","#64748b"]:["match",["get","prediction"],"vegetation","#16a34a","built","#ea580c","water","#2563eb","#a3a3a3"];m.setPaintProperty("samples","circle-color",palette);},[loaded,result,mode]);
 useEffect(()=>{for(const id of ["pilot","outline"]){if(map.current?.getLayer(id))map.current.setLayoutProperty(id,"visibility",show?"visible":"none");}},[show,status]);
 async function loadRaster(){const m=map.current;if(!m||!loaded)return;try{const r=await fetch("/api/products");const d=await r.json();if(!d.available)throw Error("No product ingested");const [w,s,e,n]=d.bbox;if(m.getLayer("ndvi-raster"))m.removeLayer("ndvi-raster");if(m.getSource("ndvi-image"))m.removeSource("ndvi-image");m.addSource("ndvi-image",{type:"image",url:"/api/products/ndvi",coordinates:[[w,n],[e,n],[e,s],[w,s]]});m.addLayer({id:"ndvi-raster",type:"raster",source:"ndvi-image",paint:{"raster-opacity":0.8}},"samples");setRaster(d.source+" · "+d.date+" · "+d.scene);}catch(e){setRaster(e instanceof Error?e.message:"Raster unavailable");}}
 return <main><header><strong>◈ TerraMind AI</strong><span>EARTH OBSERVATION / PUNE</span></header><section className="workspace"><aside><p className="eyebrow">MISSION CONTROL</p><h1>Pune Explorer</h1><p>Spatial intelligence research pilot</p><div className="status">{status}</div><h2>Layers</h2><label><input type="checkbox" checked={show} onChange={e=>setShow(e.target.checked)}/> Pilot bounding box</label><p className="note">Approximate study area, not an official municipal boundary.</p><button onClick={()=>setTilt(!tilt)}>{tilt?"Return to 2D":"Enable 3D terrain"}</button><button onClick={()=>map.current?.flyTo({center:[73.8567,18.5204],zoom:11})}>Reset Pune view</button><h2>Point inspector</h2><p aria-live="polite">{point}</p><h2>Continuous NDVI raster</h2><button onClick={loadRaster}>Load ingested raster</button><p className="note">{raster}</p><Analysis onResult={r=>{setResult(r);setMode("ndvi");}} onMode={setMode}/><Scenes/></aside><div className="mapwrap"><div ref={el} className="map" aria-label="Interactive map of Pune"/><div className="maptag">PUNE · RESEARCH DEMO</div></div></section></main>
}

