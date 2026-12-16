"""Controlled Before-vs-After Comprehension Benchmark Storage, Analytics & CSV Export."""
from __future__ import annotations

import csv
import io
import json
import uuid
from datetime import datetime, timezone

from app.config import BENCHMARKS_DIR
from app.models.schemas import (
    BenchmarkAggregate,
    BenchmarkRunCreate,
    BenchmarkRunRecord,
)


RUNS_FILE = BENCHMARKS_DIR / "runs.json"


def _load_runs() -> list[BenchmarkRunRecord]:
    if not RUNS_FILE.exists():
        return []
    try:
        raw = json.loads(RUNS_FILE.read_text(encoding="utf-8"))
        return [BenchmarkRunRecord.model_validate(item) for item in raw]
    except Exception:
        return []


def _save_runs(runs: list[BenchmarkRunRecord]) -> None:
    RUNS_FILE.write_text(
        json.dumps([r.model_dump() for r in runs], indent=2),
        encoding="utf-8",
    )


def record_benchmark_run(payload: BenchmarkRunCreate) -> BenchmarkRunRecord:
    runs = _load_runs()
    accuracy = round((payload.correct_answers / payload.total_questions) * 100.0, 1)
    avg_time = round(payload.total_time_sec / payload.total_questions, 1)

    record = BenchmarkRunRecord(
        **payload.model_dump(),
        id=f"run-{uuid.uuid4().hex[:8]}",
        accuracy_pct=accuracy,
        avg_time_per_q_sec=avg_time,
        recorded_at=datetime.now(timezone.utc).isoformat(),
    )
    runs.append(record)
    _save_runs(runs)
    return record


def get_benchmark_aggregate() -> BenchmarkAggregate:
    runs = _load_runs()
    ctrl = [r for r in runs if r.mode == "control_static_alt"]
    echo = [r for r in runs if r.mode == "echostem_spatial"]

    ctrl_acc = round(sum(r.accuracy_pct for r in ctrl) / len(ctrl), 1) if ctrl else 0.0
    echo_acc = round(sum(r.accuracy_pct for r in echo) / len(echo), 1) if echo else 0.0

    ctrl_time = round(sum(r.total_time_sec for r in ctrl) / len(ctrl), 1) if ctrl else 0.0
    echo_time = round(sum(r.total_time_sec for r in echo) / len(echo), 1) if echo else 0.0

    ctrl_load = round(sum(r.cognitive_load_rating for r in ctrl) / len(ctrl), 2) if ctrl else 0.0
    echo_load = round(sum(r.cognitive_load_rating for r in echo) / len(echo), 2) if echo else 0.0

    acc_gain = round(echo_acc - ctrl_acc, 1) if (ctrl and echo) else 0.0
    time_red = round(((ctrl_time - echo_time) / ctrl_time) * 100.0, 1) if (ctrl and echo and ctrl_time > 0) else 0.0

    return BenchmarkAggregate(
        total_runs=len(runs),
        control_runs=len(ctrl),
        echostem_runs=len(echo),
        control_avg_accuracy_pct=ctrl_acc,
        echostem_avg_accuracy_pct=echo_acc,
        accuracy_gain_pct=acc_gain,
        control_avg_time_sec=ctrl_time,
        echostem_avg_time_sec=echo_time,
        time_reduction_pct=time_red,
        control_avg_cognitive_load=ctrl_load,
        echostem_avg_cognitive_load=echo_load,
        runs=list(reversed(runs)),
    )


def export_benchmarks_csv() -> str:
    runs = _load_runs()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "id", "recorded_at", "participant_code", "pack_id", "mode", "language",
        "total_questions", "correct_answers", "accuracy_pct",
        "total_time_sec", "avg_time_per_q_sec", "cognitive_load_rating",
    ])
    for r in runs:
        writer.writerow([
            r.id, r.recorded_at, r.participant_code, r.pack_id, r.mode, r.language,
            r.total_questions, r.correct_answers, r.accuracy_pct,
            r.total_time_sec, r.avg_time_per_q_sec, r.cognitive_load_rating,
        ])
    return buf.getvalue()


def reset_benchmarks() -> None:
    if RUNS_FILE.exists():
        RUNS_FILE.unlink()
