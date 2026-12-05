from datetime import datetime
from pathlib import Path
import csv
import pytest
from fastapi.testclient import TestClient
from app.main import app
from worksphere_analytics.streaming import iter_tasks, FIELDS
from worksphere_analytics.metrics import calculate
from worksphere_analytics.models import Task
END=datetime.fromisoformat('2026-12-05T00:00:00+00:00'); START=datetime.fromisoformat('2026-12-01T00:00:00+00:00')
SAMPLE=Path(__file__).parents[1]/'samples/tasks.csv'
@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv('ANALYTICS_SERVICE_TOKEN','a'*32)
    return TestClient(app)
def payload(): return {'asOf':END.isoformat(),'periodStart':START.isoformat(),'tasks':[t.model_dump(mode='json') for t in iter_tasks(SAMPLE)]}
AUTH={'Authorization':'Bearer '+'a'*32}
def test_metrics():
    r=calculate(iter_tasks(SAMPLE),END,START)
    assert (r['total'],r['completed'],r['overdue'],r['throughput'])==(3,1,1,1)
    assert r['cycleHours']==24 and r['leadHours']==26 and r['onTimeRate']==100
    assert r['health']=='AT_RISK' and r['workload'][0]['estimatedOpenMinutes']==240

def test_empty():
    r=calculate([],END,START); assert r['health']=='NO_DATA' and r['completionRate'] is None

def test_duplicate_csv(tmp_path):
    p=tmp_path/'duplicate.csv'; lines=SAMPLE.read_text().splitlines(); p.write_text('\n'.join(lines+[lines[1]])+'\n')
    with pytest.raises(ValueError): list(iter_tasks(p))

def test_invalid_dates():
    d=payload()['tasks'][0]; d['completedAt']='2025-01-01T00:00:00Z'
    with pytest.raises(ValueError): Task.model_validate(d)

def test_auth(client):
    assert client.post('/api/v1/analytics/report',json=payload()).status_code==401
    assert client.post('/api/v1/analytics/report',json=payload(),headers={'Authorization':'Bearer wrong'}).status_code==401

def test_report(client):
    r=client.post('/api/v1/analytics/report',json=payload(),headers=AUTH); assert r.status_code==200 and r.json()['total']==3

def test_csv(client):
    r=client.post('/api/v1/analytics/report?format=csv',json=payload(),headers=AUTH); assert r.status_code==200 and list(csv.reader(r.text.splitlines()))[0]==['section','memberId','metric','value']

def test_duplicate_api(client):
    p=payload(); p['tasks'].append(p['tasks'][0]); assert client.post('/api/v1/analytics/report',json=p,headers=AUTH).status_code==422

def test_readiness(client,monkeypatch):
    assert client.get('/ready').status_code==200; monkeypatch.delenv('ANALYTICS_SERVICE_TOKEN'); assert client.get('/ready').status_code==503

def test_invalid_payload(client):
    p=payload(); p['tasks'][0]['status']='UNKNOWN'; assert client.post('/api/v1/analytics/report',json=p,headers=AUTH).status_code==422
