"""Renders the README images in docs/assets from real SecretGuardian runs.

Needs Python 3 with Pillow and the DejaVu fonts, plus a built CLI (`npm run build`).
Usage: python3 scripts/screenshots.py
Every command shown runs for real against a throwaway project whose secrets are fake.
"""
import json
import os
import subprocess
import tempfile
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

REPO = Path(__file__).resolve().parent.parent
OUT = REPO / "docs" / "assets"
CLI = REPO / "packages" / "secretguardian" / "dist" / "cli.js"
FONTS = Path(os.environ.get("SG_FONT_DIR", "/usr/share/fonts/truetype/dejavu"))

BG, PANEL, FG, DIM = "#0f172a", "#1e293b", "#e2e8f0", "#94a3b8"
RED, YELLOW, TEAL, BLUE = "#ff6b6b", "#ffd166", "#5eead4", "#7dd3fc"
COLORS = {"DENY": RED, "ASK": YELLOW, "ALLOW": TEAL}


def font(name, size):
    return ImageFont.truetype(str(FONTS / name), size)


MONO, MONO_B = font("DejaVuSansMono.ttf", 17), font("DejaVuSansMono-Bold.ttf", 17)
SANS, SANS_B = font("DejaVuSans.ttf", 20), font("DejaVuSans-Bold.ttf", 20)


def sandbox():
    base = Path(tempfile.mkdtemp(prefix="secretguardian-shots-"))
    home, project = base / "home", base / "my-app"
    (home / ".ssh").mkdir(parents=True)
    (home / ".ssh" / "id_ed25519").write_text("fake key\n")
    (project / "src").mkdir(parents=True)
    subprocess.run(["git", "init", "-q", str(project)], check=True)
    (project / ".env").write_text("STRIPE_KEY=fake_not_real\n")
    (project / ".env.example").write_text("STRIPE_KEY=\n")
    (project / "src" / "app.ts").write_text("export {};\n")
    env = {**os.environ, "HOME": str(home), "USERPROFILE": str(home), "NO_COLOR": "1"}
    return project, env


def run(args, project, env, stdin=None):
    p = subprocess.run(["node", str(CLI), *args], cwd=project, env=env, input=stdin, capture_output=True, text=True)
    return p.returncode, (p.stdout + p.stderr).rstrip("\n")


def terminal(lines, title, width=1200, out=None):
    """lines: list of (text, color, bold) rows; long rows are wrapped."""
    cols = 104
    rows = []
    for text, color, bold in lines:
        parts = textwrap.wrap(text, cols, subsequent_indent="  ", drop_whitespace=False, replace_whitespace=False) or [""]
        rows += [(p, color, bold) for p in parts]
    line_h, top = 26, 58
    height = top + len(rows) * line_h + 24
    img = Image.new("RGB", (width, height), BG)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((0, 0, width - 1, height - 1), 14, fill=PANEL)
    for i, c in enumerate(["#ff5f57", "#febc2e", "#28c840"]):
        d.ellipse((20 + i * 22, 16, 32 + i * 22, 28), fill=c)
    d.text((width // 2, 22), title, font=font("DejaVuSans.ttf", 15), fill=DIM, anchor="mm")
    y = top
    for text, color, bold in rows:
        d.text((24, y), text, font=MONO_B if bold else MONO, fill=color)
        y += line_h
    img.save(out, optimize=True)


def shot_check(project, env):
    commands = [
        "cat .env",
        "find . -name .env -exec cat {} \\;",
        'cd src && bash -c "cat ../.env"',
        "rm -rf ~",
        "gh auth token",
        "npm test",
    ]
    lines = []
    for c in commands:
        code, out = run(["check", "--", c], project, env)
        lines.append((f"$ secretguardian check -- '{c}'", FG, True))
        first, *rest = out.splitlines() or [""]
        lines.append((first, COLORS.get(first, FG), True))
        lines += [(r, DIM, False) for r in rest]
        lines.append((f"exit {code}", DIM, False))
        lines.append(("", FG, False))
    terminal(lines[:-1], "secretguardian check", out=OUT / "screenshot-check.png")


def shot_verify(project, env):
    lines = [("$ secretguardian init && secretguardian compile", FG, True)]
    run(["init"], project, env)
    _, out = run(["compile"], project, env)
    lines += [(l, DIM, False) for l in out.splitlines() if l.startswith("new") or l.startswith("updated")]
    lines += [("", FG, False), ("$ secretguardian verify", FG, True)]
    _, out = run(["verify"], project, env)
    for l in out.splitlines():
        color = FG
        if " blocked" in l and not l.startswith("blocked"):
            color = TEAL
        elif "VISIBLE" in l and not l.startswith("VISIBLE"):
            color = RED
        elif l.startswith(("blocked =", "partial =", "VISIBLE =", "policy", "SecretGuardian verify")):
            color = DIM
        lines.append((l.replace(str(project), "~/my-app"), color, False))
    terminal(lines, "secretguardian compile + verify", out=OUT / "screenshot-verify.png")


def shot_hook(project, env):
    payload = {"hook_event_name": "PreToolUse", "tool_name": "Bash", "tool_input": {"command": "cat .env | base64"}, "cwd": str(project)}
    code, out = run(["hook", "--agent", "claude-code"], project, env, stdin=json.dumps(payload))
    pretty = json.dumps(json.loads(out), indent=2, ensure_ascii=False).splitlines()
    lines = [
        ("# Claude Code asks to run: cat .env | base64", DIM, False),
        ("$ echo '<PreToolUse payload>' | secretguardian hook --agent claude-code", FG, True),
    ]
    lines += [(l, RED if "deny" in l else FG, False) for l in pretty]
    lines.append((f"exit {code}  (the agent reads the decision from stdout)", DIM, False))
    terminal(lines, "what the agent receives", out=OUT / "screenshot-hook.png")


def banner():
    w, h = 1280, 360
    img = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle((64, 70, 124, 130), 14, fill="#14b8a6")
    d.text((146, 62), "SecretGuardian", font=font("DejaVuSans-Bold.ttf", 68), fill="#f8fafc")
    d.text((68, 158), "One policy that keeps AI coding agents away from", font=font("DejaVuSans.ttf", 30), fill="#cbd5e1")
    d.text((68, 198), "your secrets and destructive commands.", font=font("DejaVuSans.ttf", 30), fill="#cbd5e1")
    x = 68
    for name in ["Claude Code", "OpenAI Codex", "Cursor", "Gemini CLI"]:
        tw = d.textlength(name, font=SANS_B)
        d.rounded_rectangle((x, 268, x + tw + 32, 310), 21, fill=PANEL)
        d.text((x + 16, 289), name, font=SANS_B, fill=BLUE, anchor="lm")
        x += tw + 48
    d.text((w - 64, 289), "el Guardián de Secretos", font=SANS, fill=DIM, anchor="rm")
    img.save(OUT / "banner.png", optimize=True)


def diagram():
    w, h = 1280, 520
    img = Image.new("RGB", (w, h), BG)
    d = ImageDraw.Draw(img)
    title, body = font("DejaVuSans-Bold.ttf", 19), font("DejaVuSans.ttf", 15)

    def box(x, y, bw, bh, head, sub, color):
        d.rounded_rectangle((x, y, x + bw, y + bh), 12, fill=PANEL, outline=color, width=2)
        d.text((x + bw / 2, y + 30), head, font=title, fill=FG, anchor="mm")
        for i, s in enumerate(sub):
            d.text((x + bw / 2, y + 58 + i * 21), s, font=body, fill=DIM, anchor="mm")

    def arrow(x1, y1, x2, y2):
        d.line((x1, y1, x2, y2), fill=DIM, width=3)
        if x2 > x1:
            d.polygon([(x2, y2), (x2 - 12, y2 - 7), (x2 - 12, y2 + 7)], fill=DIM)
        else:
            d.polygon([(x2, y2), (x2 - 7, y2 - 12), (x2 + 7, y2 - 12)], fill=DIM)

    d.text((40, 30), "1. Once: secretguardian compile", font=SANS_B, fill=BLUE)
    box(40, 70, 260, 110, ".secretguardian.yml", ["packs, protected files,", "your own rules"], BLUE)
    arrow(300, 125, 380, 125)
    box(380, 70, 400, 110, "Native rules per agent", ["permissions.deny, .codex/rules,", ".cursorignore, .geminiignore"], BLUE)
    arrow(780, 125, 860, 125)
    box(860, 70, 380, 110, "A hook in each agent", ["PreToolUse, beforeShellExecution,", "BeforeTool"], BLUE)

    d.text((40, 250), "2. Every tool call", font=SANS_B, fill=BLUE)
    box(40, 290, 230, 130, "Agent tool call", ["Bash, PowerShell,", "Read, Edit, Grep"], DIM)
    arrow(270, 355, 330, 355)
    box(330, 290, 280, 130, "tree-sitter parser", ["bash + PowerShell, cd,", "$(...), bash -c, xargs,", "find -exec, -EncodedCommand"], TEAL)
    arrow(610, 355, 670, 355)
    box(670, 290, 260, 130, "Rules + files", ["6 rule packs,", "protected file patterns,", "your policy"], TEAL)
    arrow(930, 355, 990, 355)
    d.rounded_rectangle((990, 290, 1240, 420), 12, fill=PANEL, outline=TEAL, width=2)
    for i, (label, color) in enumerate([("deny", RED), ("ask", YELLOW), ("allow", TEAL)]):
        d.text((1115, 322 + i * 34), label, font=font("DejaVuSansMono-Bold.ttf", 22), fill=color, anchor="mm")
    d.text((640, 470), "allow never approves for you: the agent's own permission prompts stay.  No telemetry, no network.", font=body, fill=DIM, anchor="mm")
    img.save(OUT / "how-it-works.png", optimize=True)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    project, env = sandbox()
    shot_check(project, env)
    shot_hook(project, env)
    shot_verify(project, env)
    banner()
    diagram()
    print("wrote", ", ".join(sorted(p.name for p in OUT.glob("*.png"))))
