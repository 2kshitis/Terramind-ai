"""Bounded, user-supplied geospatial samples; never fabricate observations."""
import csv
import io
import math
from collections import Counter
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter()
CLASSES = {"vegetation", "built", "water", "other"}
BBOX = (73.7, 18.4, 74.0, 18.7)

class SampleRequest(BaseModel):
    csv_text: str = Field(min_length=1, max_length=500000)
    provenance: str = Field(min_length=5, max_length=500)
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    train: bool = False

def number(row, key):
    raw = row.get(key)
    if raw is None or not raw.strip():
        return None
    value = float(raw)
    if not math.isfinite(value):
        raise ValueError("Non-finite value")
    return value

def ratio(a,b):
    return None if a is None or b is None or abs(a+b)<1e-9 else (a-b)/(a+b)

def analyze(req):
    from datetime import date
    date.fromisoformat(req.date)
    reader = csv.DictReader(io.StringIO(req.csv_text))
    if not {"lat","lon","valid"}.issubset(reader.fieldnames or []):
        raise ValueError("Required columns: lat, lon, valid")
    records=[]
    for i,row in enumerate(reader):
        if i>=2000:
            raise ValueError("Maximum 2,000 samples")
        if row.get("valid") not in ("0","1"):
            raise ValueError("valid must be 0 or 1")
        lat,lon=number(row,"lat"),number(row,"lon")
        if lat is None or lon is None or not BBOX[0]<=lon<=BBOX[2] or not BBOX[1]<=lat<=BBOX[3]:
            raise ValueError("All coordinates must lie inside Pune pilot")
        if row["valid"]=="0":
            continue
        red,nir,swir=[number(row,k) for k in ("red","nir","swir")]
        if any(v is not None and not 0<=v<=1 for v in (red,nir,swir)):
            raise ValueError("Reflectance must be scaled to 0–1")
        dn=number(row,"lst_dn")
        if dn is not None and not 0<=dn<=65535:
            raise ValueError("Invalid Landsat digital number")
        before,after=number(row,"vv_before_db"),number(row,"vv_after_db")
        label=(row.get("label") or "").strip()
        if label and label not in CLASSES:
            raise ValueError("Unknown land cover label")
        ndvi,ndbi=ratio(nir,red),ratio(swir,nir)
        records.append({"lat":lat,"lon":lon,"ndvi":ndvi,"ndbi":ndbi,
            "lst_c":None if not dn else dn*0.00341802+149-273.15,
            "flood_candidate":None if before is None or after is None else before-after>=3 and after<=-17,
            "label":label or None,"features":None if None in (red,nir,swir,ndvi,ndbi) else [red,nir,swir,ndvi,ndbi],
            "prediction":None})
    metrics=None
    if req.train:
        try:
            import sklearn
        except ImportError:
            raise HTTPException(503, "ML dependencies are unavailable. Build with INSTALL_ML=1 when package network access is restored.")
        from sklearn.ensemble import RandomForestClassifier
        from sklearn.model_selection import GroupShuffleSplit
        from sklearn.metrics import f1_score, confusion_matrix
        labeled=[r for r in records if r["label"] and r["features"]]
        groups=[(int((r["lat"]-18.4)/.02),int((r["lon"]-73.7)/.02)) for r in labeled]
        groups=[str(g) for g in groups]
        if len(labeled)<20 or len(set(groups))<4:
            raise ValueError("Training needs at least 20 labeled samples in four spatial blocks")
        train,test=next(GroupShuffleSplit(n_splits=1,test_size=.3,random_state=42).split(labeled,groups=groups))
        x=[r["features"] for r in labeled]; y=[r["label"] for r in labeled]
        if len(set(y[i] for i in train))<2:
            raise ValueError("Training split needs at least two classes")
        model=RandomForestClassifier(n_estimators=80,max_depth=10,random_state=42,n_jobs=1)
        model.fit([x[i] for i in train],[y[i] for i in train])
        predictions=model.predict([x[i] for i in test])
        labels=sorted(set(y)|set(predictions))
        metrics={"macro_f1":float(f1_score([y[i] for i in test],predictions,labels=labels,average="macro",zero_division=0)),
                 "classes":labels,"confusion_matrix":confusion_matrix([y[i] for i in test],predictions,labels=labels).tolist(),
                 "train_count":len(train),"test_count":len(test),"method":"Random Forest; held-out 0.02-degree spatial blocks; not independently validated"}
        ready = [r for r in records if r["features"] is not None]
        for row, prediction in zip(ready, model.predict([r["features"] for r in ready])):
            row["prediction"] = str(prediction)
    for r in records:
        del r["features"]
    summary={}
    for key in ("ndvi","lst_c"):
        vals=[r[key] for r in records if r[key] is not None]
        summary[key]={"count":len(vals),"mean":sum(vals)/len(vals) if vals else None}
    summary["flood_candidates"]=sum(r["flood_candidate"] is True for r in records)
    summary["flood_samples"]=sum(r["flood_candidate"] is not None for r in records)
    summary["predicted_classes"]=dict(Counter(r["prediction"] for r in records if r["prediction"]))
    return {"source":req.provenance,"date":req.date,"summary":summary,"metrics":metrics,
            "geojson":{"type":"FeatureCollection","features":[{"type":"Feature","geometry":{"type":"Point","coordinates":[r["lon"],r["lat"]]},"properties":r} for r in records]},
            "assistant":f"Analyzed {len(records)} QA-approved samples. NDVI coverage: {summary['ndvi']['count']}; surface-temperature coverage: {summary['lst_c']['count']}; SAR candidates: {summary['flood_candidates']} of {summary['flood_samples']}. These are sample observations, not citywide estimates or emergency warnings."}

@router.post("/v1/analyze")
def endpoint(req:SampleRequest):
    try:
        return analyze(req)
    except (ValueError,TypeError,csv.Error) as exc:
        raise HTTPException(422,str(exc))
