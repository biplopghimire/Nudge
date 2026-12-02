"""Summarize course files that were processed before summaries existed, or whose summary failed.

    python -m scripts.summarize_materials            summarize every ready file without a summary
    python -m scripts.summarize_materials --dry-run  only list them

New uploads are summarized as they finish processing (services/ingestion.py); this fills in
the rest. Safe to run more than once: files that already have a summary are skipped.
Uses NUDGE_DATABASE_URL and NUDGE_AI from .env (set NUDGE_AI=gemini for real summaries).
"""

import sys

from app.config import get_settings
from app.deps import build_ai
from app.domain import Material
from app.integrations.ai import AIClient
from app.repositories.base import Repository
from app.repositories.postgres import PostgresRepository
from app.services.ingestion import summarize_material


def needs_summary(material: Material) -> bool:
    return material.status == "ready" and not material.restricted and not material.summary


def summarize_missing(repo: Repository, ai: AIClient, materials: list[Material]) -> tuple[int, int]:
    """Summarize each material that needs it. Returns (summarized, failed)."""
    done = failed = 0
    for material in materials:
        if not needs_summary(material):
            continue
        chunks = sorted(repo.list_chunks(material.id), key=lambda c: (c.page or 0, c.id))
        if not chunks:
            print(f"  skipped     {material.title} (no text to summarize)")
            continue
        if summarize_material(repo, ai, material, chunks):
            done += 1
            print(f"  summarized  {material.title}")
        else:
            failed += 1
            print(f"  failed      {material.title}")
    return done, failed


def main() -> None:
    settings = get_settings()
    if not settings.database_url:
        sys.exit("Set NUDGE_DATABASE_URL in .env first.")
    repo = PostgresRepository(settings.database_url, max_size=2)
    try:
        rows = repo._all(
            "select id::text as id from materials "
            "where status = 'ready' and not restricted and summary is null order by uploaded_at"
        )
        materials = [m for m in (repo.get_material(r["id"]) for r in rows) if m]
        print(f"{len(materials)} files without a summary")
        if "--dry-run" in sys.argv:
            for material in materials:
                print(f"  {material.title}")
            return
        done, failed = summarize_missing(repo, build_ai(settings), materials)
        print(f"Summarized {done}, failed {failed}" + (" (run again to retry)" if failed else ""))
    finally:
        repo.close()


if __name__ == "__main__":
    main()
