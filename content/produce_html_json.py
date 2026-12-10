#!/usr/bin/env python3
# -*- coding: utf-8 -*-

"""
transform human format (table and markdown) to web format, that is html and json
Idea credit: Maxence Larrieu, https://orcid.org/0000-0002-1834-3007
code credit: Claude

1. HTML of the documents (Documents tab), written directly in ../index.html
   Table 2026-12--manage-document-to-share.xlsx -> ../index.html, between the markers
       <!-- BEGIN generated: documents --> ... <!-- END generated: documents -->
   One card per row (title, year, type, language, locations, abstract, link), in both
   languages, sorted by year (most recent first). script.js only sorts, filters and opens them.

   Rules
    * title_en / title_fr : the table has the original title ("title") and its translation
      ("title_translated"). Depending on "langage", the original goes to title_en or title_fr
      and the translation goes to the other one.
    * location            : "lac Kivu, lac Nyos" -> ["lac Kivu", "lac Nyos"] ("NA" and empty values are ignored)
    * date                : kept as written in the table ("2020-03", "2001"); real Excel dates become YYYY-MM-DD.
                            The card shows the year.
    * weblink             : link of the "Open the document" button (no button if the cell is empty)
    * rows whose comment contains "confidentiel" or "ne_pas_partager", and rows without language,
      are not exported

2. HTML of the texts (header and Overview tab), written directly in ../index.html
   all_text.md -> ../index.html, between the markers
       <!-- BEGIN generated: header -->     ... <!-- END generated: header -->
       <!-- BEGIN generated: narrative -->  ... <!-- END generated: narrative -->
   Only the sections "## Header (EN|FR)" and "## Narrative (EN|FR)" are published
   (the numbering "## 3. Narrative (EN)" is ignored; other sections such as "## méta" are not).
   Inside these sections, standard markdown:
       *italic*, **bold**, [text](https://...)   links to other websites open in a new tab
       ### Heading                              -> <h2>
       ![](picture.jpg) alone on its line       -> <figure>; alt text (alt_en / alt_fr) and legend
                                                  (legend_en / legend_fr) come from meta-picture.json
   The text is written in the page, so search engines read it without running JavaScript.

Usage (paths are relative to this script, it can be run from any folder):
    python produce_html_json.py                    # documents and texts
    python produce_html_json.py --only texts       # texts only (no need for the table)
    python produce_html_json.py --only documents   # documents only

Requirements:
    pip install pandas openpyxl markdown
"""
import argparse
import datetime as dt
import html
import json
import re
import sys
from pathlib import Path
from urllib.parse import quote

import markdown
import pandas as pd

HERE = Path(__file__).resolve().parent

DEFAULT_XLSX = HERE / "2026-12--manage-document-to-share.xlsx"
DEFAULT_MD = HERE / "all_text.md"
DEFAULT_PICTURES = HERE / "meta-picture.json"
DEFAULT_INDEX = HERE.parent / "index.html"
# Folder of the pictures, as seen from index.html
PICTURES_DIR = "content"

# Rows whose comment contains one of these words are not exported
SKIP_WORDS = ("confidentiel", "ne_pas_partager")


# ---------------------------------------------------------------------------
# 1. Table -> HTML cards
# ---------------------------------------------------------------------------

def first_col(df, names):
    """First existing column among several possible header names (or None)."""
    return next((c for c in names if c in df.columns), None)


def text(value):
    """Cell value as a clean string ('' for empty cells)."""
    if value is None or (not isinstance(value, str) and pd.isna(value)):
        return ""
    if isinstance(value, (dt.datetime, dt.date, pd.Timestamp)):
        return value.strftime("%Y-%m-%d")
    return str(value).replace(" ", " ").strip()


def split_locations(value):
    """'lac Kivu, lac Nyos' -> ['lac Kivu', 'lac Nyos']. Empty and 'NA' give []."""
    places = [p.strip() for p in text(value).split(",")]
    return [p for p in places if p and p.upper() not in ("NA", "N/A")]


def read_documents(xlsx):
    """Rows of the table that can be published, as dicts (see the rules above)."""
    xlsx = Path(xlsx)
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

    entries, confidential, no_lang, no_translation = [], [], [], []
    for _, row in df.iterrows():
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
            translated = title  # the card shows the original title in both languages
        title_en, title_fr = (title, translated) if lang == "en" else (translated, title)

        entries.append({
            "title_en": title_en,
            "title_fr": title_fr,
            "language": lang,
            "date": text(row[col_date]),
            "type": text(row[col_type]),
            "location": split_locations(row[col_loc]),
            "weblink": text(row[col_web]),
            "abstract_en": text(row[col_en]),
            "abstract_fr": text(row[col_fr]),
        })

    print(f"{len(entries)} document(s) read from '{xlsx.name}'.")
    for label, items in (("Skipped (confidentiel / ne_pas_partager)", confidential),
                         ("Skipped (no language)", no_lang),
                         ("Title translation missing", no_translation)):
        if items:
            print(f"\n{label}: {len(items)}")
            for t in items:
                print(f"  - {t}")
    return entries


def year_of(entry):
    m = re.search(r"(?:19|20)\d{2}", entry["date"])
    return m.group(0) if m else ""


def type_label(kind):
    """Readable label for a document type: "Published-paper" -> "Published paper"."""
    return re.sub(r"[-_]+", " ", kind).strip()


# Name of the language of a document, in each language of the site
LANGUAGE_NAMES = {"en": {"en": "English", "fr": "Anglais"},
                  "fr": {"en": "French", "fr": "Français"}}

PIN_ICON = ('<svg class="icon" viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false">'
            '<path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5'
            'A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>')

# Invisible tag that takes the place of a missing one, so that the tags of all cards stay aligned
PLACEHOLDER_TAG = '<li class="tag location" style="visibility:hidden" aria-hidden="true">&nbsp;</li>'


def both(en, fr):
    """Same text in both languages: only the one of the site language is shown (see style.css)."""
    e = html.escape
    return f'<span lang="en">{e(en, quote=False)}</span><span lang="fr">{e(fr, quote=False)}</span>'


def card_html(entry):
    """Card of one document. Closed cards show title and tags; script.js opens them."""
    e = html.escape
    year = year_of(entry)
    attrs = (f'data-year="{e(year)}" data-type="{e(entry["type"])}" data-doclang="{entry["language"]}" '
             f'data-locations="{e("|".join(entry["location"]))}"')
    out = [f'<article class="card" {attrs}>',
           f'  <h3><button type="button" class="card-toggle" aria-expanded="false">'
           f'{both(entry["title_en"], entry["title_fr"])}</button></h3>',
           '  <ul class="tags">',
           f'    <li class="tag year">{e(year)}</li>' if year else f"    {PLACEHOLDER_TAG}"]
    if entry["type"]:
        out.append(f'    <li class="tag">{e(type_label(entry["type"]), quote=False)}</li>')
    names = LANGUAGE_NAMES[entry["language"]]
    out.append(f'    <li class="tag language">{both(names["en"], names["fr"])}</li>')
    for place in entry["location"]:
        out.append(f'    <li class="tag location">{PIN_ICON}{e(place, quote=False)}</li>')
    if not entry["location"]:
        out.append(f"    {PLACEHOLDER_TAG}")
    out.append("  </ul>")

    # Shown only when the card is open (see style.css)
    out.append('  <button type="button" class="card-close" aria-label="Fermer" title="Fermer">×</button>')
    out.append('  <div class="card-details">')
    abstract_en = entry["abstract_en"] or entry["abstract_fr"]   # fall back on the other language
    abstract_fr = entry["abstract_fr"] or entry["abstract_en"]
    if abstract_en:
        out.append(f'    <p class="abstract" lang="en">{e(abstract_en, quote=False)}</p>')
        out.append(f'    <p class="abstract" lang="fr">{e(abstract_fr, quote=False)}</p>')
    if entry["weblink"]:
        out.append(f'    <a class="doc-button" href="{e(entry["weblink"])}" target="_blank" rel="noopener">'
                   f'{both("Open the document", "Accéder au document")} <span aria-hidden="true">↗</span>'
                   f'<span class="sr-only">{both(" (opens another website in a new tab)", " (ouvre un autre site dans un nouvel onglet)")}</span></a>')
    out.append("  </div>")
    out.append("</article>")
    return "\n".join(out)


def documents_html(entries):
    """All the cards, most recent first (undated last), then by French title."""
    entries = sorted(entries, key=lambda d: d["title_fr"].casefold())
    entries.sort(key=lambda d: year_of(d) or "0000", reverse=True)
    return "\n".join(card_html(d) for d in entries)


# ---------------------------------------------------------------------------
# 2. Markdown -> HTML in index.html
# ---------------------------------------------------------------------------

# A picture alone on its line: ![alt](2001-nyos.png)
PICTURE_LINE = re.compile(r"^\s*!\[[^\]]*\]\(\s*([^)\s]+)\s*\)\s*$")


def parse_sections(md):
    """Split the markdown into its "## " sections: {"header (en)": "text", ...}."""
    sections, current = {}, None
    for line in md.splitlines():
        m = re.match(r"^##\s+(?:\d+\.\s*)?(.+?)\s*$", line)  # "##" but not "###"
        if m:
            current = m.group(1).lower()
            sections[current] = []
        elif current:
            sections[current].append(line)
    return {name: "\n".join(lines).strip() for name, lines in sections.items()}


def md_to_html(md):
    """Standard markdown -> HTML, "###" headings become <h2>,
    links to other websites open in a new tab."""
    out = markdown.markdown(md, output_format="html")
    out = re.sub(r"<(/?)h3>", r"<\1h2>", out)
    out = re.sub(r'<a href="(https?://[^"]*)"', r'<a href="\1" target="_blank" rel="noopener"', out)
    return out


def figure(filename, code, pictures):
    """Picture with its alt text and its legend in italics below (both from meta-picture.json)."""
    info = next((p for p in pictures if p.get("filename") == filename), {})
    legend = info.get("legend_" + code) or info.get("legend_raw") or ""
    alt = info.get("alt_" + code) or ""
    if not alt:
        print(f"Warning: no 'alt_{code}' for '{filename}' in meta-picture.json")
    src = html.escape(f"{PICTURES_DIR}/{quote(filename)}")
    out = ('<figure class="story-figure">\n'
           f'  <img src="{src}" alt="{html.escape(alt)}" loading="lazy" decoding="async">\n')
    if legend:
        out += f"  <figcaption>{html.escape(legend, quote=False)}</figcaption>\n"
    return out + "</figure>"


def section_html(md, code, pictures):
    """Markdown of one section -> HTML. Picture lines become figures, the rest goes to markdown."""
    parts, buf = [], []

    def flush():
        if any(l.strip() for l in buf):
            parts.append(md_to_html("\n".join(buf)))
        buf.clear()

    for line in md.splitlines():
        m = PICTURE_LINE.match(line)
        if m:
            flush()
            parts.append(figure(m.group(1), code, pictures))
        else:
            buf.append(line)
    flush()
    return "\n".join(parts)


def wrap(tag, code, inner):
    """<tag lang="code"> with the inner HTML indented by two spaces."""
    body = "\n".join("  " + l if l else l for l in inner.splitlines())
    return f'<{tag} lang="{code}">\n{body}\n</{tag}>'


def replace_block(page, name, content):
    """Put content between <!-- BEGIN generated: name --> and <!-- END generated: name -->,
    indented like the BEGIN marker."""
    rx = re.compile(r"([ \t]*)(<!-- BEGIN generated: " + name + r" -->).*?(<!-- END generated: "
                    + name + r" -->)", re.S)
    m = rx.search(page)
    if not m:
        sys.exit(f"Markers '<!-- BEGIN generated: {name} -->' / '<!-- END generated: {name} -->' "
                 f"not found in index.html")
    indent = m.group(1)
    body = "\n".join(indent + l if l else l for l in content.splitlines())
    new = f"{indent}{m.group(2)}\n{body}\n{indent}{m.group(3)}"
    return page[:m.start()] + new + page[m.end():]


def texts_html(md_path, pictures_path):
    """HTML of the header and of the Overview tab: {"header": ..., "narrative": ...}."""
    md_path, pictures_path = Path(md_path), Path(pictures_path)
    if not md_path.is_file():
        sys.exit(f"Markdown not found: {md_path}")

    sections = parse_sections(md_path.read_text(encoding="utf-8"))
    for name in ("header (en)", "header (fr)", "narrative (en)", "narrative (fr)"):
        if name not in sections:
            print(f"Warning: section '## {name}' not found in {md_path.name}")

    pictures = []
    if pictures_path.is_file():
        pictures = json.loads(pictures_path.read_text(encoding="utf-8"))
    else:
        print(f"Warning: {pictures_path} not found, pictures without alt text nor legend")

    return {
        "header": "\n".join(wrap("div", c, section_html(sections.get(f"header ({c})", ""), c, pictures))
                            for c in ("en", "fr")),
        "narrative": "\n".join(wrap("article", c, section_html(sections.get(f"narrative ({c})", ""), c, pictures))
                               for c in ("en", "fr")),
    }


def write_index(index_path, blocks):
    """Replace each generated block {name: html} in index.html."""
    index_path = Path(index_path)
    if not index_path.is_file():
        sys.exit(f"index.html not found: {index_path}")
    # newline="" keeps the line endings of the file as they are
    with open(index_path, encoding="utf-8", newline="") as f:
        page = f.read()
    nl = "\r\n" if "\r\n" in page else "\n"
    page = page.replace("\r\n", "\n")
    for name, content in blocks.items():
        page = replace_block(page, name, content)
    with open(index_path, "w", encoding="utf-8", newline="") as f:
        f.write(page.replace("\n", nl))
    print(f"\nBlock(s) {', '.join(blocks)} written into '{index_path}'.")


# ---------------------------------------------------------------------------

def main():
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")

    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", choices=("documents", "texts"), help="update only one part of index.html")
    ap.add_argument("--xlsx", default=DEFAULT_XLSX, help="table of the documents")
    ap.add_argument("--md", default=DEFAULT_MD, help="markdown file of the texts")
    ap.add_argument("--pictures", default=DEFAULT_PICTURES, help="alt texts and legends of the pictures")
    ap.add_argument("--index", default=DEFAULT_INDEX, help="index.html to update")
    args = ap.parse_args()

    blocks = {}
    if args.only != "texts":
        blocks["documents"] = documents_html(read_documents(args.xlsx))
    if args.only != "documents":
        blocks.update(texts_html(args.md, args.pictures))
    write_index(args.index, blocks)


if __name__ == "__main__":
    main()
