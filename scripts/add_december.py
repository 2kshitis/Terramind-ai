"""Append two dated optical observations to an existing historical atlas."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import tempfile

import numpy as np
from PIL import Image
import rasterio
from build_atlas import GRID, N, paint, read

SCENES = ("S2C_43QCA_20261219_0_L2A", "S2A_43QCA_20261221_0_L2A")


def render(folder, scene, cache):
    folder.mkdir()
    prefix = "https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/43/Q/CA/2026/12/"
    assets = {k: f"{prefix}{scene}/{scene_band}.tif" for k, scene_band in
              zip(["red", "green", "blue", "nir", "scl"], ["B04", "B03", "B02", "B08", "SCL"])}
    # Earth Search reports boa_offset_applied=true on both fixed COGs.
    red, green, blue, nir = [read(assets[k], scene+k, cache) / 10000 for k in ("red","green","blue","nir")]
    scl = read(assets["scl"],scene+"scl",cache,True)
    valid = np.isin(scl,[4,5,6]) & (nir>0) & (red>0) & (nir<=1) & (red<=1)
    if not valid.any():
        raise ValueError("No clear optical cells")
    ndvi = (nir-red)/np.maximum(nir+red,1e-6)
    rgb = np.clip(np.stack([red,green,blue],axis=-1)*3.2,0,1)**.75
    Image.fromarray(np.dstack([rgb*255,(scl>1)*255]).astype("uint8")).save(folder/"rgb.png")
    paint(folder/"ndvi.png",ndvi,[-1,0,.2,.5,.9],[(34,88,143),(194,142,95),(241,210,139),(93,170,108),(5,67,53)],valid)
    cells = np.full((N,N,5), np.nan, dtype="<f4")
    cells[:,:,0] = np.where(valid,ndvi,np.nan)
    cells.tofile(folder/"cells.bin")
    with rasterio.open(folder/"observations.tif","w",driver="GTiff",width=N,height=N,count=1,
                       dtype="float32",crs="EPSG:4326",transform=GRID,nodata=np.nan,compress="deflate") as dst:
        dst.write(cells[:,:,0],1)
        dst.set_band_description(1,"NDVI")
    return dict(scene=scene, date="2026-12-"+scene.split("_")[2][-2:], optical=True,
                valid_fraction=float(valid.mean()), ndvi_mean=float(ndvi[valid].mean()),assets=assets)


def build(root,cache):
    base=json.loads((root/"atlas.json").read_text())
    if len(base["observations"])!=2 or base["size"]!=N or base["bbox"]!=[73.7,18.4,74,18.7]:
        raise ValueError("Expected Pune historical atlas")
    with tempfile.TemporaryDirectory(dir=root) as tmp:
        work=Path(tmp)
        observations=[render(work/str(i),scene,cache) for i,scene in enumerate(SCENES,2)]
        hashes={p.relative_to(work).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in work.glob("*/*")}
        version=hashlib.sha256(json.dumps(hashes,sort_keys=True).encode()).hexdigest()[:16]
        if not (root/version).exists():
            work.chmod(0o755)
            os.rename(work,root/version)
        with tempfile.NamedTemporaryFile("w",dir=root,delete=False) as f:
            json.dump(dict(version=version,sha256=hashes,observations=observations,
                source="Modified Copernicus Sentinel-2 L2A 2026 via Earth Search. RGB includes clouds. NDVI uses SCL 4, 5, 6."),f,indent=2,allow_nan=False)
        Path(f.name).chmod(0o644)
        os.replace(f.name,root/"december.json")
        print(version, [o["valid_fraction"] for o in observations])


if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--output",type=Path,default=Path("data"))
    parser.add_argument("--cache",type=Path)
    args=parser.parse_args()
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR",GDAL_HTTP_MAX_RETRY=3):
        build(args.output,args.cache)
