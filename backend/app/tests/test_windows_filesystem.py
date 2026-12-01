"""Windows-only regression tests for handle-relative sandbox operations."""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

import pytest

import app.adapters.file_adapter as file_adapter


pytestmark = pytest.mark.skipif(os.name != "nt", reason="Windows handle APIs are required")


def _create_junction(link: Path, target: Path) -> None:
    command_interpreter = shutil.which("cmd.exe")
    if command_interpreter is None:
        pytest.skip("Windows command interpreter is unavailable")
    result = subprocess.run(  # noqa: S603 - fixed test command; paths come from pytest tmp_path.
        [command_interpreter, "/d", "/c", "mklink", "/J", str(link), str(target)],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        pytest.skip(f"Could not create a test junction: {result.stderr or result.stdout}")


def _replace_directory_with_junction(directory: Path, moved: Path, outside: Path) -> None:
    directory.rename(moved)
    _create_junction(directory, outside)


def _inject_directory_junction_before_child_open(
    monkeypatch: pytest.MonkeyPatch,
    directory: Path,
    moved: Path,
    outside: Path,
) -> None:
    original_open = file_adapter._win32_nt_create_relative

    def replace_before_child_open(parent_handle: int, name: str, **kwargs) -> int:
        if name == "documents":
            _replace_directory_with_junction(directory, moved, outside)
        return original_open(parent_handle, name, **kwargs)

    monkeypatch.setattr(file_adapter, "_win32_nt_create_relative", replace_before_child_open)


def test_windows_handle_relative_file_read_write_and_list(tmp_path: Path) -> None:
    sandbox = tmp_path / "sandbox"
    (sandbox / "documents").mkdir(parents=True)
    payload = b"handle-relative sandbox content"

    digest = file_adapter.write_sandbox_file_atomic(sandbox, "documents/handle-test.txt", payload)
    observed, read_digest = file_adapter.read_sandbox_file_verified(
        sandbox, "documents/handle-test.txt", max_bytes=1024
    )
    entries = file_adapter.list_sandbox_dir_verified(sandbox, "documents")

    assert observed == payload
    assert read_digest == digest
    assert {
        "name": "handle-test.txt",
        "type": "file",
        "size_bytes": len(payload),
    } in entries


def test_windows_write_rejects_junction_inserted_during_parent_walk(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sandbox = tmp_path / "sandbox"
    documents = sandbox / "documents"
    moved = sandbox / "documents-original"
    outside = tmp_path / "outside"
    documents.mkdir(parents=True)
    outside.mkdir()

    _inject_directory_junction_before_child_open(monkeypatch, documents, moved, outside)
    with pytest.raises(file_adapter.AdapterSecurityError):
        file_adapter.write_sandbox_file_atomic(
            sandbox, "documents/race-write.txt", b"must not escape"
        )

    assert not (outside / "race-write.txt").exists()


def test_windows_list_rejects_junction_inserted_during_parent_walk(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sandbox = tmp_path / "sandbox"
    documents = sandbox / "documents"
    moved = sandbox / "documents-original"
    outside = tmp_path / "outside"
    documents.mkdir(parents=True)
    outside.mkdir()
    (outside / "outside.txt").write_text("outside", encoding="utf-8")

    _inject_directory_junction_before_child_open(monkeypatch, documents, moved, outside)
    with pytest.raises(file_adapter.AdapterSecurityError):
        file_adapter.list_sandbox_dir_verified(sandbox, "documents")


def test_windows_read_rejects_junction_inserted_during_parent_walk(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sandbox = tmp_path / "sandbox"
    documents = sandbox / "documents"
    moved = sandbox / "documents-original"
    outside = tmp_path / "outside"
    documents.mkdir(parents=True)
    outside.mkdir()
    (outside / "race-read.txt").write_bytes(b"outside-data")

    _inject_directory_junction_before_child_open(monkeypatch, documents, moved, outside)
    with pytest.raises(file_adapter.AdapterSecurityError):
        file_adapter.read_sandbox_file_verified(sandbox, "documents/race-read.txt", max_bytes=1024)
