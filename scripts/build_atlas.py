"""Build a versioned Pune atlas from two fixed, comparable dry-season observations."""

import argparse
import csv
import hashlib
import json
import os
from pathlib import Path
import tempfile
from datetime import datetime, timezone
from urllib.parse import urlparse

import httpx
import numpy as np
from PIL import Image
import rasterio
from rasterio.transform import from_bounds
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.windows import from_bounds as pixel_window, Window
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import confusion_matrix, f1_score, jaccard_score

BBOX = (73.7, 18.4, 74.0, 18.7)
N = 512
GRID = from_bounds(*BBOX, N, N)
CLASSES = ["vegetation", "built", "water", "other"]
PAIRS = [
    ("S2B_43QCA_20210124_0_L2A", "20210118", "20210306"),
    ("S2B_43QCA_20210203_0_L2A", "20210203", "20210303"),
]
WORLD = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N18E072_Map.tif"
REFERENCE = "https://ai4edataeuwest.blob.core.windows.net/io-lulc/io-annual-lulc-v02/43Q_20210101-20220101.tif"


def read(url, key, cache, categorical=False):
    path = cache / (key + ".tif") if cache else url
    if not cache and ".blob.core.windows.net/" in url:
        parts = urlparse(url)
        account = parts.hostname.split(".")[0]
        container = parts.path.split("/")[1]
        r = httpx.get(
            f"https://planetarycomputer.microsoft.com/api/sas/v1/token/{account}/{container}",
            timeout=45,
        )
        r.raise_for_status()
        path = url + "?" + r.json()["token"]
    print("Reading", key, flush=True)
    try:
        with rasterio.open(path) as src:
            bounds = transform_bounds("EPSG:4326", src.crs, *BBOX)
            w = pixel_window(*bounds, transform=src.transform)
            win = Window(
                int(w.col_off) - 2,
                int(w.row_off) - 2,
                int(w.width) + 5,
                int(w.height) + 5,
            )
            raw = src.read(1, window=win)
            out = np.zeros((N, N), dtype="float32")
            reproject(
                raw,
                out,
                src_transform=src.window_transform(win),
                src_crs=src.crs,
                src_nodata=None if categorical else 0,
                dst_transform=GRID,
                dst_crs="EPSG:4326",
                resampling=Resampling.nearest if categorical else Resampling.bilinear,
            )
            return out
    except rasterio.errors.RasterioError:
        raise RuntimeError(
            f"Cannot read {key}. Check raster access and retry."
        ) from None


def labels(values, groups):
    y = np.full(values.shape, -1, dtype="int8")
    for i, codes in enumerate(groups):
        y[np.isin(values, codes)] = i
    return y


def metrics(y, pred, mask):
    truth, estimate = y[mask], pred[mask]
    if not truth.size:
        raise ValueError("Empty evaluation region")
    ids = range(4)
    return dict(
        count=int(truth.size),
        classes=CLASSES,
        macro_f1=float(
            f1_score(truth, estimate, labels=ids, average="macro", zero_division=0)
        ),
        iou=jaccard_score(
            truth, estimate, labels=ids, average=None, zero_division=0
        ).tolist(),
        confusion=confusion_matrix(truth, estimate, labels=ids).tolist(),
    )


def paint(path, values, stops, colors, valid):
    rgb = np.stack([np.interp(values, stops, c) for c in zip(*colors)], axis=-1)
    Image.fromarray(np.dstack([rgb, valid * 255]).astype("uint8")).save(path)


def observe(folder, pair, cache, y, reference):
    scene, day, processed = pair
    date = datetime.strptime(scene.split("_")[2], "%Y%m%d").date().isoformat()
    land = f"LC08_L2SP_147047_{day}_{processed}_02_T1"
    root = f"https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/43/Q/CA/2021/{int(date[5:7])}/{scene}"
    thermal = f"https://landsateuwest.blob.core.windows.net/landsat-c2/level-2/standard/oli-tirs/2021/147/047/{land}/{land}"
    assets = {
        k: f"{root}/{v}.tif"
        for k, v in zip(
            ["red", "green", "blue", "nir", "swir16", "scl"],
            ["B04", "B03", "B02", "B08", "B11", "SCL"],
        )
    }
    assets.update(lwir11=thermal + "_ST_B10.TIF", qa_pixel=thermal + "_QA_PIXEL.TIF")
    bands = [read(assets[k], scene + k, cache) / 10000 for k in list(assets)[:5]]
    red, green, blue, nir, swir = bands
    scl = read(assets["scl"], scene + "scl", cache, True)
    valid = np.isin(scl, [4, 5, 6]) & np.all(
        [(b > 0) & (b <= 1) for b in bands], axis=0
    )
    if valid.mean() < 0.5:
        raise ValueError("Insufficient clear Sentinel coverage")
    ndvi = (nir - red) / np.maximum(nir + red, 1e-6)
    ndbi = (swir - nir) / np.maximum(swir + nir, 1e-6)
    prefix = f"LC08_L2SP_147047_{day}_02_T1"
    dn = read(assets["lwir11"], prefix + "lwir11", cache)
    qa = read(assets["qa_pixel"], prefix + "qa_pixel", cache, True).astype("uint16")
    hot = (dn > 0) & ((qa & 63) == 0)
    if hot.mean() < 0.5:
        raise ValueError("Insufficient clear Landsat coverage")
    lst = dn * 0.00341802 + 149 - 273.15
    features = np.stack([*bands, ndvi, ndbi], axis=-1)
    # Fixed eastern holdout, separated from training by eight columns.
    cols = np.arange(N)
    train = valid & (y >= 0) & (cols < 376)
    test = valid & (cols >= 384)
    rng = np.random.default_rng(42)
    ids = np.flatnonzero(train)
    ids = rng.choice(ids, min(40000, len(ids)), replace=False)
    model = RandomForestClassifier(
        n_estimators=80,
        max_depth=15,
        random_state=42,
        class_weight="balanced_subsample",
        n_jobs=2,
    )
    model.fit(features.reshape(-1, 7)[ids], y.ravel()[ids])
    if list(model.classes_) != list(range(4)):
        raise ValueError("Missing training class")
    proba = model.predict_proba(features.reshape(-1, 7)).reshape(N, N, 4)
    pred, confidence = proba.argmax(axis=2), proba.max(axis=2)
    report = dict(
        train=len(ids),
        worldcover=metrics(y, pred, test & (y >= 0)),
        esri=metrics(reference, pred, test & (reference >= 0)),
    )
    folder.mkdir()
    rgb = np.clip(np.stack([red, green, blue], axis=-1) * 3.2, 0, 1) ** 0.75
    Image.fromarray(np.dstack([rgb * 255, valid * 255]).astype("uint8")).save(
        folder / "rgb.png"
    )
    paint(
        folder / "ndvi.png",
        ndvi,
        [-1, 0, 0.2, 0.5, 0.9],
        [(34, 88, 143), (194, 142, 95), (241, 210, 139), (93, 170, 108), (5, 67, 53)],
        valid,
    )
    paint(
        folder / "heat.png",
        lst,
        [15, 25, 35, 45, 55],
        [(57, 64, 155), (74, 185, 205), (249, 222, 119), (231, 97, 59), (117, 19, 64)],
        hot,
    )
    paint(
        folder / "cover.png",
        pred,
        range(4),
        [(69, 165, 115), (230, 143, 90), (65, 143, 206), (207, 197, 164)],
        valid,
    )
    paint(
        folder / "confidence.png",
        confidence,
        [0.25, 0.6, 1],
        [(65, 46, 106), (74, 162, 171), (220, 245, 147)],
        valid,
    )
    cells = np.stack(
        [np.where(valid, b, np.nan) for b in [ndvi, ndbi, pred, confidence]]
        + [np.where(hot, lst, np.nan)],
        axis=-1,
    ).astype("<f4")
    cells.tofile(folder / "cells.bin")
    with rasterio.open(
        folder / "observations.tif",
        "w",
        driver="GTiff",
        width=N,
        height=N,
        count=5,
        dtype="float32",
        crs="EPSG:4326",
        transform=GRID,
        nodata=np.nan,
        compress="deflate",
    ) as dst:
        dst.write(cells.transpose(2, 0, 1))
        dst.descriptions = ("NDVI", "NDBI", "class_id", "max_probability", "LST_C")
    with (folder / "samples.csv").open("w", newline="") as fp:
        writer = csv.writer(fp)
        writer.writerow(["lat", "lon", "valid", "red", "nir", "swir", "label"])
        for i in ids[:1500]:
            r, c = divmod(int(i), N)
            x, z = GRID * (c + 0.5, r + 0.5)
            writer.writerow(
                [z, x, 1, red[r, c], nir[r, c], swir[r, c], CLASSES[y[r, c]]]
            )
    return dict(
        scene=scene,
        date=date,
        landsat=land,
        heat_date=datetime.strptime(day, "%Y%m%d").date().isoformat(),
        valid_fraction=float(valid.mean()),
        thermal_fraction=float(hot.mean()),
        ndvi_mean=float(ndvi[valid].mean()),
        heat_mean=float(lst[hot].mean()),
        metrics=report,
        assets=assets,
    ), cells


def screen_elevation(path):
    """Suppress isolated spikes in this Pune visualization, never in analysis data."""
    from scipy.ndimage import median_filter

    rgb = np.array(Image.open(path).convert("RGB"), dtype=np.int32)
    height = rgb[:, :, 0] * 65536 + rgb[:, :, 1] * 256 + rgb[:, :, 2]
    local = median_filter(height, size=5, mode="nearest")
    filtered = np.where(abs(height - local) > 250 * 256, local, height)
    channels = np.stack(
        [filtered >> 16, (filtered >> 8) & 255, filtered & 255], axis=-1
    )
    Image.fromarray(channels.astype("uint8")).save(path, format="PNG")


def terrain(output):
    """Cache only Terrarium tiles intersecting the pilot at zoom levels 8–10."""
    folder = output / "terrain"
    folder.mkdir(exist_ok=True)
    for z in range(8, 11):
        for x in range(721 >> (10 - z), (722 >> (10 - z)) + 1):
            for y in range(457 >> (10 - z), (458 >> (10 - z)) + 1):
                path = folder / f"{z}-{x}-{y}.png"
                if path.exists():
                    continue
                response = httpx.get(
                    f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
                    timeout=45,
                    follow_redirects=True,
                )
                response.raise_for_status()
                temp = path.with_suffix(".part")
                temp.write_bytes(response.content)
                with Image.open(temp) as tile:
                    if tile.size != (256, 256) or tile.format != "PNG":
                        raise ValueError("Invalid elevation tile")
                    tile.verify()
                screen_elevation(temp)
                temp.replace(path)


def build(output, cache):
    output.mkdir(parents=True, exist_ok=True)
    terrain(output)
    y = labels(
        read(WORLD, "world", cache, True),
        [[10, 20, 30, 40, 90, 95, 100], [50], [80], [60]],
    )
    ref = labels(
        read(REFERENCE, "reference", cache, True), [[2, 4, 5, 11], [7], [1], [8]]
    )
    with tempfile.TemporaryDirectory(dir=output) as tmp:
        work = Path(tmp)
        entries, grids = zip(
            *(
                observe(work / str(i), pair, cache, y, ref)
                for i, pair in enumerate(PAIRS)
            )
        )
        diff = grids[1][:, :, 0] - grids[0][:, :, 0]
        ok = np.isfinite(diff)
        if not ok.any():
            raise ValueError("No common clear cells")
        paint(
            work / "1/change.png",
            np.nan_to_num(diff),
            [-0.3, 0, 0.3],
            [(179, 66, 38), (239, 232, 209), (14, 125, 104)],
            ok,
        )
        hashes = {
            p.relative_to(work).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in work.glob("*/*")
        }
        version = hashlib.sha256(
            json.dumps(hashes, sort_keys=True).encode()
        ).hexdigest()[:16]
        manifest = dict(
            source="Modified Copernicus Sentinel-2 data 2021 / USGS Landsat 8",
            bbox=BBOX,
            size=N,
            version=version,
            observations=entries,
            created=datetime.now(timezone.utc).isoformat(),
            attribution="ESA WorldCover 2021 v200 and Esri / Impact Observatory / Microsoft annual land cover 2021 (CC BY 4.0)",
            training_map=WORLD,
            comparison_map=REFERENCE,
            sha256=hashes,
            method="Random Forest, 80 trees. Eastern quarter withheld, 8-column gap. Reference maps share satellite inputs. No field validation.",
            change=dict(
                common_cells=int(ok.sum()), mean_ndvi_change=float(diff[ok].mean())
            ),
        )
        target = output / version
        if not target.exists():
            work.chmod(0o755)
            os.rename(work, target)
        with tempfile.NamedTemporaryFile("w", dir=output, delete=False) as f:
            json.dump(manifest, f, indent=2, allow_nan=False)
        Path(f.name).chmod(0o644)
        os.replace(f.name, output / "atlas.json")
        print("Published", version)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--output", type=Path, default=Path("data"))
    parser.add_argument(
        "--cache", type=Path, help="Directory of previously downloaded source GeoTIFFs"
    )
    args = parser.parse_args()
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_HTTP_MAX_RETRY=3):
        build(args.output, args.cache)
