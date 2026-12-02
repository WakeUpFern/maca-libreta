"""Mide laya-serve por HTTP (solo biblioteca estándar).

Uso: python3 laya-spike-bench-serve.py http://127.0.0.1:8765 spike-key multilingual [rondas]
Escribe un JSON con respuestas y latencias (ms) a stdout.
"""
import json
import statistics
import sys
import time
import urllib.request
from pathlib import Path

base, key, model = sys.argv[1], sys.argv[2], sys.argv[3]
rounds = int(sys.argv[4]) if len(sys.argv) > 4 else 5
here = Path(__file__).parent
diffs = json.loads((here / "laya-spike-diffs.json").read_text())
questions = json.loads((here / "laya-spike-questions.json").read_text())


def call(diff):
    body = {"state": diff, "questions": questions}
    if model != "auto":
        body["model"] = model
    req = urllib.request.Request(
        base + "/v1/systemone",
        data=json.dumps(body).encode(),
        headers={"content-type": "application/json", "authorization": "Bearer " + key},
    )
    t = time.perf_counter()
    with urllib.request.urlopen(req, timeout=300) as r:
        out = json.loads(r.read())
    return out, (time.perf_counter() - t) * 1000


call(diffs[0]["diff"])  # calentamiento (carga del checkpoint)
results, lat = [], []
for d in diffs:
    out = None
    for _ in range(rounds):
        out, ms = call(d["diff"])
        lat.append(ms)
    a = out["answers"]
    results.append({
        "id": d["id"], "habla": d["habla"],
        "intervenir": a["intervenir"], "como": a["como"],
        "routing": out.get("routing", {}).get("model"),
    })
lat.sort()
print(json.dumps({
    "model": model, "rounds": rounds, "n": len(lat),
    "p50_ms": statistics.median(lat),
    "p95_ms": lat[min(len(lat) - 1, int(0.95 * len(lat)))],
    "results": results,
}, ensure_ascii=False, indent=1))
