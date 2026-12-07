#!/usr/bin/env python3
"""Build the minimal static artifact published by GitHub Pages."""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import html
from html.parser import HTMLParser
from json import JSONDecodeError, loads as load_json
from pathlib import Path, PurePosixPath
import posixpath
import re
import shutil
import sys
from urllib.parse import unquote, urlsplit
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
SITE_HOSTS = {"islandmountain.io", "www.islandmountain.io"}
TEXT_SUFFIXES = {".html", ".css", ".js"}
# Dot-prefixed paths are required on the published site. This builder copies
# them into the artifact; actions/upload-pages-artifact@v5 still strips them
# unless the workflow sets include-hidden-files: true. See validate_pages_upload.
REQUIRED_ROOT_FILES = (
    ".nojekyll",
    "CNAME",
    "_redirects",
    "favicon.ico",
    "llms.txt",
    "robots.txt",
    "sitemap.xml",
    "sitemap.txt",
    "index.md",
    ".well-known/api-catalog",
)
SITEMAP_EXCLUDE = {
    "404.html",
    "style-guide.html",
}
# Always ship these even when they are only referenced from JS string literals.
REQUIRED_ASSETS = (
    "images/gate-live.webp",
    "images/gate-retrieved.webp",
    "images/gate-standing.webp",
)
SITEMAP_NS = "http://www.sitemaps.org/schemas/sitemap/0.9"
REFRESH_RE = re.compile(
    r'http-equiv=["\']refresh["\'][^>]*url=|url=[^>]*http-equiv=["\']refresh["\']',
    re.IGNORECASE,
)
ROBOTS_NOINDEX_RE = re.compile(
    r"<meta\b(?=[^>]*\bname\s*=\s*['\"]robots['\"])"
    r"(?=[^>]*\bcontent\s*=\s*['\"][^'\"]*\bnoindex\b)[^>]*>",
    re.IGNORECASE,
)
SEED_PATTERNS = (
    "*.html",
    "blog/**/*.html",
    "css/**/*",
    "fonts/**/*",
    "icons/**/*",
    "js/**/*",
    "lamprey/**/*.html",
    "broadwing-eoc/**/*.html",
)
FORBIDDEN_TOP_LEVEL = {
    ".git",
    ".github",
    "AI Voice and Conversation Widget And CRM Project",
    "Agentic Orchestration and Woven Security Fabric",
    "PLANNING",
    "Screenshots",
    "assets-src",
    "scripts",
    "tools",
    "worker",
}
CSS_URL_RE = re.compile(r"url\(\s*(['\"]?)(.*?)\1\s*\)", re.IGNORECASE)
JS_ASSET_RE = re.compile(
    r"(['\"])((?:\.{0,2}/|/)?(?:downloads|fonts|icons|images|video)/[^'\"]+)\1",
    re.IGNORECASE,
)
SCRIPT_BODY_RE = re.compile(r"<script\b[^>]*>(.*?)</script>", re.IGNORECASE | re.DOTALL)


class ResourceParser(HTMLParser):
    """Collect local navigation and resource URLs from an HTML document."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.urls: list[tuple[str, bool]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = {name.lower(): value for name, value in attrs if value is not None}
        for name in ("href", "src", "poster"):
            value = values.get(name)
            if value:
                self.urls.append((value, name != "href"))

        srcset = values.get("srcset")
        if srcset:
            for candidate in srcset.split(","):
                url = candidate.strip().split()[0] if candidate.strip() else ""
                if url:
                    self.urls.append((url, True))

        content = values.get("content", "")
        if content.startswith(("/", "./", "../", "https://islandmountain.io", "https://www.islandmountain.io")):
            self.urls.append((content, True))

        style = values.get("style", "")
        for match in CSS_URL_RE.finditer(style):
            self.urls.append((match.group(2), True))


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, type=Path)
    return parser.parse_args()


def local_path(raw_url: str, referring_file: PurePosixPath) -> PurePosixPath | None:
    value = html.unescape(raw_url).strip()
    if not value or value.startswith(("#", "data:", "mailto:", "tel:", "javascript:", "blob:")):
        return None

    parsed = urlsplit(value)
    if parsed.scheme in {"http", "https"}:
        if parsed.hostname not in SITE_HOSTS:
            return None
        raw_path = parsed.path.lstrip("/")
    elif parsed.scheme or parsed.netloc:
        return None
    elif parsed.path.startswith("/"):
        raw_path = parsed.path.lstrip("/")
    else:
        raw_path = str(referring_file.parent / unquote(parsed.path))

    normalized = posixpath.normpath(raw_path)
    if normalized in {"", "."}:
        normalized = "index.html"
    if normalized == ".." or normalized.startswith("../"):
        raise ValueError(f"path escapes the site root: {raw_url!r} from {referring_file}")
    if parsed.path.endswith("/"):
        normalized = f"{normalized}/index.html"
    return PurePosixPath(normalized)


def is_redirect_page(path: Path) -> bool:
    """True for the short meta-refresh stubs used for retired URLs."""
    text = path.read_text(encoding="utf-8", errors="replace")[:8000]
    return bool(REFRESH_RE.search(text)) and "<nav" not in text.lower()


def is_noindex_page(path: Path) -> bool:
    """True when the document asks crawlers not to index it."""
    text = path.read_text(encoding="utf-8", errors="replace")[:16000]
    return bool(ROBOTS_NOINDEX_RE.search(text))


def sitemap_lastmod(path: Path) -> str:
    """ISO date from mtime, or today when the checkout has epoch/placeholder stamps."""
    mtime = datetime.fromtimestamp(path.stat().st_mtime, tz=timezone.utc).date()
    if mtime.year < 2020:
        return datetime.now(timezone.utc).date().isoformat()
    return mtime.isoformat()


def sitemap_priority(relative: PurePosixPath) -> str:
    posix = relative.as_posix()
    if posix == "index.html":
        return "1.0"
    if posix in {
        "forward-deployed-ai-engineering.html",
        "lamprey-woven-security-governance.html",
        "solutions.html",
    }:
        return "0.9"
    if posix in {
        "faq.html",
        "contact.html",
        "resources.html",
        "blog.html",
        "on-premises-ai-cost-comparison.html",
        "government.html",
        "tribal-nations.html",
        "education.html",
        "casino-gaming.html",
    }:
        return "0.8"
    if posix in {"privacy.html", "terms.html"}:
        return "0.3"
    return "0.7"


def sitemap_changefreq(relative: PurePosixPath) -> str:
    posix = relative.as_posix()
    if posix in {"index.html", "blog.html"}:
        return "weekly"
    if posix in {"privacy.html", "terms.html"}:
        return "yearly"
    return "monthly"


def public_loc(relative: PurePosixPath) -> str:
    path = relative.as_posix()
    if path == "index.html":
        path = ""
    elif path == "broadwing-eoc/download.html":
        path = path.removesuffix(".html")
    return f"https://islandmountain.io/{path}"


HOMEPAGE_MD_TOKEN_DIVISOR = 4
HOMEPAGE_MD_CF_CONFIG = ROOT / "tools" / "cloudflare-homepage-markdown-negotiation.json"
HOMEPAGE_MD_FORBIDDEN = (
    "$",
    "Summit",
    "Landfall",
    "Citadel",
    "casino-301",
    "LLC",
    "\u2014",
    "\u2013",
)


def homepage_markdown_token_count(text: str) -> int:
    """Conventional English token estimate: ceil(character_count / 4)."""
    return (len(text) + HOMEPAGE_MD_TOKEN_DIVISOR - 1) // HOMEPAGE_MD_TOKEN_DIVISOR


def validate_homepage_markdown(path: Path) -> None:
    """Keep the homepage twin prose-only and in lockstep with the Tokens header."""
    text = path.read_text(encoding="utf-8")
    if not text.lstrip().startswith("# Island Mountain"):
        raise SystemExit("index.md must start with '# Island Mountain'")
    for needle in HOMEPAGE_MD_FORBIDDEN:
        if needle in text:
            raise SystemExit(f"index.md must omit {needle!r}")
    if re.search(r"\bactually\b", text, re.IGNORECASE):
        raise SystemExit("index.md must omit the word 'actually'")
    tokens = homepage_markdown_token_count(text)
    try:
        data = load_json(HOMEPAGE_MD_CF_CONFIG.read_text(encoding="utf-8"))
    except (OSError, JSONDecodeError) as exc:
        raise SystemExit(f"homepage markdown Cloudflare config is unreadable: {exc}") from exc
    header_tokens = None
    for rule in data.get("rules") or []:
        headers = (rule.get("action_parameters") or {}).get("headers") or {}
        tokens_header = headers.get("Tokens") or {}
        if tokens_header.get("value") is not None:
            header_tokens = tokens_header.get("value")
            break
    if str(header_tokens) != str(tokens):
        raise SystemExit(
            f"Tokens header {header_tokens!r} must equal ceil(len(index.md)/4)={tokens}"
        )


def validate_api_catalog(path: Path) -> None:
    """Keep the RFC 9727 placeholder parseable, price-free, and API-free."""
    try:
        data = load_json(path.read_text(encoding="utf-8"))
    except JSONDecodeError as exc:
        raise SystemExit(f"api-catalog is not valid JSON: {exc}") from exc
    linkset = data.get("linkset") if isinstance(data, dict) else None
    if not isinstance(linkset, list) or not linkset:
        raise SystemExit("api-catalog must be an RFC 9727 linkset object")
    for entry in linkset:
        if isinstance(entry, dict) and entry.get("item"):
            raise SystemExit("api-catalog is a placeholder; do not invent API item targets")
    text = path.read_text(encoding="utf-8")
    if "$" in text or "Summit" in text or "Landfall" in text or "Citadel" in text:
        raise SystemExit("api-catalog must stay price-free and omit retired product names")


def validate_pages_upload() -> None:
    """Fail if the Pages upload would drop .well-known / .nojekyll.

    Skip when pages.yml is missing or a zero-byte placeholder (the
    missing-asset-gate materializes non-text files that way).
    """
    workflow = ROOT / ".github" / "workflows" / "pages.yml"
    if not workflow.is_file():
        return
    text = workflow.read_text(encoding="utf-8")
    if "upload-pages-artifact" not in text:
        return
    if "include-hidden-files: true" not in text:
        raise SystemExit(
            "pages.yml must set include-hidden-files: true on "
            "upload-pages-artifact; otherwise .well-known/api-catalog is "
            "stripped from the publish tarball"
        )


def write_sitemaps(output: Path, copied: set[PurePosixPath]) -> tuple[int, int]:
    """Write a comment-free XML sitemap and a text sitemap of living public URLs."""
    entries: list[tuple[str, str, str, str]] = []
    for relative in sorted(copied, key=lambda item: item.as_posix()):
        if relative.suffix.lower() != ".html":
            continue
        if relative.name.lower().startswith("google"):
            continue
        if relative.as_posix() in SITEMAP_EXCLUDE or relative.name in SITEMAP_EXCLUDE:
            continue
        source = output.joinpath(*relative.parts)
        if is_redirect_page(source) or is_noindex_page(source):
            continue
        lastmod = sitemap_lastmod(source)
        entries.append(
            (
                public_loc(relative),
                lastmod,
                sitemap_changefreq(relative),
                sitemap_priority(relative),
            )
        )

    xml_lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        f'<urlset xmlns="{SITEMAP_NS}">',
    ]
    for loc, lastmod, changefreq, priority in entries:
        xml_lines.extend(
            (
                "  <url>",
                f"    <loc>{html.escape(loc, quote=True)}</loc>",
                f"    <lastmod>{lastmod}</lastmod>",
                f"    <changefreq>{changefreq}</changefreq>",
                f"    <priority>{priority}</priority>",
                "  </url>",
            )
        )
    xml_lines.append("</urlset>")
    xml_lines.append("")
    xml_text = "\n".join(xml_lines)
    (output / "sitemap.xml").write_text(xml_text, encoding="utf-8")
    (output / "sitemap.txt").write_text(
        "".join(f"{loc}\n" for loc, _, _, _ in entries), encoding="utf-8"
    )

    parsed = ET.fromstring(xml_text)
    found = parsed.findall(f"{{{SITEMAP_NS}}}url/{{{SITEMAP_NS}}}loc")
    if len(found) != len(entries):
        raise SystemExit("generated sitemap.xml failed XML validation")
    return len(entries), len(xml_text)


def discover_urls(source: Path, relative: PurePosixPath) -> list[tuple[str, bool]]:
    text = source.read_text(encoding="utf-8")
    if source.suffix.lower() == ".html":
        parser = ResourceParser()
        parser.feed(text)
        urls = list(parser.urls)
        for block in SCRIPT_BODY_RE.findall(text):
            urls.extend((match.group(2), True) for match in JS_ASSET_RE.finditer(block))
        return urls
    if source.suffix.lower() == ".css":
        return [(match.group(2), True) for match in CSS_URL_RE.finditer(text)]
    if source.suffix.lower() == ".js":
        return [(match.group(2), True) for match in JS_ASSET_RE.finditer(text)]
    return []


def main() -> int:
    args = parse_args()
    output = args.output.resolve()
    if output == ROOT or ROOT in output.parents:
        raise SystemExit("output must be outside the repository root")
    if output.exists():
        raise SystemExit(f"output already exists: {output}")
    output.mkdir(parents=True)

    pending: list[PurePosixPath] = []
    copied: set[PurePosixPath] = set()
    missing_resources: list[str] = []

    def copy(relative: PurePosixPath) -> None:
        if relative in copied:
            return
        source = ROOT.joinpath(*relative.parts)
        if not source.is_file():
            raise FileNotFoundError(relative)
        destination = output.joinpath(*relative.parts)
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, destination)
        copied.add(relative)
        if source.suffix.lower() in TEXT_SUFFIXES:
            pending.append(relative)

    for name in REQUIRED_ROOT_FILES:
        copy(PurePosixPath(name))
    validate_homepage_markdown(output / "index.md")
    validate_api_catalog(output / ".well-known" / "api-catalog")
    validate_pages_upload()
    for name in REQUIRED_ASSETS:
        copy(PurePosixPath(name))
    for pattern in SEED_PATTERNS:
        for source in sorted(ROOT.glob(pattern)):
            if source.is_file():
                copy(PurePosixPath(source.relative_to(ROOT).as_posix()))

    while pending:
        relative = pending.pop()
        source = ROOT.joinpath(*relative.parts)
        for raw_url, required in discover_urls(source, relative):
            target = local_path(raw_url, relative)
            if target is None or target in copied:
                continue
            target_source = ROOT.joinpath(*target.parts)
            if target_source.is_file():
                copy(target)
            elif required and target.suffix.lower() not in {".html", ".htm"}:
                missing_resources.append(f"{relative}: {raw_url}")

    forbidden = sorted(
        path.name for path in output.iterdir()
        if path.name in FORBIDDEN_TOP_LEVEL or path.name.endswith(".bak")
    )
    if forbidden:
        raise SystemExit(f"forbidden artifact paths: {', '.join(forbidden)}")
    if missing_resources:
        raise SystemExit("missing local resources:\n" + "\n".join(sorted(set(missing_resources))))

    text_files = sorted(path for path in output.rglob("*") if path.suffix.lower() in TEXT_SUFFIXES)
    for path in text_files:
        text = path.read_text(encoding="utf-8")
        relative = path.relative_to(output)
        if "\0" in text:
            raise SystemExit(f"NUL byte in text asset: {relative}")
        is_google_verification = path.name.lower().startswith("google")
        if path.suffix.lower() == ".html" and not is_google_verification and "</html>" not in text.lower():
            raise SystemExit(f"HTML document is missing </html>: {relative}")

    html_files = sorted(output.rglob("*.html"))
    url_count, sitemap_bytes = write_sitemaps(output, copied)
    copied.add(PurePosixPath("sitemap.txt"))

    byte_count = sum(path.stat().st_size for path in output.rglob("*") if path.is_file())
    print(
        f"Built curated Pages artifact: {len(copied)} files, "
        f"{len(html_files)} HTML documents, {byte_count / 1024 / 1024:.2f} MiB, "
        f"{url_count} sitemap URLs ({sitemap_bytes} bytes)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
