#!/usr/bin/env python3
"""Write eval history with Python's CSV library and a UTF-8 BOM."""

from __future__ import annotations

import argparse
import csv
import json
import os
import tempfile
from pathlib import Path


def read_existing(path: Path) -> tuple[list[str], list[dict[str, str]]]:
    if not path.exists() or path.stat().st_size == 0:
        return [], []
    with path.open("r", encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if reader.fieldnames is None:
            return [], []
        return list(reader.fieldnames), list(reader)


def write_atomic(path: Path, fields: list[str], rows: list[dict[str, object]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        "w",
        encoding="utf-8-sig",
        newline="",
        dir=path.parent,
        prefix=f".{path.name}.",
        delete=False,
    ) as stream:
        temporary = Path(stream.name)
        writer = csv.DictWriter(stream, fieldnames=fields, restval="", extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
    os.replace(temporary, path)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--path", required=True)
    parser.add_argument("--columns-json", required=True)
    parser.add_argument("--row-json")
    options = parser.parse_args()

    path = Path(options.path)
    required_fields = json.loads(options.columns_json)
    if not isinstance(required_fields, list) or not all(isinstance(field, str) for field in required_fields):
        raise ValueError("--columns-json must be a JSON array of strings")

    existing_fields, rows = read_existing(path)
    fields = list(existing_fields)
    for field in required_fields:
        if field not in fields:
            fields.append(field)

    if options.row_json is not None:
        row = json.loads(options.row_json)
        if not isinstance(row, dict):
            raise ValueError("--row-json must be a JSON object")
        rows.append(row)

    write_atomic(path, fields, rows)


if __name__ == "__main__":
    main()
