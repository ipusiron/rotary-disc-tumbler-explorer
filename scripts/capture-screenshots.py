"""Capture the key tab in five states: no key, key B all the way in, key A all the way in
(disc 5 from the front), key B turned 90 degrees, and key A turned without the locking bar.

For each state it also reports how far the page scrolls sideways (0 is expected) and any
errors from the page. Requires an existing Python Playwright installation and its browsers.
No dependencies are installed and no external requests are allowed.
Usage: python scripts/capture-screenshots.py --out assets [--width 1280] [--lang ja en]
       [--theme light] [--browser chromium]
"""
from argparse import ArgumentParser
import json
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

STATES = ('no-key', 'key-b', 'key-a-front', 'key-b-turned', 'no-bar-key-a-turned')


def overflow(page):
    return page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')


def main():
    root = Path(__file__).resolve().parent.parent
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=root / 'assets', help='Output directory for the PNG files.')
    parser.add_argument('--width', type=int, default=1280)
    parser.add_argument('--lang', nargs='+', default=['ja', 'en'], choices=['ja', 'en'])
    parser.add_argument('--theme', default='light', choices=['light', 'dark'])
    parser.add_argument('--browser', default='chromium', choices=['chromium', 'firefox', 'webkit'])
    parser.add_argument('--no-images', action='store_true', help='Only check; do not save the PNG files.')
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

                def shot(index, name):
                    page.mouse.move(0, 0)
                    widths[name] = overflow(page)
                    if not args.no_images:
                        card.screenshot(path=str(args.out / f'{lang}-{args.theme}-{args.width}-{index}-{name}.png'), caret='initial')

                shot(1, STATES[0])
                page.locator('#key-B').click()
                page.locator('#key-action').click()
                expect(panel).to_have_attribute('data-insertion', '1')
                expect(page.locator('#alignment')).to_contain_text('9/9')
                shot(2, STATES[1])
                page.locator('#key-A').click()
                page.locator('#key-action').click()
                expect(panel).to_have_attribute('data-insertion', '1')
                expect(page.locator('#alignment')).to_contain_text('8/9')
                if not wide:
                    page.locator('#view-front').click()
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
                report.append({'browser': args.browser, 'width': args.width, 'lang': lang, 'theme': args.theme,
                               'overflow': max(widths.values()), 'errors': len(errors), 'messages': errors})
                context.close()
        finally:
            browser.close()
    print(json.dumps(report, ensure_ascii=False))


if __name__ == '__main__':
    main()
