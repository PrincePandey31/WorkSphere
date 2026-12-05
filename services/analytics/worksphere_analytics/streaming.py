import csv, json, sqlite3, tempfile
from pathlib import Path
from typing import Iterator
from .models import Task
from .metrics import calculate

FIELDS = ['id','status','createdAt','startedAt','completedAt','dueAt','archivedAt','estimatedMinutes','assignees']

def iter_tasks(path: Path) -> Iterator[Task]:
    # Disk-backed uniqueness index; no in-memory set of task IDs.
    with tempfile.TemporaryDirectory() as tmp, open(path, encoding='utf-8-sig', newline='') as f:
        db=sqlite3.connect(str(Path(tmp)/'seen.db'))
        try:
            db.execute('PRAGMA cache_size=-2048')
            db.execute('CREATE TABLE seen (id TEXT PRIMARY KEY)')
            reader=csv.DictReader(f)
            if reader.fieldnames != FIELDS: raise ValueError('unexpected CSV header')
            for row in reader:
                try:
                    if None in row or any(v is None for v in row.values()): raise ValueError('incorrect field count')
                    row['assignees']=row['assignees'].split(';') if row['assignees'] else []
                    for key in FIELDS[2:-1]: row[key]=row[key] or None
                    task=Task.model_validate(row)
                    db.execute('INSERT INTO seen VALUES (?)',(task.id,))
                    if reader.line_num % 1000 == 0: db.commit()
                except (ValueError, sqlite3.IntegrityError) as exc:
                    raise ValueError(f'Invalid or duplicate task at CSV line {reader.line_num}') from exc
                yield task
        finally: db.close()

def csv_rows(report):
    # Long format avoids mixing incompatible columns; IDs are escaped for spreadsheets.
    def safe(v):
        if isinstance(v,str) and v.startswith(('=','+','-','@','\t','\r','\n')): return "'"+v
        return v
    yield ['section','memberId','metric','value']
    for k,v in report.items():
        if k not in ('workload','statusCounts'): yield ['project','',k,safe(v)]
    for k,v in report['statusCounts'].items(): yield ['status','',k,v]
    for m in report['workload']:
        for k,v in m.items():
            if k!='memberId': yield ['member',safe(m['memberId']),k,v]

def export(path, report, fmt):
    with open(path,'w',encoding='utf-8',newline='') as f:
        if fmt=='json': json.dump(report,f,indent=2,allow_nan=False)
        else: csv.writer(f).writerows(csv_rows(report))
