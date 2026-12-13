"""Offline browser contract. --real uses full-length Web Audio, with scripted answers."""
import os
from pathlib import Path
import argparse
import json
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright, expect

HERE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HERE))
from build import build

# No production overrides. Fast path replaces only the test browser's audio clock.
FAST = """
window.AudioContext = class {
  state = 'running';
  async resume() {}
  async close() {}
  createBuffer(c, n, rate) {
    if(c !== 1 || ![48000,144000].includes(n) || rate!==24000) throw Error();
    return {getChannelData: () => new Float32Array(n)};
  }
  createBufferSource(){
    return {connect(){}, disconnect(){}, start(){setTimeout(()=>this.onended?.(), 50)}, stop(){}}
  }
}
"""


def run(real, capture):
    with sync_playwright() as pw, TemporaryDirectory() as d:
        page = Path(d) / 'review.html'
        page.write_bytes(build().encode())
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM") or shutil.which("chromium"))
        context = browser.new_context(accept_downloads=True)
        p = context.new_page()
        p.set_default_timeout(11000)
        errors, downloads, external = [], [], []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.on("console", lambda e: errors.append(e.text) if e.type == 'error' else None)
        p.on("request", lambda r: external.append(r.url) if r.url != page.as_uri() else None)
        p.on("download", lambda dl: downloads.append(dl))
        if not real:
            p.add_init_script(FAST)
        loc = p.locator
        def go():
            p.goto(page.as_uri())
            expect(loc("#begin")).to_be_disabled()
            expect(loc("#play")).to_have_count(0)
            expect(loc("#agree")).not_to_be_checked()
        def enter():
            loc("#agree").check()
            loc("#begin").click()
            expect(loc("#ready")).to_be_disabled()
            loc("#play").click()
            expect(loc("#ready")).to_be_enabled()
            loc("#ready").click()
        def complete():
            for i in range(36):
                expect(loc("#download")).to_have_count(0)
                expect(loc(".choices")).to_have_count(0)
                loc("#play").click()
                expect(loc("#play")).to_be_disabled()
                expect(loc(".choices")).to_be_visible(timeout=11000)
                expect(loc("#play")).to_have_count(0)
                loc(".choices button").nth(i%3).click()
            expect(loc("#download")).to_be_disabled()
            expect(loc("#opt")).not_to_be_checked()
        def cleared():
            expect(loc("h2")).to_contain_text("cleared")
            expect(loc("input")).to_have_count(0)
            expect(loc("#download")).to_have_count(0)
        go()
        if capture:
            p.screenshot(path="/tmp/review.png", full_page=True)
        loc("#decline").click()
        cleared()
        p.set_viewport_size({"width":320,"height":640})
        go()
        assert p.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if capture:
            p.screenshot(path="/tmp/narrow.png", full_page=True)
        enter()
        loc("#play").click()
        loc("#stop").click()
        p.wait_for_timeout(150)
        cleared()
        go()
        enter()
        p.evaluate("""() => { document.querySelector('#play').click();
          Object.defineProperty(document,'hidden',{value:true});
          document.dispatchEvent(new Event('visibilitychange')); }""")
        cleared()
        go()
        enter()
        loc(".kicker").wait_for()
        p.evaluate("window.dispatchEvent(new Event('pagehide'))")
        cleared()
        if not real:
            go()
            enter()
            complete()
            loc("#discard").click()
            cleared()
        assert not downloads
        p.set_viewport_size({"width":1200,"height":890})
        go()
        enter()
        complete()
        assert not downloads
        loc("#opt").check()
        with p.expect_download() as info:
            loc("#download").click()
        cleared()
        assert len(downloads) == 1
        export = Path(d) / "answers.json"
        info.value.save_as(export)
        data = json.loads(export.read_text())
        assert len(data["rows"]) == 12
        assert all(r["answers"] == ["Lower", "Not sure", "Higher"] for r in data["rows"])
        assert not p.evaluate("localStorage.length || sessionStorage.length")
        assert not context.cookies() and not external and not errors, (errors, external)
        subprocess.run([sys.executable, HERE/'analyze.py', '--review', '--validate-only', export], check=True)
        print("PASS", "full-length Web Audio" if real else "simulated clock",
              "consent, stop, hiding, page exit, 36 response gates, opt-in, validation, no network/storage")
        browser.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--real', action='store_true')
    parser.add_argument('--capture', action='store_true')
    opts = parser.parse_args()
    run(opts.real, opts.capture)
