import csv, tempfile, tracemalloc, time, argparse
from pathlib import Path
from datetime import datetime
from worksphere_analytics.streaming import FIELDS, iter_tasks
from worksphere_analytics.metrics import calculate
p=argparse.ArgumentParser(); p.add_argument('--rows',type=int,default=100000); args=p.parse_args()
with tempfile.TemporaryDirectory() as d:
    f=Path(d)/'tasks.csv'
    with f.open('w',newline='') as out:
        w=csv.writer(out); w.writerow(FIELDS)
        for i in range(args.rows): w.writerow([str(i),'TODO','2026-01-01T00:00:00Z','','','2026-02-01T00:00:00Z','','60',f'member-{i%100}'])
    tracemalloc.start(); start=time.perf_counter(); r=calculate(iter_tasks(f),datetime.fromisoformat('2026-12-05T00:00:00+00:00'),datetime.fromisoformat('2026-12-01T00:00:00+00:00')); elapsed=time.perf_counter()-start; _,peak=tracemalloc.get_traced_memory(); tracemalloc.stop()
    assert r['total']==args.rows and r['overdue']==args.rows
    print(f'rows={args.rows} elapsed_seconds={elapsed:.3f} peak_python_MiB={peak/1048576:.3f} members={len(r["workload"])}')
