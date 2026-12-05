"""Render dual-theme high-FPS Animated WebP banners from headless Playwright."""
from io import BytesIO
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SCENE = (ROOT / "scripts" / "scenes" / "telemetry-globe.html").as_uri()
OUT_DIR = ROOT / "assets" / "media"
OUT_DIR.mkdir(parents=True, exist_ok=True)

FRAMES = 72       # 30 FPS * 2.4s seamless loop
DURATION_MS = 33  # ~30 FPS


def render_theme(browser, theme: str, out_path: Path) -> None:
    page = browser.new_page(viewport={"width": 840, "height": 200}, device_scale_factor=1.5)
    page.goto(f"{SCENE}?theme={theme}", wait_until="load")
    frames = []
    for idx in range(FRAMES):
        t = idx / FRAMES
        page.evaluate(f"window.renderFrame({t:.6f})")
        png_bytes = page.locator("#c").screenshot(type="png", omit_background=True)
        img = Image.open(BytesIO(png_bytes)).convert("RGBA")
        frames.append(img)
    page.close()

    frames[0].save(
        out_path,
        format="WEBP",
        save_all=True,
        append_images=frames[1:],
        duration=DURATION_MS,
        loop=0,
        lossless=False,
        quality=86,
        method=4,
    )
    kb = out_path.stat().st_size / 1024
    print(f"Rendered {out_path.relative_to(ROOT)} ({FRAMES} frames @ 30 FPS, {kb:.1f} KB)")


def main() -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch()
        render_theme(browser, "dark", OUT_DIR / "telemetry-globe-dark.webp")
        render_theme(browser, "light", OUT_DIR / "telemetry-globe-light.webp")
        browser.close()


if __name__ == "__main__":
    main()
