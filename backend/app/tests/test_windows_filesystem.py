"""Windows-only regression tests for handle-relative sandbox operations."""

from __future__ import annotations

import os
import subprocess
from pathlib import Path

import pytest

import app.adapters.file_adapter as file_adapter


pytestmark = pytest.mark.skipif(os.name != "nt", reason="Windows handle APIs are required")


def _create_junction(link: Path, target: Path) -> None:
    result = subprocess.run(
        ["cmd", "/c", "mklink", "/J", str(link), str(target)],
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        pytest.skip(f"Could not create a test junction: {result.stderr or result.stdout}")


def _replace_directory_with_junction(directory: Path, moved: Path, outside: Path) -> None:
    directory.rename(moved)
    _create_junction(directory, outside)


def test_windows_handle_relative_file_read_write_and_list(tmp_path: Path) -> None:
    sandbox = tmp_path / "sandbox"
    (sandbox / "documents").mkdir(parents=True)
    payload = b"handle-relative sandbox content"

    digest = file_adapter.write_sandbox_file_atomic(
        sandbox, "documents/handle-test.txt", payload
    )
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


def test_windows_write_parent_replacement_uses_original_directory_handle(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sandbox = tmp_path / "sandbox"
    documents = sandbox / "documents"
    moved = sandbox / "documents-original"
    outside = tmp_path / "outside"
    documents.mkdir(parents=True)
    outside.mkdir()
    original_rename = file_adapter._win32_rename_handle_relative

    def replace_before_rename(source_handle: int, parent_handle: int, leaf_name: str) -> None:
        _replace_directory_with_junction(documents, moved, outside)
        original_rename(source_handle, parent_handle, leaf_name)

    monkeypatch.setattr(file_adapter, "_win32_rename_handle_relative", replace_before_rename)
    payload = b"must stay in the originally opened directory"
    file_adapter.write_sandbox_file_atomic(sandbox, "documents/race-write.txt", payload)

    assert (moved / "race-write.txt").read_bytes() == payload
    assert not (outside / "race-write.txt").exists()


def test_windows_list_parent_replacement_uses_original_directory_handle(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sandbox = tmp_path / "sandbox"
    documents = sandbox / "documents"
    moved = sandbox / "documents-original"
    outside = tmp_path / "outside"
    documents.mkdir(parents=True)
    outside.mkdir()
    (documents / "original.txt").write_text("original", encoding="utf-8")
    (outside / "outside.txt").write_text("outside", encoding="utf-8")
    original_query = file_adapter._win32_query_directory_handle

    def replace_before_query(directory_handle: int) -> list[dict]:
        _replace_directory_with_junction(documents, moved, outside)
        return original_query(directory_handle)

    monkeypatch.setattr(file_adapter, "_win32_query_directory_handle", replace_before_query)
    entries = file_adapter.list_sandbox_dir_verified(sandbox, "documents")

    names = {entry["name"] for entry in entries}
    assert "original.txt" in names
    assert "outside.txt" not in names


def test_windows_read_parent_replacement_uses_original_directory_handle(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sandbox = tmp_path / "sandbox"
    documents = sandbox / "documents"
    moved = sandbox / "documents-original"
    outside = tmp_path / "outside"
    documents.mkdir(parents=True)
    outside.mkdir()
    (documents / "race-read.txt").write_bytes(b"original-data")
    (outside / "race-read.txt").write_bytes(b"outside-data")
    original_open = file_adapter._win32_nt_create_relative

    def replace_before_leaf_open(
        parent_handle: int,
        name: str,
        **kwargs,
    ) -> int:
        if name == "race-read.txt":
            _replace_directory_with_junction(documents, moved, outside)
        return original_open(parent_handle, name, **kwargs)

    monkeypatch.setattr(file_adapter, "_win32_nt_create_relative", replace_before_leaf_open)
    observed, _ = file_adapter.read_sandbox_file_verified(
        sandbox, "documents/race-read.txt", max_bytes=1024
    )

    assert observed == b"original-data"
