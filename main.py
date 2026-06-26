from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles

from .engine import analyze_system, tune_pid, zpk_to_tf
from .models import BatchRequest, PIDTuneRequest, SystemRequest, ZPKRequest
from .report import build_pdf

app = FastAPI(
    title="ControlLab Studio API",
    version="1.0.0",
    description="Numerical engine for classical control-system analysis.",
)

origins = [origin.strip() for origin in os.getenv("CONTROL_LAB_CORS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/api/v1/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "ControlLab Studio API"}


@app.post("/api/v1/analyze")
def analyze(request: SystemRequest) -> dict:
    try:
        return analyze_system(request)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Analysis failed: {exc}") from exc


@app.post("/api/v1/analyze/batch")
def analyze_batch(request: BatchRequest) -> dict[str, list[dict]]:
    try:
        return {"results": [analyze_system(system) for system in request.systems]}
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Batch analysis failed: {exc}") from exc


@app.post("/api/v1/zpk-to-tf")
def convert_zpk(request: ZPKRequest) -> dict[str, list[float]]:
    try:
        return zpk_to_tf(request)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/v1/pid/tune")
def auto_tune_pid(request: PIDTuneRequest) -> dict:
    try:
        return tune_pid(request)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"PID tuning failed: {exc}") from exc


@app.post("/api/v1/report/pdf")
def report_pdf(request: SystemRequest) -> Response:
    try:
        analysis = analyze_system(request)
        pdf = build_pdf(request, analysis)
        filename = "".join(character if character.isalnum() or character in "-_" else "_" for character in request.name)
        return Response(
            content=pdf,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="{filename}_control_report.pdf"'},
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Report generation failed: {exc}") from exc


frontend_dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if frontend_dist.exists():
    app.mount("/", StaticFiles(directory=frontend_dist, html=True), name="frontend")
