from fastapi import FastAPI

app = FastAPI(title="WorkSphere Analytics Service")


@app.get("/")
def root():
    return {
        "service": "WorkSphere Analytics",
        "status": "running"
    }


@app.get("/health")
def health_check():
    return {"status": "healthy"}