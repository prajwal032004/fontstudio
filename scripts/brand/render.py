"""Render Font Studio brand images (OG image, README banners, app icons).

Usage:  python scripts/brand/render.py
Needs:  pip install playwright && playwright install chromium   (fetches Inter from Google Fonts)
"""
import asyncio
import pathlib
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
CARD = (ROOT / "scripts/brand/card.html").as_uri()

JOBS = [
    # (output, theme, width, height, h1, sub, stage)
    ("src/app/opengraph-image.png", "dark", 1200, 630, "70px", "22px", "430px"),
    ("src/app/twitter-image.png", "dark", 1200, 630, "70px", "22px", "430px"),
    (".github/assets/banner-dark.png", "dark", 1280, 640, "74px", "23px", "440px"),
    (".github/assets/banner-light.png", "light", 1280, 640, "74px", "23px", "440px"),
]


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        for out, theme, w, h, h1, sub, stage in JOBS:
            page = await browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
            await page.goto(CARD, wait_until="networkidle")
            await page.evaluate(
                """([theme, w, h, h1, sub, stage]) => {
                    document.documentElement.classList.toggle('dark', theme === 'dark');
                    const s = document.documentElement.style;
                    s.setProperty('--w', w + 'px'); s.setProperty('--h', h + 'px');
                    s.setProperty('--h1', h1); s.setProperty('--sub', sub); s.setProperty('--stage', stage);
                }""",
                [theme, w, h, h1, sub, stage],
            )
            await page.evaluate("document.fonts.ready")
            await page.wait_for_timeout(300)
            target = ROOT / out
            target.parent.mkdir(parents=True, exist_ok=True)
            await page.screenshot(path=str(target))
            print("wrote", out)
            await page.close()

        # app icons from the logo mark
        icon_svg = (ROOT / "src/app/icon.svg").read_text(encoding="utf-8")
        for out, size in [("src/app/apple-icon.png", 180), ("public/icon-192.png", 192), ("public/icon-512.png", 512)]:
            page = await browser.new_page(viewport={"width": size, "height": size})
            sized = icon_svg.replace("<svg ", '<svg width="%d" height="%d" ' % (size, size), 1)
            await page.set_content(
                "<html><body style='margin:0;background:transparent'><div style='width:%dpx;height:%dpx'>%s</div></body></html>"
                % (size, size, sized)
            )
            await page.screenshot(path=str(ROOT / out), omit_background=True)
            print("wrote", out)
            await page.close()
        await browser.close()


asyncio.run(main())
