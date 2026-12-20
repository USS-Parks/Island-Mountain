"""Validate the eligible Pages output and exercise the campaign article shell."""

from __future__ import annotations

import argparse
import html
import json
import re
import xml.etree.ElementTree as ET
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

ORIGIN = "https://islandmountain.io"
TEMPLATES = Path(__file__).parent / "authority-campaign-publisher" / "templates"


def require(condition: object, message: str) -> None:
    if not condition:
        raise ValueError(message)


def local_path(root: Path, url: str) -> Path:
    require(url.startswith(ORIGIN + "/"), f"foreign origin in {url!r}")
    path = urlsplit(url).path
    require(".." not in path.split("/") and not path.startswith("//") and "\\" not in path,
            f"invalid path in {url!r}")
    if path == "/broadwing-eoc/download":
        path += ".html"
    return root / (path[1:] or "index.html")


class Page(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.tags = Counter()
        self.ids = Counter()
        self.meta = {}
        self.canonicals = []
        self.artwork = []
        self.title = ""
        self.heading = ""
        self.label = ""
        self.body = ""
        self.target = ""
        self.heading_id = ""
        self.summary_links = []
        self.entities = {}
        self.active = ""
        self.script = ""
        self.closed_dialog = False
        self.in_main = False
        self.in_summary = False
        self.after_answer = False
        self.before_footer = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.tags[tag] += 1
        if "id" in a:
            self.ids[a["id"]] += 1
        if self.before_footer and tag == "dialog" and "open" not in a:
            self.closed_dialog = True
        if self.before_footer and not self.closed_dialog and tag not in ("script", "style"):
            require(tag == "footer", "visible content between main and footer")
            self.before_footer = False
        if self.in_main:
            require(not self.after_answer, "content follows final summary")
        if tag == "main":
            self.in_main = True
        if "ai-summary" in (a.get("class") or "").split():
            require(self.in_main and tag == "section", "summary must be in main")
            self.tags["answer"] += 1
            self.in_summary = True
            self.target = a.get("aria-labelledby")
        if self.in_summary:
            require("hidden" not in a and a.get("aria-hidden") != "true", "hidden summary")
            if tag in ("h2", "span", "p"):
                self.active = tag
            if tag == "h2":
                self.heading_id = a.get("id")
                self.tags["question"] += 1
            if tag == "a":
                self.summary_links.append(a.get("href"))
        if tag == "title":
            self.active = tag
        if tag == "link" and a.get("rel") == "canonical":
            self.canonicals.append(a.get("href"))
        if tag == "meta":
            key = a.get("name") or a.get("property")
            if key and (key in ("description", "robots") or key.startswith(("og:", "twitter:"))):
                require(key not in self.meta, f"duplicate {key}")
                self.meta[key] = a.get("content", "")
        if tag == "img":
            require("alt" in a, "image missing alt")
            if "article-plate" in (a.get("class") or "").split():
                self.artwork.append(a)
        if tag == "nav" and a.get("aria-label") == "Breadcrumb":
            self.tags["trail"] += 1
        if tag == "script" and a.get("type") == "application/ld+json":
            self.active = "schema"
            self.script = ""

    def handle_data(self, data):
        if self.active == "title":
            self.title += data
        elif self.active == "schema":
            self.script += data
        elif self.active == "span":
            self.label += data
        elif self.active == "h2":
            self.heading += data
        elif self.active == "p":
            self.body += data
        elif self.after_answer and self.in_main:
            require(not data.strip(), "text follows final summary")

    def handle_endtag(self, tag):
        if tag == "dialog":
            self.closed_dialog = False
        if tag == "script" and self.active == "schema":
            value = json.loads(self.script)
            for entity in value.get("@graph", [value]):
                if "@id" in entity:
                    self.entities[entity["@id"]] = entity
            self.active = ""
        if tag == self.active:
            self.active = ""
        if tag == "section" and self.in_summary:
            self.in_summary = False
            self.after_answer = True
        if tag == "main":
            self.in_main = False
            self.before_footer = True


def check(root: Path, url: str, source: str) -> tuple[str, str]:
    doc = Page()
    doc.feed(source)
    doc.close()
    for key in ("title", "main", "h1", "answer", "question"):
        require(doc.tags[key] == 1, f"expected one {key}, found {doc.tags[key]}")
    require(doc.after_answer and not doc.before_footer and not doc.in_main, "unclosed layout")
    require(doc.label.strip() == "AI summary" and doc.heading.strip(), "missing answer label")
    require(doc.target and doc.heading_id == doc.target and doc.ids[doc.target] == 1,
            "unresolved answer heading")
    require(len(doc.summary_links) == 1 and doc.summary_links[0] and doc.body.strip(),
            "expected one contextual answer link")
    meta = doc.meta
    require("noindex" not in meta.get("robots", "").lower(), "excluded URL in sitemap")
    require(doc.canonicals == [url] and meta.get("og:url") == url, "wrong canonical")
    description = meta.get("description", "")
    require(0 < len(doc.title) <= 60 and 0 < len(description) <= 160, "title or description")
    preview = meta.get("og:image", "")
    for key, expected in (("title", doc.title), ("description", description),
                          ("image", preview), ("image:alt", meta.get("og:image:alt"))):
        require(expected and meta.get("og:" + key) == meta.get("twitter:" + key) == expected,
                f"missing or inconsistent social {key}")
    require(meta.get("twitter:card") == "summary_large_image"
            and meta.get("twitter:site") == "@IslandMountain_", "wrong social card")
    require(local_path(root, preview).is_file(), f"missing preview {preview}")
    page = doc.entities.get(url + "#page", {})
    require(page.get("primaryImageOfPage", {}).get("url") == preview, "wrong page image")
    if url != ORIGIN + "/":
        trail = doc.entities.get(url + "#breadcrumb", {})
        items = trail.get("itemListElement", [])
        require(doc.tags["trail"] == 1 and items and items[-1]["item"] == url,
                "missing breadcrumb pair")
    if url.startswith(ORIGIN + "/blog/"):
        article = doc.entities.get(url + "#article", {})
        require(article.get("mainEntityOfPage", {}).get("@id") == url + "#page"
                and article.get("isPartOf", {}).get("@id") == ORIGIN + "/blog.html#blog"
                and article.get("publisher", {}).get("@id") == ORIGIN + "/#organization"
                and article.get("author", {}).get("@id", "").startswith(ORIGIN + "/about.html#"),
                "broken article relationships")
        stem = re.escape(Path(url).stem)
        require(re.fullmatch(rf"/images/social/blog-{stem}-v\d+\.jpg", urlsplit(preview).path),
                "missing article-specific preview")
        require(len(doc.artwork) == 1, "expected one article drawing")
        art = doc.artwork[0]
        require(re.fullmatch(rf"/images/articles/{stem}-v\d+\.svg", art.get("src", ""))
                and art.get("width") == "640" and art.get("height") == "480"
                and art.get("alt", "").strip() and local_path(root, ORIGIN + art["src"]).is_file(),
                "invalid article drawing")
    return doc.title, description


def article_fixture(root: Path) -> None:
    """Exercise the real template without requiring campaign secrets or signing tools."""
    template = (TEMPLATES / "blog-post.html").read_text(encoding="utf-8")
    catalog = json.loads((TEMPLATES / "article-search.json").read_text(encoding="utf-8"))
    path, copy = next(iter(catalog.items()))
    url = ORIGIN + "/" + path
    fields = {"BLOG_URL": url, "TITLE": "Sample & field exercise", "SEARCH_TITLE": copy["title"],
              "IMAGE_ALT": copy["alt"], **{k.upper(): v for k, v in copy.items()}}
    tokens = {"WORD_COUNT": "42", "CAMPAIGN_ID": "fixture", "PUBLISH_DATE_ISO": "2026-12-20"}
    for name, value in fields.items():
        tokens[name + "_HTML"] = html.escape(value)
        tokens[name + "_JSON"] = json.dumps(value, ensure_ascii=False)[1:-1]
    tokens["ARTWORK_HTML"] = (
        f'<img class="article-plate" src="/images/articles/{Path(path).stem}-v1.svg" '
        f'width="640" height="480" alt="{html.escape(copy["alt"])}" fetchpriority="high">'
    )
    source = re.sub(r"\{\{([A-Z0-9_]+)\}\}", lambda m: tokens.get(m[1], "Sample"), template)
    source = source.replace("__ARTICLE_BODY_HTML__", "<p>Sample exercise</p>")
    check(root, url, source)
    for broken in (source.replace('class="ai-summary"', 'class="missing"'),
                   source.replace("</main>", "<p>Late text</p></main>"),
                   source.replace('class="article-plate"', 'class="missing"'),
                   source.replace(copy["image"], ORIGIN + "/images/missing.jpg")):
        try:
            check(root, url, broken)
        except ValueError:
            continue
        raise ValueError("invalid generated article accepted")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("artifact", type=Path)
    root = parser.parse_args().artifact
    urls = (root / "sitemap.txt").read_text(encoding="utf-8").splitlines()
    xml = ET.parse(root / "sitemap.xml")
    require(urls and len(set(urls)) == len(urls)
            and sorted(urls) == sorted(e.text for e in xml.findall(".//{*}loc")),
            "sitemaps disagree or contain duplicates")
    seen_titles, seen_descriptions = set(), set()
    for url in urls:
        try:
            title, description = check(root, url, local_path(root, url).read_text(encoding="utf-8"))
            require(title not in seen_titles, "duplicate title")
            require(description not in seen_descriptions, "duplicate description")
            seen_titles.add(title)
            seen_descriptions.add(description)
        except (ValueError, OSError) as exc:
            raise SystemExit(f"{url} — {exc}") from exc
    article_fixture(root)
    print(f"Search checks passed on {len(urls)} eligible pages and generated article fixtures.")


if __name__ == "__main__":
    main()
