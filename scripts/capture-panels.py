"""Check the six tabs and Help in real browsers. Playwright must already be installed.

python scripts/capture-panels.py --out DIR [--browser chromium firefox] [--widths 320 390 1280]
    [--langs ja en] [--themes light dark] [--tabs disc key tool count learn quiz help]
    [--url http://localhost:8000/] [--no-images | --readme]

By default, load the local index.html. Only local files and the chosen local server
are allowed. For each browser, width, language and theme, print one JSON report per
tab, save all reports in report.json and return a nonzero status on failure.
"""
from argparse import ArgumentParser
from itertools import product
import json
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit

from playwright.sync_api import sync_playwright, expect


TABS = ('disc', 'key', 'tool', 'count', 'learn', 'quiz', 'help')

CHECK = r"""help => {
  const root = help ? document.getElementById('help') : document.body;
  const html = document.documentElement;
  const boxes = [], overlaps = [], clipped = [];
  let smallest = null;
  const visible = el => !el.closest('details:not([open]) > :not(summary)') &&
    el.getClientRects().length && getComputedStyle(el).visibility === 'visible';
  const label = text => text.trim().replace(/\s+/g, ' ').slice(0, 45);
  // Measure rendered line fragments, not the bounding boxes of entire paragraphs.
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node; (node = walker.nextNode());) {
    const el = node.parentElement;
    if (!node.data.trim() || el.closest('svg,select,script,noscript,.sr-only') || !visible(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const line = parseFloat(getComputedStyle(el).lineHeight);
    for (const r of range.getClientRects()) {
      if (!r.width || !r.height) continue;
      // The font's unused ascent and descent can extend past the CSS line box.
      const inset = Number.isFinite(line) ? Math.max(0, (r.height-line)/2) : 0;
      const rect = {left:r.left, right:r.right, top:r.top+inset, bottom:r.bottom-inset};
      boxes.push({rect, text: label(node.data), node});
    }
  }
  // An SVG text box includes unused font ascent and descent. For a single line
  // use the ink bounds of the label at its actual baseline to check collisions.
  const canvas = document.createElement('canvas').getContext('2d');
  function ink(el, style, m) {
    if (el.children.length || !el.getNumberOfChars()) return el.getBoundingClientRect();
    canvas.font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(' ');
    const p = el.getStartPositionOfChar(0), b = canvas.measureText(el.textContent);
    const points = [];
    for (const x of [-b.actualBoundingBoxLeft, b.actualBoundingBoxRight])
      for (const y of [-b.actualBoundingBoxAscent, b.actualBoundingBoxDescent])
        points.push(new DOMPoint(p.x+x, p.y+y).matrixTransform(m));
    const xs = points.map(t => t.x), ys = points.map(t => t.y);
    return {left:Math.min(...xs), top:Math.min(...ys), right:Math.max(...xs), bottom:Math.max(...ys)};
  }
  // Use the transformed em height in CSS pixels, even for rotated SVG text.
  for (const el of root.querySelectorAll('svg text')) {
    if (!visible(el)) continue;
    const svg = el.ownerSVGElement, style = getComputedStyle(el);
    const name = svg.id || svg.getAttribute('data-figure') || svg.getAttribute('class');
    const text = label(el.textContent), transform = el.getScreenCTM();
    if (!text || !transform) continue;
    const r = ink(el, style, transform);
    const size = Math.hypot(transform.c, transform.d) * parseFloat(style.fontSize);
    if (!smallest || size < smallest.size) smallest = {size, drawing: name, text};
    const s = svg.getBoundingClientRect();
    if (r.left < s.left - 1 || r.right > s.right + 1 || r.top < s.top - 1 || r.bottom > s.bottom + 1)
      clipped.push(name + ': ' + text);
    boxes.push({rect:r, text:name + ': ' + text, node:el});
  }
  boxes.sort((a,b) => a.rect.top - b.rect.top);
  for (let i=0; i<boxes.length; ++i) {
    const a = boxes[i], r = a.rect;
    for (let j=i+1; j<boxes.length; ++j) {
      const b = boxes[j], s = b.rect;
      if (s.top >= r.bottom - 1) break;
      if (a.node === b.node) continue;
      if (Math.min(s.bottom, r.bottom) - s.top > 1 &&
          Math.min(s.right,r.right) - Math.max(s.left,r.left) > 1)
        overlaps.push(a.text + ' / ' + b.text);
    }
  }
  if (smallest) smallest.size = +smallest.size.toFixed(3);
  return {overflow:Math.max(html.scrollWidth-html.clientWidth, help ? root.scrollWidth-root.clientWidth : 0),
          smallest_text:smallest, overlaps, clipped, fragments:boxes.length};
}"""


def visit(page, name):
    if name == 'help':
        page.locator('#help-open').click()
        expect(page.locator('#help-close')).to_be_focused()
        panel = page.locator('#help')
    else:
        tab = page.locator('#tab-' + name)
        tab.click()
        expect(tab).to_have_attribute('aria-selected', 'true')
        panel = page.locator('#panel-' + name)
        expect(panel.locator('.pending')).to_have_count(0)
    expect(panel).to_be_visible()
    page.mouse.move(0, 0)
    page.evaluate("window.scrollTo(0, 0)")
    page.evaluate("document.fonts.ready")
    return panel


def capture_example(page, panel, name, path):
    """Show a whole experiment or the first row of a long reading panel."""
    if name == 'disc':
        panel = panel.locator('.disc-card').first
    elif name == 'key':
        page.locator('#key-B').click()
        page.locator('#key-action').click()
        expect(page.locator('#alignment')).to_contain_text('9/9')
        page.mouse.move(0, 0)
        page.evaluate("window.scrollTo(0, 0)")
    region = panel.bounding_box()
    if name == 'learn':
        cards = panel.locator('.cards-grid > *')
        first = cards.first.bounding_box()
        bottom = first['y'] + first['height']
        for card in cards.all()[1:]:
            box = card.bounding_box()
            if not box or box['y'] > first['y'] + 2:
                break
            bottom = max(bottom, box['y'] + box['height'])
        region['height'] = bottom - region['y'] + 4
    page.screenshot(path=path, full_page=True, clip=region)


def tool_positions(page):
    """Include viewport coordinates to catch forced scrolling as well as reflow."""
    return page.evaluate("""() => {
      const elements = document.querySelectorAll('#tool-steps, #tool-status, #tool-controls, #tool-controls button, #tool-disc, #tool-stage');
      return Object.fromEntries(Array.from(elements, el => {
        const {x, y, width, height} = el.getBoundingClientRect();
        return [el.id, [x, y, width, height]];
      }));
    }""")


def capture(browser, engine, args, width, lang, theme):
    target = args.url
    query = dict(parse_qsl(target.query), lang=lang)
    url = target._replace(query=urlencode(query)).geturl()
    context = browser.new_context(viewport={'width': width, 'height': 900},
                                  color_scheme=theme, reduced_motion='reduce')
    errors = []

    def local_only(route):
        request = urlsplit(route.request.url)
        if request.scheme == 'data' or (request.scheme, request.netloc) == (target.scheme, target.netloc):
            route.continue_()
        else:
            errors.append('Unexpected request to ' + request.netloc)
            route.abort()

    context.route('**/*', local_only)
    context.add_init_script("""window.violations = [];
      document.addEventListener('securitypolicyviolation', e => {
        window.violations.push(e.effectiveDirective + ': ' + e.blockedURI);
      });""")
    page = context.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    page.goto(url)
    expect(page.locator('html')).to_have_attribute('lang', lang)
    expect(page.locator('html')).to_have_attribute('data-theme', theme)
    tabs = page.locator('.tabs')
    start = tabs.bounding_box()
    folder = args.out / engine / f'{theme}-{width}' / lang
    if not args.no_images:
        folder.mkdir(parents=True, exist_ok=True)
    for name in args.tabs:
        panel = visit(page, name)
        result = page.evaluate(CHECK, name == 'help')
        current = tabs.bounding_box()
        moved = any(abs(start[k] - current[k]) >= 1 for k in ('x', 'width', 'height'))
        if not args.no_images:
            if args.readme and name != 'help':
                capture_example(page, panel, name, folder / f'screenshot{TABS.index(name)+1}.png')
            else:
                page.screenshot(path=folder / (name + '.png'), full_page=name != 'help')
        if name == 'tool':
            tension = page.locator('#tool-tension')
            controls = page.locator('#tool-controls')
            controls.evaluate("e => e.scrollIntoView({block:'center'})")
            # Measure from the painted position after the test scroll, before any input.
            page.evaluate("""() => new Promise(resolve =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))""")
            before = tool_positions(page)
            for pressed in ('true', 'false'):
                tension.click()
                expect(tension).to_have_attribute('aria-pressed', pressed)
                fixed = tabs.bounding_box()
                current = tool_positions(page)
                bottom = fixed['y'] + fixed['height']
                for key in ('tool-steps', 'tool-status', 'tool-controls', 'tool-stage'):
                    _, y, _, height = current[key]
                    if y < bottom - 1 or height <= 0:
                        result['overlaps'].append(f'{key} missing or covered after changing tension')
                    bottom = y + height
                for key, box in current.items():
                    if any(abs(value - start_value) >= 1 for value, start_value in zip(box, before[key])):
                        result['overlaps'].append(f'{key} moved after changing tension to {pressed}')
            page.evaluate('window.scrollTo(0, 0)')
        if name == 'help':
            page.keyboard.press('Escape')
            expect(panel).not_to_be_visible()
            expect(page.locator('#help-open')).to_be_focused()
        violations = page.evaluate('window.violations.splice(0)')
        too_small = result['smallest_text'] and result['smallest_text']['size'] < 10
        passed = not (result['overflow'] or result['overlaps'] or result['clipped'] or too_small
                      or moved or errors or violations or not result['fragments'])
        yield dict(browser=engine, width=width, lang=lang, theme=theme, tab=name, **result,
                   tabs_moved=moved, errors=errors.copy(), csp=violations, passed=passed)
        errors.clear()
    context.close()


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--url', type=urlsplit, default=(Path(__file__).resolve().parents[1] / 'index.html').as_uri())
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--tabs', nargs='+', choices=TABS, default=TABS)
    parser.add_argument('--widths', nargs='+', type=int, default=[320, 390, 1280])
    parser.add_argument('--browser', nargs='+', choices=['chromium', 'firefox', 'webkit'], default=['chromium', 'firefox'])
    parser.add_argument('--langs', nargs='+', choices=['ja', 'en'], default=['ja', 'en'])
    parser.add_argument('--themes', nargs='+', choices=['light', 'dark'], default=['light', 'dark'])
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--no-images', action='store_true', help='Check the layout only.')
    mode.add_argument('--readme', action='store_true', help='Save shorter examples for the README.')
    args = parser.parse_args()
    if not ((args.url.scheme == 'file' and not args.url.netloc) or
            (args.url.scheme in ('http', 'https') and args.url.hostname in ('localhost', '127.0.0.1', '::1'))):
        parser.error('Use a local file URL or a loopback HTTP server.')
    args.out.mkdir(parents=True, exist_ok=True)
    reports = []
    with sync_playwright() as playwright:
        for engine in args.browser:
            browser = getattr(playwright, engine).launch()
            try:
                for width, lang, theme in product(args.widths, args.langs, args.themes):
                    for report in capture(browser, engine, args, width, lang, theme):
                        reports.append(report)
                        print(json.dumps(report, ensure_ascii=False), flush=True)
            finally:
                browser.close()
    (args.out / 'report.json').write_text(json.dumps(reports, indent=2, ensure_ascii=False), encoding='utf-8')
    if not all(report['passed'] for report in reports):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
