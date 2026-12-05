import argparse
from pathlib import Path
from datetime import datetime
from .streaming import iter_tasks, export
from .metrics import calculate

def main():
    p=argparse.ArgumentParser(); p.add_argument('input',type=Path); p.add_argument('output',type=Path); p.add_argument('--as-of',required=True); p.add_argument('--period-start',required=True); p.add_argument('--format',choices=['json','csv'],default='json'); a=p.parse_args()
    end,start=map(datetime.fromisoformat,(a.as_of,a.period_start))
    if end.utcoffset() is None or start.utcoffset() is None: p.error('timestamps must include timezone')
    if a.input.resolve()==a.output.resolve(): p.error('input and output must differ')
    report=calculate(iter_tasks(a.input),end,start); export(a.output,report,a.format)
if __name__=='__main__': main()
