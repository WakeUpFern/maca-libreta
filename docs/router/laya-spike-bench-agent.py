"""Mide el motor nuevo (laya.Agent con lector 0.8B) en proceso.

Uso dentro del contenedor:
  python laya-spike-bench-agent.py [rondas] [vegaml] [hilos torch]
  vegaml: True (lector 0.8B, por defecto) | 4b | gemma-1b
"""
import json
import resource
import statistics
import sys
import time
from pathlib import Path

import laya

rounds = int(sys.argv[1]) if len(sys.argv) > 1 else 5
vega = sys.argv[2] if len(sys.argv) > 2 else "True"
here = Path(__file__).parent
diffs = json.loads((here / "laya-spike-diffs.json").read_text())
questions = json.loads((here / "laya-spike-questions.json").read_text())

if len(sys.argv) > 3:
    import torch

    torch.set_num_threads(int(sys.argv[3]))

t0 = time.perf_counter()
agent = laya.Agent(vegaml=True if vega == "True" else vega)
load_s = time.perf_counter() - t0
agent.predict(diffs[0]["diff"], questions)  # calentamiento

results, lat = [], []
for d in diffs:
    out = None
    for _ in range(rounds):
        t = time.perf_counter()
        out = agent.predict(d["diff"], questions)
        lat.append((time.perf_counter() - t) * 1000)
    results.append({"id": d["id"], "habla": d["habla"], "answers": out["answers"]})
lat.sort()
print(json.dumps({
    "vegaml": vega, "load_s": load_s, "rounds": rounds, "n": len(lat),
    "p50_ms": statistics.median(lat),
    "p95_ms": lat[min(len(lat) - 1, int(0.95 * len(lat)))],
    "maxrss_mb": resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024,
    "results": results,
}, ensure_ascii=False, indent=1))
