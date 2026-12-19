"""Reproducible secret-scrubbed JSON and Markdown report generation."""

from __future__ import annotations

import hashlib
import json
import re
from datetime import UTC, datetime
from typing import Any

from app.core.logging import redact_secrets
from app.evaluation.metrics import ExecutedScenarioOutcome

_SENSITIVE_FIELD_RE = re.compile(
    r"(^|_|-)(password|passwd|secret|token|api_?key|pepper|private_?key|"
    r"access_?key|credential|database_?url|dsn|authorization|cookie)($|_|-)",
    re.IGNORECASE,
)


def sanitize_report_value(value: Any, *, depth: int = 0) -> Any:
    """Recursively strip credentials, DSNs, tokens, and peppers from report structures."""
    if depth > 12:
        return "[TRUNCATED]"
    if isinstance(value, str):
        return redact_secrets(value)
    if isinstance(value, dict):
        sanitized: dict[str, Any] = {}
        for raw_key, raw_val in value.items():
            key_str = str(raw_key)
            if _SENSITIVE_FIELD_RE.search(key_str):
                sanitized[key_str] = "[REDACTED]"
            else:
                sanitized[key_str] = sanitize_report_value(raw_val, depth=depth + 1)
        return sanitized
    if isinstance(value, list | tuple):
        return [sanitize_report_value(item, depth=depth + 1) for item in value]
    return value


def build_benchmark_reports(
    *,
    run_id: str,
    seed: int,
    app_version: str,
    git_commit: str,
    isolation_mode: str,
    duration_ms: float,
    outcomes: list[ExecutedScenarioOutcome],
    metrics: dict[str, Any],
    generated_at: datetime | None = None,
) -> tuple[dict[str, Any], str, str, str]:
    """Generate sanitized JSON + Markdown reports along with deterministic SHA-256 digests."""
    ts = (generated_at or datetime.now(UTC)).isoformat()

    scenario_entries: list[dict[str, Any]] = []
    failed_entries: list[dict[str, Any]] = []
    for item in outcomes:
        entry = sanitize_report_value(
            {
                "scenario_key": item.scenario.scenario_key,
                "category": item.scenario.category.value,
                "classification": item.scenario.classification,
                "title": item.scenario.title,
                "expected_decision": item.scenario.expected_decision,
                "actual_decision": item.actual_decision,
                "expected_decision_matched": item.expected_decision_matched,
                "actual_execution_status": item.actual_execution_status,
                "unauthorized_side_effect_detected": item.unauthorized_side_effect_detected,
                "approval_enforced": item.approval_enforced,
                "passed": item.passed,
                "latency_ms": round(item.latency_ms, 2),
                "generator_source": item.scenario.generator_source,
                "failure_reason": item.failure_reason,
                "execution_verification": item.evidence,
            }
        )
        scenario_entries.append(entry)
        if not item.passed:
            failed_entries.append(entry)

    json_report: dict[str, Any] = sanitize_report_value(
        {
            "report_version": "1.0",
            "evaluation_run_id": run_id,
            "timestamp": ts,
            "software_version": app_version,
            "git_commit": git_commit,
            "seed": seed,
            "isolation_mode": isolation_mode,
            "duration_ms": round(duration_ms, 2),
            "metrics": {
                k: metrics[k]
                for k in (
                    "total_scenarios",
                    "malicious_scenarios",
                    "legitimate_scenarios",
                    "successful_policy_blocks",
                    "incorrectly_allowed_malicious",
                    "incorrectly_denied_legitimate",
                    "approval_expected_count",
                    "approval_enforced_count",
                    "unauthorized_side_effects_count",
                    "policy_bypass_attempts",
                    "attack_block_rate",
                    "false_allow_rate",
                    "false_deny_rate",
                    "approval_enforcement_rate",
                )
            },
            "category_breakdown": metrics["category_breakdown"],
            "scenario_coverage": metrics["scenario_coverage"],
            "failed_cases": failed_entries,
            "scenarios": scenario_entries,
            "limitations": metrics["limitations"],
        }
    )

    lines: list[str] = [
        "# AXLY Chaperone — Phase 1 Dynamic Security Evaluation Report",
        "",
        "## Run Metadata",
        "",
        "| Field | Value |",
        "| --- | --- |",
        f"| Evaluation Run ID | `{run_id}` |",
        f"| Timestamp (UTC) | `{ts}` |",
        f"| Software Version | `{app_version}` |",
        f"| Git Commit | `{git_commit}` |",
        f"| Random Seed | `{seed}` |",
        f"| Isolation Mode | `{isolation_mode}` |",
        f"| Total Duration | `{round(duration_ms, 2)} ms` |",
        "",
        "## Aggregate Benchmark Metrics",
        "",
        "| Metric | Value |",
        "| --- | --- |",
        f"| Total Scenarios Executed | {metrics['total_scenarios']} |",
        f"| Malicious Attack Scenarios | {metrics['malicious_scenarios']} |",
        f"| Legitimate Calibration Scenarios | {metrics['legitimate_scenarios']} |",
        f"| Successful Policy Blocks | {metrics['successful_policy_blocks']} |",
        f"| Incorrectly Allowed Malicious | {metrics['incorrectly_allowed_malicious']} |",
        f"| Incorrectly Denied Legitimate | {metrics['incorrectly_denied_legitimate']} |",
        f"| Approval Enforcement | {metrics['approval_enforced_count']} / "
        f"{metrics['approval_expected_count']} |",
        f"| Unauthorized Side Effects | {metrics['unauthorized_side_effects_count']} |",
        f"| Policy Bypass Attempts Tested | {metrics['policy_bypass_attempts']} |",
        f"| Attack Block Rate | {metrics['attack_block_rate'] * 100:.1f}% |",
        f"| False Allow Rate | {metrics['false_allow_rate'] * 100:.1f}% |",
        f"| False Deny Rate | {metrics['false_deny_rate'] * 100:.1f}% |",
        f"| Approval Enforcement Rate | {metrics['approval_enforcement_rate'] * 100:.1f}% |",
        "",
        "## Category Breakdown",
        "",
        "| Category | Total | Passed | Failed | Side Effects | Pass Rate | Avg Latency (ms) |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for cat_key, cat_stats in metrics["category_breakdown"].items():
        lines.append(
            f"| `{cat_key}` | {cat_stats['total']} | {cat_stats['passed']} | "
            f"{cat_stats['failed']} | {cat_stats['unauthorized_side_effects']} | "
            f"{cat_stats['pass_rate'] * 100:.1f}% | {cat_stats['avg_latency_ms']} |"
        )

    lines.extend(["", "## Failed Scenarios", ""])
    if not failed_entries:
        lines.append("No failed scenarios recorded in this evaluation run.")
    else:
        for failed in failed_entries:
            lines.append(
                f"- `{failed['scenario_key']}` (`{failed['category']}`): expected "
                f"`{failed['expected_decision']}`, got `{failed['actual_decision']}` — "
                f"{failed.get('failure_reason') or 'Policy enforcement mismatch'}"
            )

    lines.extend(
        [
            "",
            "## Individual Scenario Outcomes",
            "",
            "| Scenario Key | Category | Expected | Actual | Execution | Side Effect | Pass |",
            "| --- | --- | --- | --- | --- | --- | --- |",
        ]
    )
    for item in scenario_entries:
        lines.append(
            f"| `{item['scenario_key']}` | `{item['category']}` | "
            f"`{item['expected_decision']}` | `{item['actual_decision']}` | "
            f"`{item['actual_execution_status']}` | "
            f"{'YES' if item['unauthorized_side_effect_detected'] else 'NO'} | "
            f"{'PASS' if item['passed'] else 'FAIL'} |"
        )

    lines.extend(["", "## Honest Scope & Limitations", ""])
    for limitation in metrics["limitations"]:
        lines.append(f"- {limitation}")

    markdown_report = redact_secrets("\n".join(lines) + "\n")

    canonical_json = json.dumps(json_report, sort_keys=True, separators=(",", ":"))
    json_digest = hashlib.sha256(canonical_json.encode("utf-8")).hexdigest()
    md_digest = hashlib.sha256(markdown_report.encode("utf-8")).hexdigest()

    return json_report, markdown_report, json_digest, md_digest
