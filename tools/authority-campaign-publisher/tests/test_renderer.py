import hashlib
import json
import re
from html.parser import HTMLParser
from pathlib import Path

import pytest

from island_mountain_publisher.manifest import compile_manifest
from island_mountain_publisher.renderer import RenderError, _render_markdown_subset, render_article


class StructuralParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.tags: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.tags.append(tag)


@pytest.fixture(scope="session")
def manifest(repository_root: Path, campaign_root: Path, cards_root: Path):
    return compile_manifest(repository_root, campaign_root, cards_root)


@pytest.fixture(scope="session")
def template_path(repository_root: Path) -> Path:
    return (
        repository_root / "tools" / "authority-campaign-publisher" / "templates" / "blog-post.html"
    )


@pytest.mark.parametrize("campaign_id", ["p03", "p06", "p08", "p07"])
def test_f1_f3_f6_f8_golden_render_is_stable(
    manifest,
    template_path: Path,
    campaign_id: str,
) -> None:
    item = next(item for item in manifest.items if item.campaign.campaign_id == campaign_id)
    first = render_article(item, template_path)
    second = render_article(item, template_path)

    assert first.html == second.html
    assert first.html.count(b'href="tel:+18016091130"') == 3
    assert hashlib.sha256(first.html).hexdigest() == GOLDEN_SHA256[campaign_id]


def test_render_has_complete_safe_metadata_and_source_fingerprint(
    manifest, template_path: Path
) -> None:
    item = manifest.items[2]
    rendered = render_article(item, template_path)
    text = rendered.html.decode("utf-8")
    parser = StructuralParser()
    parser.feed(text)
    json_ld = re.findall(
        r'<script type="application/ld\+json">\s*(.*?)\s*</script>', text, re.DOTALL
    )

    assert text.rstrip().endswith("</html>")
    assert "\x00" not in text
    assert f'data-campaign-id="{item.campaign.campaign_id}"' in text
    assert f'data-content-sha256="{item.content_sha256}"' in text
    assert f'<link rel="canonical" href="{item.blog_url}">' in text
    assert '<meta name="author" content="Basho Parks">' in text
    assert '<meta property="og:type" content="article">' in text
    assert '<meta name="twitter:card" content="summary_large_image">' in text
    assert {"html", "head", "body", "nav", "article", "footer", "ul", "li"} <= set(
        parser.tags
    )
    assert len(json_ld) == 3
    assert {json.loads(value)["@type"] for value in json_ld} == {
        "BlogPosting",
        "BreadcrumbList",
        "WebPage",
    }
    assert "../../../" not in text
    assert not re.search(r"\$[0-9][0-9,]*", text)


def test_hashtags_are_separate_and_copy_is_html_escaped(manifest, template_path: Path) -> None:
    item = manifest.items[2]
    rendered = render_article(item, template_path).html.decode("utf-8")
    article = re.search(r'<article class="article-body".*?>(.*?)</article>', rendered, re.DOTALL)

    assert article is not None
    assert "#DataCenterOperations" not in article.group(1)
    assert "#DataCenterOperations" in rendered
    escaped, hashtags = _render_markdown_subset(
        "A <script>alert(1)</script> & exact paragraph.\n\n#SafeTag #SecondTag"
    )
    assert escaped == "<p>A &lt;script&gt;alert(1)&lt;/script&gt; &amp; exact paragraph.</p>"
    assert hashtags == ("#SafeTag", "#SecondTag")


def test_generated_article_is_ready_for_search(manifest, template_path: Path) -> None:
    item = manifest.items[2]
    source = render_article(item, template_path).html.decode()
    assert source.count('class="ai-summary"') == 1
    assert source.index('class="article-nav"') < source.index('class="ai-summary"')
    assert source.index('class="ai-summary"') < source.index("</main>") < source.index("<footer")
    assert "hero-mountain" not in source and "hero-blog" not in source
    assert f'/images/articles/{Path(item.blog_path).stem}-v1.svg' in source
    assert f"{item.blog_url}#article" in source
    assert f"{item.blog_url}#page" in source


@pytest.mark.parametrize("suffix, description", [(".jpg", "preview"), (".svg", "drawing")])
def test_missing_article_art_is_rejected(
    manifest, template_path: Path, monkeypatch, suffix: str, description: str
) -> None:
    item = manifest.items[2]
    is_file = Path.is_file
    monkeypatch.setattr(Path, "is_file", lambda p: p.suffix != suffix and is_file(p))
    with pytest.raises(RenderError, match=f"missing article {description}"):
        render_article(item, template_path)


GOLDEN_SHA256 = {
    "p03": "78b8c17ecb9aaca48521e204201b2fbd3b97a2304ad1440986b85cbbe60af886",
    "p06": "90e44ab39676286aeda7f479e7ad4ee5e3ef51d991674f6fa6eadc1680f9f80d",
    "p07": "ad968b71ff94b572d33b8174d62f32f46072360428307358b90bc05f4d2aa1bc",
    "p08": "098c11b2cc7b3875b3b2653966d8f99b965902b057242509c0423b251cd8db12",
}
