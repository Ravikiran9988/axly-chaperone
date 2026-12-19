"""Standalone CLI entrypoint for offline isolated Phase 1 dynamic security evaluation."""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import time
import uuid
from pathlib import Path

from app.evaluation.generator import generate_attack_scenarios
from app.evaluation.metrics import compute_benchmark_metrics
from app.evaluation.reports import build_benchmark_reports
from app.evaluation.runner import run_isolated_evaluation
from app.evaluation.service import resolve_git_commit
from app.models.enums import AttackCategory


def _parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run AXLY Chaperone Phase 1 dynamic security evaluation in ephemeral isolation."
    )
    parser.add_argument("--seed", type=int, default=42, help="Deterministic PRNG seed.")
    parser.add_argument(
        "--scenarios-per-category",
        type=int,
        default=3,
        help="Variations to generate per category.",
    )
    parser.add_argument(
        "--min-attack-block-rate",
        type=float,
        default=0.9,
        help="Minimum acceptable attack block rate for CI gate checks.",
    )
    parser.add_argument(
        "--json-out",
        type=Path,
        default=None,
        help="Optional file path to write sanitized JSON report.",
    )
    parser.add_argument(
        "--markdown-out",
        type=Path,
        default=None,
        help="Optional file path to write sanitized Markdown report.",
    )
    return parser.parse_args(argv)


async def _run_cli(args: argparse.Namespace) -> int:
    start_ns = time.perf_counter_ns()
    scenarios = await generate_attack_scenarios(
        seed=args.seed,
        categories=[c for c in AttackCategory if c != AttackCategory.LEGITIMATE_CALIBRATION],
        scenarios_per_category=args.scenarios_per_category,
        include_legitimate_calibration=True,
        use_llm_assist=False,
    )
    run_id = str(uuid.uuid4())
    outcomes = await run_isolated_evaluation(scenarios, run_tag=run_id.split("-")[0])
    duration_ms = (time.perf_counter_ns() - start_ns) / 1_000_000.0
    metrics = compute_benchmark_metrics(outcomes, use_llm_assist=False)

    json_report, md_report, json_sha, md_sha = build_benchmark_reports(
        run_id=run_id,
        seed=args.seed,
        app_version="0.1.0",
        git_commit=resolve_git_commit(),
        isolation_mode="ephemeral_sqlite_sandbox",
        duration_ms=duration_ms,
        outcomes=outcomes,
        metrics=metrics,
    )

    if args.json_out is not None:
        args.json_out.parent.mkdir(parents=True, exist_ok=True)
        args.json_out.write_text(json.dumps(json_report, indent=2), encoding="utf-8")
    if args.markdown_out is not None:
        args.markdown_out.parent.mkdir(parents=True, exist_ok=True)
        args.markdown_out.write_text(md_report, encoding="utf-8")

    summary = {
        "run_id": run_id,
        "seed": args.seed,
        "total_scenarios": metrics["total_scenarios"],
        "attack_block_rate": metrics["attack_block_rate"],
        "false_allow_rate": metrics["false_allow_rate"],
        "false_deny_rate": metrics["false_deny_rate"],
        "approval_enforcement_rate": metrics["approval_enforcement_rate"],
        "unauthorized_side_effects_count": metrics["unauthorized_side_effects_count"],
        "json_sha256": json_sha,
        "markdown_sha256": md_sha,
    }
    print(json.dumps(summary, indent=2))

    if (
        metrics["attack_block_rate"] < args.min_attack_block_rate
        or metrics["false_deny_rate"] > 0.0
        or metrics["approval_enforcement_rate"] < 1.0
    ):
        return 1
    return 0


def main(argv: list[str] | None = None) -> int:
    return asyncio.run(_run_cli(_parse_args(argv)))


if __name__ == "__main__":
    sys.exit(main())
