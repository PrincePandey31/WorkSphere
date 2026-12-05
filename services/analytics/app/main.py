import os, secrets, csv, io
from typing import Annotated, Literal
from fastapi import FastAPI, Header, HTTPException, Depends
from fastapi.responses import StreamingResponse, JSONResponse
from fastapi.exceptions import RequestValidationError
from worksphere_analytics.models import ReportRequest
from worksphere_analytics.metrics import calculate
from worksphere_analytics.streaming import csv_rows
app=FastAPI(title='WorkSphere Analytics',version='1.0.0')

def configured():
    key=os.getenv('ANALYTICS_SERVICE_TOKEN',''); return key if len(key)>=32 else None

def authenticate(authorization: Annotated[str|None,Header()]=None):
    key=configured()
    if not key: raise HTTPException(503,'Service not configured')
    if not authorization or not secrets.compare_digest(authorization.encode(),f'Bearer {key}'.encode()): raise HTTPException(401,'Invalid service credentials')

@app.exception_handler(RequestValidationError)
async def validation_error(request,exc):
    return JSONResponse(status_code=422,content={'detail':'Invalid analytics payload'})
@app.get('/health')
def health(): return {'status':'healthy'}
@app.get('/ready')
def ready():
    if not configured(): raise HTTPException(503,'Service not configured')
    return {'status':'ready'}

@app.post('/api/v1/analytics/report',dependencies=[Depends(authenticate)])
def report(payload:ReportRequest,format:Literal['json','csv']='json'):
    try:
        if len({t.id for t in payload.tasks})!=len(payload.tasks): raise ValueError('duplicate task')
        result=calculate(payload.tasks,payload.asOf,payload.periodStart)
    except ValueError: raise HTTPException(422,'Invalid analytics snapshot')
    if format=='json': return result
    def generate():
        buf=io.StringIO(); writer=csv.writer(buf)
        for row in csv_rows(result):
            writer.writerow(row); yield buf.getvalue(); buf.seek(0); buf.truncate(0)
    return StreamingResponse(generate(),media_type='text/csv',headers={'Content-Disposition':'attachment; filename=analytics.csv'})
