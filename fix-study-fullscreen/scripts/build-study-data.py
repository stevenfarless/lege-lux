#!/usr/bin/env python3
"""Build per-chapter Root to Fruit study data for Lege Lux.

Downloads the dataset JSONL files from the pinned fork commit (or reads a
local directory with --source-dir) and splits them into
study/root-to-fruit/<book-slug>/<chapter>.json plus glossary.json, so the
app only downloads the chapter being studied.

Notes by Root to Fruit (https://root-to-fruit.faith), CC BY 4.0.
Note text is unchanged; rows are only regrouped by chapter and fields the
app never shows (ids, source urls) are dropped to keep files small.

Usage:
    python3 scripts/build-study-data.py [--source-dir DIR] [--out DIR]
"""

import argparse
import json
import pathlib
import sys
import urllib.request

# Pinned so deploys are reproducible; bump deliberately when the fork syncs.
# When bumping, also bump STUDY_CACHE_NAME in sw.js to the new short commit
# so readers' cached chapters refresh instead of going stale.
DATASET_COMMIT = "383cf58554347871dd0c8ad116535b6cdbeb16da"
DATASET_BASE = (
    "https://raw.githubusercontent.com/stevenfarless/"
    f"root-to-fruit-bible-dataset/{DATASET_COMMIT}/data"
)
SOURCE_FILES = [
    "verses_old_testament.jsonl",
    "verses_new_testament.jsonl",
    "chapters.jsonl",
    "glossary.jsonl",
]

VERSE_FIELDS = [
    "verse",
    "be_project_essence",
    "historical_context",
    "meaning",
    "life_lesson",
    "see_also",
    "original_language_notes",
]
CHAPTER_FIELDS = [
    "devotional_title",
    "devotional_body",
    "reflection_questions",
    "life_application",
    "modern_relevance",
]
GLOSSARY_FIELDS = ["term", "meaning", "scripture_references"]


def read_rows(name, source_dir):
    if source_dir:
        text = (pathlib.Path(source_dir) / name).read_text(encoding="utf-8")
    else:
        with urllib.request.urlopen(f"{DATASET_BASE}/{name}", timeout=120) as response:
            text = response.read().decode("utf-8")
    return [json.loads(line) for line in text.splitlines() if line.strip()]


def pick(row, fields):
    return {field: row[field] for field in fields if row.get(field) not in (None, "")}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-dir", help="local directory holding the JSONL files")
    parser.add_argument(
        "--out",
        default="study/root-to-fruit",
        help="output directory (default: study/root-to-fruit)",
    )
    args = parser.parse_args()
    out = pathlib.Path(args.out)

    chapters = {}
    verse_count = 0
    for name in SOURCE_FILES[:2]:
        for row in read_rows(name, args.source_dir):
            key = (row["book_slug"], row["chapter"])
            entry = chapters.setdefault(
                key,
                {
                    "book": row["book"],
                    "book_slug": row["book_slug"],
                    "chapter": row["chapter"],
                    "verses": [],
                },
            )
            entry["verses"].append(pick(row, VERSE_FIELDS))
            verse_count += 1

    chapter_count = 0
    for row in read_rows("chapters.jsonl", args.source_dir):
        key = (row["book_slug"], row["chapter"])
        entry = chapters.setdefault(
            key,
            {
                "book": row["book"],
                "book_slug": row["book_slug"],
                "chapter": row["chapter"],
                "verses": [],
            },
        )
        entry["chapter_notes"] = pick(row, CHAPTER_FIELDS)
        chapter_count += 1

    for (slug, chapter), entry in sorted(chapters.items()):
        entry["verses"].sort(key=lambda verse: verse["verse"])
        entry["devotional"] = entry.pop("chapter_notes", None)
        path = out / slug / f"{chapter}.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(
            json.dumps(entry, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )

    glossary = [pick(row, GLOSSARY_FIELDS) for row in read_rows("glossary.jsonl", args.source_dir)]
    out.mkdir(parents=True, exist_ok=True)
    (out / "glossary.json").write_text(
        json.dumps(glossary, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )
    (out / "ATTRIBUTION.txt").write_text(
        "Devotional study notes by Root to Fruit (https://root-to-fruit.faith),\n"
        "licensed under CC BY 4.0 "
        "(https://creativecommons.org/licenses/by/4.0/).\n"
        f"Source: stevenfarless/root-to-fruit-bible-dataset at {DATASET_COMMIT}.\n"
        "Changes: split into per-chapter files for loading; note text unchanged.\n",
        encoding="utf-8",
    )

    print(
        f"Wrote {len(chapters)} chapter files "
        f"({verse_count} verses, {chapter_count} chapter devotionals) "
        f"and {len(glossary)} glossary terms to {out}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
