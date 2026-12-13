"""Build an offline, content-hash restricted page. No assets, server or bundler."""
import base64
import hashlib
from pathlib import Path

HERE = Path(__file__).resolve().parent


def build():
    js = '\n'.join((HERE / f).read_text(encoding="utf8") for f in ("design.js", "app.js"))
    digest = base64.b64encode(hashlib.sha256(js.encode()).digest()).decode()
    curves = ''.join(f'<ellipse rx="69" ry="19" transform="rotate({a})"/>'
                     for a in range(-36, 37, 6))
    html = (HERE / "shell.html").read_text(encoding="utf8")
    return html.replace("@LINES@", curves).replace("@HASH@", digest).replace("@SCRIPT@", js)


if __name__ == "__main__":
    (HERE / "Returning-Note.html").write_bytes(build().encode())
