// Refresh the small first-paint stylesheet after changing the header or hero.
// With Playwright and esbuild on NODE_PATH, run from the repository root:
//   node tools/homepage-critical.cjs > .tmp/home-critical.css
//   sed -i '/<style id="home-critical">/r .tmp/home-critical.css
//           /<style id="home-critical">/,/<\/style>/{ /<style/!{ /<\/style>/!d; }; }' index.html
// The shipped page is static. This authoring tool never contacts the site.
const fs = require('node:fs');
const { chromium } = require('playwright');
const { transformSync } = require('esbuild');

async function extract() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
  try {
    const page = await browser.newPage({ javaScriptEnabled: false });
    await page.route('**/*', route => route.abort());
    const html = fs.readFileSync('index.html', 'utf8');
    const files = Array.from(html.matchAll(/<link rel="stylesheet" href="\/?(css\/[\w.-]+\.css)/g), m => m[1]);
    // The navbar stylesheet already blocks first paint. Its photo URLs are relative to the CSS file.
    const sources = [...new Set(files)]
      .filter(file => file !== 'css/site-audiences.css')
      .map(file => fs.readFileSync(file, 'utf8'));
    await page.setContent(html.slice(0, html.indexOf('</section>')) + '</section></main></body></html>');
    const css = await page.evaluate(sheets => {
      document.documentElement.classList.add('js');
      // Match the first section and both navigations, even across breakpoints.
      function collect(rules) {
        let text = '';
        for (const rule of rules) {
          if (rule instanceof CSSMediaRule || rule instanceof CSSSupportsRule) {
            const inner = collect(rule.cssRules);
            if (inner) text += rule.cssText.split('{')[0] + '{' + inner + '}';
          } else if (rule instanceof CSSStyleRule) {
            const selector = rule.selectorText
              .replace(/(^|,\s*)::[\w-]+/g, '$1*')
              .replace(/::[\w-]+/g, '');
            // Leave the archive entries hidden from the start. Otherwise the
            // browser lays out dozens of extra posts before home-em.css arrives.
            const archive = selector.includes('.night-notes') && rule.style.display === 'none';
            // The shared emblem rule also absolutely positions the footer badge.
            // Its containing block must ship with it, even outside the header sample.
            const badge = selector === '.site-signature-panel';
            if (archive || badge || (selector && document.querySelector(selector))) text += rule.cssText;
          }
        }
        return text;
      }
      return sheets.map(source => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(source);
        return collect(sheet.cssRules);
      }).join('\n');
    }, sources);
    if (!css.includes('.storm-title') || !css.includes('.navbar') || css.includes('url(')) {
      throw new Error('Check first-screen selectors and rebase any relative URLs before inlining.');
    }
    process.stdout.write(transformSync(css, { loader: 'css', minify: true }).code);
  } finally {
    await browser.close();
  }
}

extract().catch(error => { console.error(error); process.exitCode = 1; });
