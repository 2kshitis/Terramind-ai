"""Evaluate predictions against separately labeled points. Exact coordinate join."""
import argparse,csv,json
from sklearn.metrics import classification_report,confusion_matrix
p=argparse.ArgumentParser();p.add_argument("report");p.add_argument("reference");a=p.parse_args()
report=json.load(open(a.report)); preds={}
for f in report["geojson"]["features"]:
    x,y=f["geometry"]["coordinates"];v=f["properties"].get("prediction")
    if v:preds[(round(y,7),round(x,7))]=v
truth=[];pred=[];seen=set()
for r in csv.DictReader(open(a.reference)):
    k=(round(float(r["lat"]),7),round(float(r["lon"]),7))
    if k in seen:raise ValueError("Duplicate reference point")
    seen.add(k)
    if r["label"] not in {"vegetation","built","water","other"}:raise ValueError("Unknown reference class")
    if k in preds:truth.append(r["label"]);pred.append(preds[k])
if not truth:raise SystemExit("No matched independently labeled points")
labels=["vegetation","built","water","other"]
print(json.dumps({"matched":len(truth),"reference_count":len(seen),"metrics":classification_report(truth,pred,labels=labels,output_dict=True,zero_division=0),"confusion_matrix":confusion_matrix(truth,pred,labels=labels).tolist(),"caveat":"Independent only if reference labels were not used in training or tuning."},indent=2))
