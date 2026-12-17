"""Capture the tab "How a disc works": the solid disc at an angle, from the front, from the
side, and halfway through a drag; the parts with the mouth marked; the left and right discs
at depths 0 and 2; the four discs with the key that fits and with the key off at one disc;
and the whole panel.

For each width it reports how far the page scrolls sideways (0 is expected), any errors
from the page, the smallest size text in the drawings is drawn at (px), and text in the
drawings that overlaps other text. Requires an existing Python Playwright installation
and its browsers. No dependencies are installed and no external requests are allowed.
Usage: python scripts/capture-disc-tab.py --out DIR [--width 390] [--lang ja]
       [--theme light] [--browser chromium]
"""
from argparse import ArgumentParser
import json
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

CHECK = """() => {
  const svgs = ['disc-solid', 'disc-parts', 'swing-L', 'swing-R', 'disc-stack'].map(id => document.getElementById(id));
  let smallest = Infinity; const overlaps = [];
  for (const svg of svgs) {
    const texts = [...svg.querySelectorAll('text')];
    for (const t of texts) {
      const size = t.getScreenCTM().a * Number(t.getAttribute('font-size'));
      smallest = Math.min(smallest, size);
    }
    const boxes = texts.map(t => t.getBoundingClientRect());
    boxes.forEach((a, i) => boxes.forEach((b, j) => {
      if (j > i && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlaps.push(svg.id + ': ' + texts[i].textContent + ' / ' + texts[j].textContent);
    }));
  }
  return { smallest: Number.isFinite(smallest) ? +smallest.toFixed(1) : null, overlaps };
}"""


def main():
    root = Path(__file__).resolve().parent.parent
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, required=True, help='Output directory for the PNG files.')
    parser.add_argument('--width', type=int, default=390)
    parser.add_argument('--lang', default='ja', choices=['ja', 'en'])
    parser.add_argument('--theme', default='light', choices=['light', 'dark'])
    parser.add_argument('--browser', default='chromium', choices=['chromium', 'firefox', 'webkit'])
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = getattr(playwright, args.browser).launch()
        try:
            context = browser.new_context(viewport={'width': args.width, 'height': 900}, color_scheme=args.theme, reduced_motion='reduce')
            context.route('**/*', lambda route: route.continue_() if urlparse(route.request.url).scheme in ('file', 'data') else route.abort())
            page = context.new_page()
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
            page.goto((root / 'index.html').as_uri() + '?lang=' + args.lang)
            expect(page.locator('#tab-disc')).to_have_attribute('aria-selected', 'true')
            page.evaluate("document.querySelector('.tabs').style.position = 'static'")
            panel = page.locator('#panel-disc')
            cards = page.locator('#panel-disc > .card')
            prefix = f'{args.lang}-{args.theme}-{args.width}-{args.browser}'
            widths = {}

            def shot(index, name, locator):
                page.mouse.move(0, 0)
                widths[name] = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
                locator.screenshot(path=str(args.out / f'{prefix}-{index}-{name}.png'), caret='initial')

            shot(0, 'panel', panel)
            for view in ('oblique', 'front', 'side'):
                page.locator('#disc-view-' + view).click()
                expect(panel).to_have_attribute('data-view', view)
                shot(1, 'solid-' + view, cards.nth(0))
            page.locator('#disc-view-reset').click()
            # Halfway through a drag: the pointer is still down.
            box = page.locator('#disc-solid').bounding_box()
            x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
            page.mouse.move(x, y)
            page.mouse.down()
            page.mouse.move(x + box['width'] * .18, y - box['height'] * .12, steps=6)
            expect(panel).to_have_attribute('data-view', 'custom')
            cards.nth(0).screenshot(path=str(args.out / f'{prefix}-1-solid-dragging.png'), caret='initial')
            page.mouse.up()
            page.locator('#part-mouth').click()
            expect(panel).to_have_attribute('data-part', 'mouth')
            shot(2, 'parts-mouth', cards.nth(1))
            shot(2, 'solid-mouth', cards.nth(0))
            page.locator('#part-mouth').click()
            for depth in (0, 2):
                page.locator(f'#depth-{depth}').click()
                expect(panel).to_have_attribute('data-depth', str(depth))
                shot(3, f'swing-{depth}', cards.nth(2))
            for key in ('fit', 'wrong'):
                page.locator('#stack-' + key).click()
                expect(panel).to_have_attribute('data-stack-key', key)
                shot(4, 'stack-' + key, cards.nth(3))
            check = page.evaluate(CHECK)
            # Switching tabs keeps the width of the page and the row of tabs.
            tabs = page.locator('.tabs').bounding_box()
            page.locator('#tab-key').click()
            tabs_key = page.locator('.tabs').bounding_box()
            page.locator('#tab-disc').click()
            print(json.dumps({'browser': args.browser, 'width': args.width, 'lang': args.lang, 'theme': args.theme,
                              'overflow': max(widths.values()), 'errors': errors, 'smallest_text': check['smallest'],
                              'overlaps': check['overlaps'], 'tabs_moved': any(abs(tabs[k] - tabs_key[k]) >= 1 for k in ('x', 'width', 'height'))}, ensure_ascii=False))
            context.close()
        finally:
            browser.close()


if __name__ == '__main__':
    main()
