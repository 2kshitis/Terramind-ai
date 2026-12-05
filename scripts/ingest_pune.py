"""Download bounded Sentinel-2 COG windows via Earth Search; run with rasterio, numpy, pillow, httpx."""
import argparse
import csv
import json
from pathlib import Path
import numpy as np
import httpx
import rasterio
from rasterio.transform import from_bounds
from rasterio.warp import reproject, Resampling
from PIL import Image

BBOX = (73.7,18.4,74.0,18.7)
SIZE = 512

def window(asset, nearest=False):
    out=np.full((SIZE,SIZE),np.nan,dtype="float32")
    with rasterio.open(asset) as src:
        reproject(source=rasterio.band(src,1),destination=out,src_transform=src.transform,
                  src_crs=src.crs,src_nodata=src.nodata,dst_transform=from_bounds(*BBOX,SIZE,SIZE),
                  dst_crs="EPSG:4326",dst_nodata=np.nan,resampling=Resampling.nearest if nearest else Resampling.bilinear)
    return out

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--start",default="2021-01-01")
    p.add_argument("--end",default="2021-03-01")
    p.add_argument("--output",default="data")
    args=p.parse_args()
    r=httpx.post("https://earth-search.aws.element84.com/v1/search",json={"collections":["sentinel-2-l2a"],"bbox":BBOX,"datetime":f"{args.start}T00:00:00Z/{args.end}T23:59:59Z","limit":30},timeout=60)
    r.raise_for_status()
    scenes=sorted(r.json()["features"],key=lambda x:x["properties"].get("eo:cloud_cover",100))
    if not scenes: raise RuntimeError("No scenes returned")
    for scene in scenes:
        assets=scene["assets"]
        try:
            scl=window(assets["scl"]["href"],True)
            def reflectance(key):
                a=assets[key]; band=window(a["href"]); metadata=(a.get("raster:bands") or [{}])[0]
                return band*metadata.get("scale",.0001)+metadata.get("offset",0)
            red,nir,swir=[reflectance(k) for k in ("red","nir","swir16")]
            valid=np.isin(scl,[4,5,6,7]) & np.isfinite(red+nir+swir) & (red>=0)&(nir>=0)&(swir>=0)&(red<=1)&(nir<=1)&(swir<=1)&(red+nir>1e-6)
            if valid.mean()<.1: continue
            ndvi=np.divide(nir-red,nir+red,out=np.zeros_like(red),where=valid)
            break
        except (KeyError,rasterio.errors.RasterioError): continue
    else: raise RuntimeError("No accessible scene with sufficient QA coverage")
    output=Path(args.output);output.mkdir(parents=True,exist_ok=True)
    rgba=np.zeros((SIZE,SIZE,4),dtype=np.uint8)
    t=np.clip((ndvi+1)/2,0,1)
    rgba[:,:,0]=(255*(1-t)).astype("uint8");rgba[:,:,1]=(180*t+40).astype("uint8");rgba[:,:,2]=40;rgba[:,:,3]=valid*220
    Image.fromarray(rgba).save(output/"ndvi.png")
    ys,xs=np.where(valid); ids=np.random.default_rng(42).choice(len(ys),size=min(1500,len(ys)),replace=False)
    with (output/"samples.csv").open("w") as f:
        w=csv.writer(f);w.writerow(["lat","lon","valid","red","nir","swir"])
        for i in ids:
            y,x=ys[i],xs[i];w.writerow([BBOX[3]-(y+.5)*(BBOX[3]-BBOX[1])/SIZE,BBOX[0]+(x+.5)*(BBOX[2]-BBOX[0])/SIZE,1,float(red[y,x]),float(nir[y,x]),float(swir[y,x])])
    manifest={"source":"Copernicus Sentinel-2 L2A via Earth Search","scene":scene["id"],"date":scene["properties"]["datetime"],"bbox":BBOX,"valid_fraction":float(valid.mean()),"ndvi_mean":float(ndvi[valid].mean()),"resolution_note":"512x512 geographic resampling; not native resolution","assets":{k:assets[k]["href"] for k in ("red","nir","swir16","scl")}}
    (output/"manifest.json").write_text(json.dumps(manifest,indent=2))
    print(json.dumps(manifest,indent=2))
if __name__=="__main__": main()
