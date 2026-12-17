"""Capture the key tab in these states: key B chosen but not yet in the lock (with the drag
hint), key B all the way in, key A all the way in (disc 5 from the front), key B turned 90
degrees, key A turned without the locking bar, and "Make your own key" opened.

For each state it also reports how far the page scrolls sideways (0 is expected), any
errors from the page, and problems in the layout of the drawings (frames that run past the
stacked drawing or into the front view, titles on a frame, text on the key or the bar). With
--mid-turn it also captures the plug stopped at about 5 degrees, while the locking bar is going
in; with --stop, key A tried with the bar, held where the bar meets the lower edge of disc 5. It
also reports the size the text of the stacked drawing is drawn at (px), and the smallest text
of either drawing over all the states, with its words. Requires an existing Python Playwright installation and its browsers.
No dependencies are installed and no external requests are allowed.
Usage: python scripts/capture-screenshots.py --out assets [--width 1280] [--lang ja en]
       [--theme light] [--browser chromium]
"""
from argparse import ArgumentParser
import json
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

STATES = ('no-key', 'key-b', 'key-a-front', 'key-b-turned', 'no-bar-key-a-turned', 'make-key')


def overflow(page):
    return page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')


# Boxes on the screen: the two lock frames and the two titles must lie inside the stacked
# drawing with a margin, clear of each other, of the numbers, and of the front view.
GEOMETRY = """() => {
  const box = el => el.getBoundingClientRect();
  const stack = document.getElementById('stack'), front = document.getElementById('front');
  // The plug at rest, or turned no further than where a key that does not fit stops it (about 7 degrees).
  const stopped = Number(document.getElementById('panel-key').dataset.angle) <= 7.5;
  if (!stack.getClientRects().length) return [];
  const s = box(stack), q = sel => stack.querySelector(sel);
  const parts = { side: q('[data-part=housing-side]'), top: q('[data-part=housing-top]'), titleSide: q('[data-part=title-side]'), titleTop: q('[data-part=title-top]') };
  const r = {}; for (const k in parts) r[k] = box(parts[k]);
  const numbers = [...stack.querySelectorAll('[data-part=disc-number]')].map(box);
  const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const inside = (a, m) => a.left >= s.left + m && a.right <= s.right - m && a.top >= s.top + m && a.bottom <= s.bottom - 1;
  const problems = [];
  for (const k of ['side', 'top']) if (!inside(r[k], 2)) problems.push(k + ' frame outside the drawing');
  for (const k of ['titleSide', 'titleTop']) if (!inside(r[k], 2)) problems.push(k + ' outside the drawing');
  if (hit(r.titleSide, r.side) || hit(r.titleTop, r.top) || hit(r.titleTop, r.side)) problems.push('title on a frame');
  if (hit(r.side, r.top)) problems.push('frames overlap');
  for (const n of numbers) if (hit(n, r.top) || hit(n, r.side) || hit(n, r.titleTop)) { problems.push('number on a frame or title'); break; }
  // No text of the side view on the locking bar (at the bottom of the plug); the 左・右
  // labels under the numbers clear of the rings, the frames, and each other; the drag hint
  // clear of the frame, the title, and the note on the edges.
  const bar = q('[data-part=bar-side] rect');
  if (bar) {
    const b = box(bar), bottom = r.side.bottom;
    for (const t of stack.querySelectorAll('text')) {
      if (t.closest('[data-part=bar-side]')) continue;
      const tb = box(t);
      if (tb.top < bottom && tb.width && hit(tb, b)) problems.push('text on the bar: ' + t.textContent);
    }
    // The frame of the chosen disc and the mark of a disc that holds up the bar stay off the bar
    // while the plug is at rest or stopped by a key that does not fit (further on, the bar rises
    // into the cuts and, seen from the side, up to the line of the key).
    if (stopped) for (const sel of ['[data-part=disc-frame]', '[data-part=blocking-mark] circle']) for (const n of stack.querySelectorAll(sel)) if (hit(box(n), b)) problems.push(sel + ' on the bar');
  }
  // The note on the turn (from 1024px) lies on neither the key seen edge-on nor the title.
  for (const t of stack.querySelectorAll('[data-part=turn-note] text')) {
    const tb = box(t);
    for (const k of stack.querySelectorAll('[data-part=key-edge-on] rect:not([fill=transparent])')) if (hit(tb, box(k))) problems.push('note on the key: ' + t.textContent);
    if (hit(tb, r.titleSide)) problems.push('note on the title');
  }
  // In the front view no two leaders cross, while the plug is at rest or stopped by a key that
  // does not fit (turned further, the parts move around the plug under the fixed labels).
  if (stopped && front.getClientRects().length) {
    const leaders = [...front.querySelectorAll('line[data-part$=leader]')].map(l => [[+l.getAttribute('x1'), +l.getAttribute('y1')], [+l.getAttribute('x2'), +l.getAttribute('y2')]]);
    const d = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    const cross = (a, b) => d(a[0], a[1], b[0]) * d(a[0], a[1], b[1]) < 0 && d(b[0], b[1], a[0]) * d(b[0], b[1], a[1]) < 0;
    leaders.forEach((a, i) => leaders.forEach((b, j) => { if (j > i && cross(a, b)) problems.push('leaders cross in the front view'); }));
  }
  const labels = [...stack.querySelectorAll('[data-part=side-label]')].map(box), rings = [...stack.querySelectorAll('[data-part=side-ring]')].map(box);
  labels.forEach((l, i) => {
    if (rings.some(g => hit(l, g)) || numbers.some(g => hit(l, g)) || hit(l, r.side) || hit(l, r.top) || hit(l, r.titleTop)) problems.push('side label ' + (i + 1) + ' overlaps');
    if (labels.some((o, j) => j !== i && hit(l, o))) problems.push('side labels overlap');
  });
  const hint = q('[data-part=drag-hint]');
  if (hint) {
    const h = box(hint), grow = { left: h.left - 4, right: h.right + 4, top: h.top - 4, bottom: h.bottom + 4 };
    for (const k of ['top', 'titleTop']) if (hit(grow, r[k])) problems.push('drag hint near ' + k);
    const note = q('[data-part=edge-name-right]');
    if (note && hit(grow, box(note))) problems.push('drag hint near the note on the edges');
  }
  if (front.getClientRects().length) {
    const f = box(front);
    if (f.left < s.right && f.top < s.bottom && s.top < f.bottom && f.left > s.left) {
      for (const k in r) if (r[k].right > f.left - 2) problems.push(k + ' reaches the front view');
    }
  }
  return problems;
}"""

# The smallest text drawn in the two drawings as they are now (px on the screen), with its words.
SMALLEST = """() => {
  let best = null;
  for (const id of ['stack', 'front']) {
    const svg = document.getElementById(id);
    if (!svg || !svg.getClientRects().length) continue;
    for (const t of svg.querySelectorAll('text')) {
      const size = +(t.getScreenCTM().a * Number(t.getAttribute('font-size'))).toFixed(1);
      if (!best || size < best.size) best = { size, text: t.textContent, drawing: id };
    }
  }
  return best;
}"""


def main():
    root = Path(__file__).resolve().parent.parent
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=root / 'assets', help='Output directory for the PNG files.')
    parser.add_argument('--width', type=int, default=1280)
    parser.add_argument('--lang', nargs='+', default=['ja', 'en'], choices=['ja', 'en'])
    parser.add_argument('--theme', default='light', choices=['light', 'dark'])
    parser.add_argument('--browser', default='chromium', choices=['chromium', 'firefox', 'webkit'])
    parser.add_argument('--no-images', action='store_true', help='Only check; do not save the PNG files.')
    parser.add_argument('--inset', action='store_true', help='Also capture the close-up of the front view (9-inset-turning at about 45 degrees from 1024px, 9-inset otherwise).')
    parser.add_argument('--stop', action='store_true', help='Also capture key A stopped by the bar (8-wrong-key-stop).')
    parser.add_argument('--mid-turn', action='store_true', help='Also capture the plug stopped at about 5 degrees (6-mid-turn).')
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    report = []
    with sync_playwright() as playwright:
        browser = getattr(playwright, args.browser).launch()
        try:
            for lang in args.lang:
                context = browser.new_context(viewport={'width': args.width, 'height': 1000}, color_scheme=args.theme, reduced_motion='reduce')
                context.route('**/*', lambda route: route.continue_() if urlparse(route.request.url).scheme in ('file', 'data') else route.abort())
                page = context.new_page()
                errors = []
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
                page.goto((root / 'index.html').as_uri() + '?lang=' + lang)
                expect(page.locator('html')).to_have_attribute('lang', lang)
                wide = args.width >= 1024
                panel = page.locator('#panel-key')
                card = page.locator('#panel-key > .card')
                widths = {}
                layout = []
                smallest = {}

                def measure(name):
                    widths[name] = overflow(page)
                    layout.extend(name + ': ' + p for p in page.evaluate(GEOMETRY))
                    small = page.evaluate(SMALLEST)
                    if small and (not smallest or small['size'] < smallest['size']):
                        smallest.update(small, state=name)

                def shot(index, name):
                    page.mouse.move(0, 0)
                    measure(name)
                    if not args.no_images:
                        # The sticky row of tabs would cover the top of a tall card while it scrolls.
                        page.evaluate("document.querySelector('.tabs').style.position = 'static'")
                        card.screenshot(path=str(args.out / f'{lang}-{args.theme}-{args.width}-{index}-{name}.png'), caret='initial')
                        page.evaluate("document.querySelector('.tabs').style.position = ''")

                # The page opens on "How a disc works"; this script captures the key tab.
                page.locator('#tab-key').click()
                page.locator('#key-B').click()
                expect(page.locator('[data-part=drag-hint]')).to_have_count(1)
                shot(1, STATES[0])
                page.locator('#key-action').click()
                expect(panel).to_have_attribute('data-insertion', '1')
                expect(page.locator('#alignment')).to_contain_text('9/9')
                shot(2, STATES[1])
                page.locator('#key-A').click()
                page.locator('#key-action').click()
                expect(panel).to_have_attribute('data-insertion', '1')
                expect(page.locator('#alignment')).to_contain_text('8/9')
                # Narrow screens keep the stacked drawing here, to show where cut 5 differs.
                expect(panel).to_have_attribute('data-selected', '5')
                shot(3, STATES[2])
                page.locator('#key-B').click()
                page.locator('#key-action').click()
                expect(panel).to_have_attribute('data-insertion', '1')
                page.locator('#turn-action').click()
                expect(panel).to_have_attribute('data-angle', '90')
                shot(4, STATES[3])
                page.locator('#turn-action').click()
                expect(panel).to_have_attribute('data-angle', '0')
                page.locator('#bar-off').click()
                expect(panel).to_have_attribute('data-bar', 'off')
                page.locator('#key-A').click()
                page.locator('#key-action').click()
                expect(panel).to_have_attribute('data-insertion', '1')
                page.locator('#turn-action').click()
                expect(panel).to_have_attribute('data-angle', '90')
                shot(5, STATES[4])
                page.locator('#turn-action').click()
                expect(panel).to_have_attribute('data-angle', '0')
                page.locator('#bar-on').click()
                page.locator('#key-B').click()
                page.locator('#key-edit summary').click()
                expect(page.locator('#cut-0')).to_be_visible()
                shot(7, STATES[5])
                page.locator('#key-edit summary').click()
                if args.mid_turn:
                    # Without reduced motion, at the slow speed: turn, then stop at about 5 degrees.
                    page.emulate_media(reduced_motion='no-preference')
                    page.locator('#bar-on').click()
                    page.locator('#key-B').click()
                    page.locator('#speed').evaluate("e => { e.value = 'slow'; e.dispatchEvent(new Event('change')); }")
                    page.locator('#key-action').click()
                    expect(panel).to_have_attribute('data-insertion', '1', timeout=10000)
                    angle = 0.0
                    for _ in range(5):
                        page.locator('#turn-action').click()
                        page.wait_for_timeout(150)
                        page.locator('#turn-action').click()
                        angle = float(panel.get_attribute('data-angle'))
                        if 3 <= angle <= 8:
                            break
                        page.locator('#reset').evaluate('e => e.click()')
                        page.locator('#key-action').click()
                        expect(panel).to_have_attribute('data-insertion', '1', timeout=10000)
                    measure('mid-turn')
                    if not args.no_images:
                        card.screenshot(path=str(args.out / f'{lang}-{args.theme}-{args.width}-6-mid-turn.png'), caret='initial')
                    print(f'mid-turn angle {angle:.1f}')
                if args.inset:
                    page.emulate_media(reduced_motion='no-preference')
                    page.locator('#speed').evaluate("e => { e.value = 'slow'; e.dispatchEvent(new Event('change')); }")
                    if panel.get_attribute('data-angle') != '0':
                        page.locator('#turn-action').click()
                        expect(panel).to_have_attribute('data-angle', '0', timeout=10000)
                    page.locator('#bar-on').click()
                    page.locator('#key-B').click()
                    page.locator('#key-action').click()
                    expect(panel).to_have_attribute('data-insertion', '1', timeout=10000)
                    if wide:
                        page.locator('#turn-action').click()
                        while float(panel.get_attribute('data-angle')) < 45:
                            page.wait_for_timeout(5)
                        page.locator('#turn-action').click()
                        name = '9-inset-turning'
                    else:
                        page.locator('#view-front').click()
                        name = '9-inset'
                    measure(name)
                    if not args.no_images:
                        page.evaluate("document.querySelector('.tabs').style.position = 'static'")
                        card.screenshot(path=str(args.out / f'{lang}-{args.theme}-{args.width}-{name}.png'), caret='initial')
                        page.evaluate("document.querySelector('.tabs').style.position = ''")
                    print('inset at', panel.get_attribute('data-angle'), 'title', page.evaluate("(() => { const t = document.querySelector('#front [data-part=inset-title]'); return +(t.getScreenCTM().a * Number(t.getAttribute('font-size'))).toFixed(1); })()"))
                if args.stop:
                    # Key A with the bar: the plug turns a little and holds before it springs back.
                    page.emulate_media(reduced_motion='no-preference')
                    page.locator('#speed').evaluate("e => { e.value = 'slow'; e.dispatchEvent(new Event('change')); }")
                    if panel.get_attribute('data-angle') != '0':
                        # Stopped partway by the close-up: finish the turn, then turn back.
                        page.locator('#turn-action').click()
                        expect(panel).to_have_attribute('data-angle', '90', timeout=10000)
                        page.locator('#turn-action').click()
                        expect(panel).to_have_attribute('data-angle', '0', timeout=10000)
                    page.locator('#bar-on').click()
                    page.locator('#key-A').click()
                    page.locator('#key-action').click()
                    expect(panel).to_have_attribute('data-insertion', '1', timeout=10000)
                    page.locator('#turn-action').click()
                    expect(panel).to_have_attribute('data-phase', 'tryHold', timeout=10000)
                    measure('wrong-key-stop')
                    if not args.no_images:
                        page.evaluate("document.querySelector('.tabs').style.position = 'static'")
                        card.screenshot(path=str(args.out / f'{lang}-{args.theme}-{args.width}-8-wrong-key-stop.png'), caret='initial')
                        page.evaluate("document.querySelector('.tabs').style.position = ''")
                    print('stopped at', panel.get_attribute('data-angle'))
                    expect(panel).to_have_attribute('data-phase', 'inserted', timeout=10000)
                    expect(page.locator('#reason')).to_contain_text('5')
                # The size the text of the stacked drawing is drawn at.
                if page.locator('#view-stack').is_visible():
                    page.locator('#view-stack').click()
                fonts = page.evaluate("""() => { const s = document.getElementById('stack'); if (!s.getClientRects().length) return null;
                  const size = el => +(el.getScreenCTM().a * Number(el.getAttribute('font-size'))).toFixed(1);
                  return { title: size(s.querySelector('[data-part=title-side]')), side: size(s.querySelector('[data-part=side-label]')),
                    number: size(s.querySelector('[data-disc-select] text')), note: size(s.querySelector('[data-part=edge-name-right]')),
                    bar: size(s.querySelector('[data-part=bar-name]')) }; }""")
                report.append({'browser': args.browser, 'fonts': fonts, 'smallest_text': smallest, 'width': args.width, 'lang': lang, 'theme': args.theme,
                               'overflow': max(widths.values()), 'errors': len(errors), 'layout': layout, 'messages': errors})
                context.close()
        finally:
            browser.close()
    print(json.dumps(report, ensure_ascii=False))


if __name__ == '__main__':
    main()
