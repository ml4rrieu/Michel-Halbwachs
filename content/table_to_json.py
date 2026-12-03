#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Produce a JSON file for the static website from the table
2026-11--manage-document-to-share.xlsx

One JSON entry per row, with these fields:
    title_en, title_fr, language, date, type, location (list), weblink, abstract_en, abstract_fr

Rules
    * title_en / title_fr : the table has the original title ("title") and its translation
      ("title_translated"). Depending on "langage", the original goes to title_en or title_fr
      and the translation goes to the other one.
    * location            : "lac Kivu, lac Nyos" -> ["lac Kivu", "lac Nyos"] ("NA" and empty values are ignored)
    * date                : kept as written in the table ("2020-03", "2001"); real Excel dates become YYYY-MM-DD
    * weblink             : copied from the "weblink" column ('' if the cell is empty)
    * rows whose comment contains "confidentiel" or "ne_pas_partager", and rows without language,
      are not exported

Usage:
    python table_to_json.py
    python table_to_json.py --xlsx other.xlsx --out ../metadata.json
    python table_to_json.py --extra comment             # copy other columns as they are

Requirements:
    pip install pandas openpyxl
"""
import argparse
import datetime as dt
import json
import sys
from pathlib import Path

import pandas as pd

DEFAULT_XLSX = "2026-12--manage-document-to-share.xlsx"
DEFAULT_OUT = "metadata.json"
# Rows whose comment contains one of these words are not exported
SKIP_WORDS = ("confidentiel", "ne_pas_partager")


def first_col(df, names):
    """First existing column among several possible header names (or None)."""
    return next((c for c in names if c in df.columns), None)


def text(value):
    """Cell value as a clean string ('' for empty cells)."""
    if value is None or (not isinstance(value, str) and pd.isna(value)):
        return ""
    if isinstance(value, (dt.datetime, dt.date, pd.Timestamp)):
        return value.strftime("%Y-%m-%d")
    return str(value).replace("\u00a0", " ").strip()


def split_locations(value):
    """'lac Kivu, lac Nyos' -> ['lac Kivu', 'lac Nyos']. Empty and 'NA' give []."""
    places = [p.strip() for p in text(value).split(",")]
    return [p for p in places if p and p.upper() not in ("NA", "N/A")]


def main():
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")

    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--xlsx", default=DEFAULT_XLSX, help="input table")
    ap.add_argument("--out", default=DEFAULT_OUT, help="JSON file to write")
    ap.add_argument("--extra", default="",
                    help="comma-separated table columns to copy unchanged into the JSON (e.g. comment)")
    args = ap.parse_args()

    xlsx = Path(args.xlsx)
    if not xlsx.is_file() and xlsx.with_suffix(".xlsx").is_file():
        xlsx = xlsx.with_suffix(".xlsx")  # name given without extension
    if not xlsx.is_file():
        sys.exit(f"Table not found: {xlsx}")

    df = pd.read_excel(xlsx, keep_default_na=False)  # keep "NA" as text
    df.columns = [str(c).strip().lower() for c in df.columns]

    col_title = first_col(df, ("title", "titre"))
    col_trans = first_col(df, ("title_translated",))
    col_lang = first_col(df, ("language", "langage", "langue"))
    col_date = first_col(df, ("date",))
    col_type = first_col(df, ("type",))
    col_loc = first_col(df, ("lieu", "location"))
    col_web = first_col(df, ("weblink", "web link", "url", "link", "lien"))
    col_en = first_col(df, ("abstract_en",))
    col_fr = first_col(df, ("abstract_fr",))
    col_comment = first_col(df, ("comment", "etat", "état"))

    required = {"title": col_title, "title_translated": col_trans, "language/langage": col_lang,
                "date": col_date, "type": col_type, "lieu/location": col_loc, "weblink": col_web,
                "abstract_en": col_en, "abstract_fr": col_fr}
    missing_cols = [name for name, col in required.items() if col is None]
    if missing_cols:
        sys.exit(f"Column(s) missing in {xlsx}: {missing_cols}. Found: {list(df.columns)}")

    extra_cols = [c.strip().lower() for c in args.extra.split(",") if c.strip()]
    unknown = [c for c in extra_cols if c not in df.columns]
    if unknown:
        sys.exit(f"--extra column(s) not found: {unknown}. Found: {list(df.columns)}")

    entries, confidential, no_lang, no_translation = [], [], [], []
    for i, row in df.iterrows():
        title = text(row[col_title])
        if not title:
            continue  # empty row

        comment = text(row[col_comment]).lower() if col_comment else ""
        if any(w in comment for w in SKIP_WORDS):
            confidential.append(title)
            continue

        lang = text(row[col_lang]).lower()[:2]
        if lang not in ("en", "fr"):
            no_lang.append(title)
            continue

        translated = text(row[col_trans])
        if not translated:
            no_translation.append(title)
        title_en, title_fr = (title, translated) if lang == "en" else (translated, title)

        entry = {
            "title_en": title_en,
            "title_fr": title_fr,
            "language": lang,
            "date": text(row[col_date]),
            "type": text(row[col_type]),
            "location": split_locations(row[col_loc]),
            "weblink": text(row[col_web]),
            "abstract_en": text(row[col_en]),
            "abstract_fr": text(row[col_fr]),
        }
        for c in extra_cols:
            entry[c] = text(row[c])
        entries.append(entry)

    out = Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        json.dump(entries, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print(f"{len(entries)} entrie(s) written to '{out}'.")
    for label, items in (("Skipped (confidentiel / ne_pas_partager)", confidential),
                         ("Skipped (no language)", no_lang),
                         ("Title translation missing", no_translation)):
        if items:
            print(f"\n{label}: {len(items)}")
            for t in items:
                print(f"  - {t}")


if __name__ == "__main__":
    main()
