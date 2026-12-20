#!/usr/bin/env python3
"""
Extracts every Settings control from SettingsUI.swift: pane, card title, row kind, label, caption, binding, range/options,
and the visibility condition (e.g. `if s.lyricStyle == 8`). Output: shared/settings.controls.json

  python3 tools/extract_controls.py <mac Sources dir> [out.json]
"""
import json, re, sys, os
src = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), "..", "shared", "settings.controls.json")
ui = open(os.path.join(src, "SettingsUI.swift"), encoding="utf8").read()

panes = ["nowPlaying","island","lockScreen","desktop","lyrics","sound","beatGlow","keys","headphones","wallpapers","faceUnlock","general"]
starts = sorted((m.start(), p) for p in panes for m in [re.search(r'private var %sPane: some View' % p, ui)] if m)
def pane_at(pos):
    cur = None
    for s, p in starts:
        if s <= pos: cur = p
    return cur
# end of the last pane = end of its brace-balanced body; approximate by next top-level "// MARK" / struct after generalPane
gen = [s for s, p in starts if p == "generalPane" or p == "general"]
def brace_end(i):
    depth = 0
    for j in range(i, len(ui)):
        if ui[j] == '{': depth += 1
        elif ui[j] == '}':
            depth -= 1
            if depth == 0: return j
    return len(ui)
pane_end = {p: brace_end(ui.index('{', s)) for s, p in starts}

ctl = []
# card("Title", footer: "...")  — remember position to attribute rows
cards = [(m.start(), m.group(1) or "", (m.group(2) or "")) for m in
         re.finditer(r'card\(\s*(?:"((?:[^"\\]|\\.)*)")?\s*,?\s*(?:footer:\s*"((?:[^"\\]|\\.)*)")?\s*\)\s*\{', ui)]
conds = [(m.start(), m.group(1).strip()) for m in re.finditer(r'\bif\s+([^{\n]+?)\s*\{', ui)]

def card_at(pos):
    t = ""
    for s, title, foot in cards:
        if s <= pos: t = title
    return t
def foot_at(pos):
    f = ""
    for s, title, foot in cards:
        if s <= pos: f = foot
    return f
def cond_at(pos, pane_start, pane_stop):
    # any enclosing `if cond {` whose block contains pos
    res = []
    for s, c in conds:
        if s < pane_start or s > pos: continue
        b = ui.find('{', s)
        e = brace_end(b)
        if b < pos < e and ("s." in c or "face" in c or "license" in c or "key" in c): res.append(c)
    return res

STR = r'"((?:[^"\\]|\\.)*)"'
patterns = [
  ("toggle", re.compile(r'toggleRow\(' + STR + r'\s*,\s*(?:' + STR + r'|nil)\s*,\s*\$(?:s|settings)\.(\w+)\)')),
  ("slider", re.compile(r'sliderRow\(' + STR + r'\s*,\s*\$(?:s|settings)\.(\w+)\s*,\s*([-\d.]+)\s*\.\.\.\s*([-\d.]+)(?:\s*,\s*' + STR + r')?\)')),
  ("chips",  re.compile(r'chipsRow\(' + STR + r'\s*,\s*\[(.*?)\]\s*,\s*\$(?:s|settings)\.(\w+)\)', re.S)),
  ("tiles",  re.compile(r'(\w+Tiles?View|LyricTilesView|TilesView)\(items:\s*(\w+)\s*,\s*selection:\s*\$(?:s|settings)\.(\w+)\)')),
  ("button", re.compile(r'buttonRow\(' + STR)),
  ("permission", re.compile(r'permRow\(' + STR + r'\s*,\s*' + STR)),
]

tile_sets_pre = {}
for m in re.finditer(r'(?:private )?(?:var|let) (\w+): \[Tile\]\s*(?:\{|=)\s*\[?(.*?)\n\s*\]', ui, re.S):
    tile_sets_pre[m.group(1)] = [{"title": t, "caption": cap} for t, cap in re.findall(r'Tile\(title:\s*' + STR + r'\s*,\s*caption:\s*' + STR, m.group(2))]

for kind, rx in patterns:
    for m in rx.finditer(ui):
        pos = m.start(); p = pane_at(pos)
        if p is None or pos > pane_end.get(p, 10**9): continue
        ps = [s for s, pp in starts if pp == p][0]
        c = {"pane": p, "card": card_at(pos), "kind": kind, "conditions": cond_at(pos, ps, pane_end[p]), "pos": pos}
        g = m.groups()
        if kind == "toggle":   c.update(label=g[0], caption=g[1], binding=g[2])
        elif kind == "slider": c.update(label=g[0], binding=g[1], min=float(g[2]), max=float(g[3]), format=g[4] or "%.2f")
        elif kind == "chips":  c.update(label=g[0], options=re.findall(STR, g[1]), binding=g[2])
        elif kind == "tiles":  c.update(label=g[1], binding=g[2], items_var=g[1])
        elif kind == "button": c.update(label=g[0])
        elif kind == "permission": c.update(label=g[0], caption=g[1])
        ctl.append(c)



# --- balanced-parenthesis parser (replaces the per-row regexes: a Swift call is split into its top-level arguments) ---
def call_args(src, i):
    """src[i] == '(' -> (list of top-level argument strings, index after the closing paren)."""
    depth, args, cur, j, instr = 0, [], "", i, False
    while j < len(src):
        ch = src[j]
        if instr:
            cur += ch
            if ch == "\\": cur += src[j + 1]; j += 1
            elif ch == '"': instr = False
        elif ch == '"': instr = True; cur += ch
        elif ch in "([{":
            depth += 1
            if depth > 1: cur += ch
        elif ch in ")]}":
            depth -= 1
            if depth == 0:
                if cur.strip(): args.append(cur.strip())
                return args, j + 1
            cur += ch
        elif ch == "," and depth == 1: args.append(cur.strip()); cur = ""
        else: cur += ch
        j += 1
    return args, j
def lit(a):
    m = re.fullmatch(r'"((?:[^"\\]|\\.)*)"', a.strip()); return m.group(1).replace('\\"', '"') if m else None
def bind_of(expr):
    """-> (key, mode) where mode is 'bool_as_index' for asInt($s.flag), 'invert' for Binding(get: { s.flag ? 0 : 1 }), else 'direct'."""
    m = re.search(r'asInt\(\$s\.(\w+)\)', expr)
    if m: return m.group(1), "bool_as_index"
    if expr.startswith("Binding("):
        m = re.search(r'get:\s*\{\s*s\.(\w+)\s*\?\s*0\s*:\s*1', expr)
        return (m.group(1), "invert") if m else (None, "direct")
    m = re.search(r'\$(?:s|settings)\.(\w+)', expr)
    return (m.group(1), "direct") if m else (None, "direct")
def titles(arr):
    return [{"title": t, "caption": c} for t, c in re.findall(r'Tile\(title:\s*' + STR + r'\s*,\s*caption:\s*' + STR, arr)]
ctl[:] = [c for c in ctl if c["kind"] not in ("toggle", "slider", "chips", "tiles", "button")]
for m in re.finditer(r'\b(toggleRow|sliderRow|chipsRow|buttonRow|tiles|soundRow)\(', ui):
    name = m.group(1); pos = m.start(); p = pane_at(pos)
    if p is None or pos > pane_end.get(p, 10**9): continue
    open_i = m.end() - 1
    if open_i > 0 and ui[max(0, m.start() - 5):m.start()].endswith("func "): continue
    args, _ = call_args(ui, open_i)
    if ui[max(0, m.start() - 5):m.start()].strip().endswith("func"): continue
    if any("<" in a and "Binding<" in a for a in args): continue          # the function definitions themselves
    ps = [st for st, pp in starts if pp == p][0]
    base = {"pane": p, "card": card_at(pos), "conditions": cond_at(pos, ps, pane_end[p]), "pos": pos}
    try:
        if name == "toggleRow":
            key, mode = bind_of(args[-1]); sub = lit(args[1]) if len(args) > 2 else None
            ctl.append({**base, "kind": "toggle", "label": lit(args[0]), "caption": sub, "binding": key})
        elif name == "sliderRow":
            key, _ = bind_of(args[1]); rng = re.fullmatch(r'\s*(-?[\d.]+)\s*\.\.\.\s*(-?[\d.]+)\s*', args[2])
            ctl.append({**base, "kind": "slider", "label": lit(args[0]), "binding": key, "min": float(rng.group(1)), "max": float(rng.group(2)), "format": (lit(args[3]) if len(args) > 3 else None) or "%.2f"})
        elif name == "chipsRow":
            key, mode = bind_of(args[2])
            ctl.append({**base, "kind": "chips", "label": lit(args[0]), "options": re.findall(STR, args[1]), "binding": key, "mode": mode})
        elif name == "soundRow":
            key, _ = bind_of(args[2])
            ctl.append({**base, "kind": "toggle", "label": lit(args[0]), "caption": "Plays the system sound " + (lit(args[1]) or ""), "binding": key, "sound": True})
        elif name == "buttonRow":
            ctl.append({**base, "kind": "button", "label": lit(args[0])})
        elif name == "tiles":
            key, mode = bind_of(args[1])
            opts = titles(args[0]) or tile_sets_pre.get(args[0].strip(), [])
            ctl.append({**base, "kind": "tiles", "label": "", "binding": key, "mode": mode, "options": opts, "items_var": "(inline)" if opts and not re.fullmatch(r"\w+", args[0].strip()) else args[0].strip()})
    except (IndexError, AttributeError):
        pass
ctl[:] = [c for c in ctl if not (c["kind"] == "tiles" and c.get("items_var") == "(inline)" and False)]

# --- extra idioms: tiles([...], binding, width:), tiles(namedSet, binding), colourPicker, Stepper, picker-like rows
def add_ctl(pos, **kw):
    p = pane_at(pos)
    if p is None or pos > pane_end.get(p, 10**9): return
    ps = [s for s, pp in starts if pp == p][0]
    c = {"pane": p, "card": card_at(pos), "conditions": cond_at(pos, ps, pane_end[p]), "pos": pos}
    c.update(kw); ctl.append(c)

BIND = r'(?:asInt\(\$(?:s|settings)\.(\w+)\)|\$(?:s|settings)\.(\w+))'
for m in re.finditer(r'tiles\(\[(.*?)\]\s*,\s*' + BIND, ui, re.S):
    opts = [{"title": t, "caption": cap} for t, cap in re.findall(r'Tile\(title:\s*' + STR + r'\s*,\s*caption:\s*' + STR, m.group(1))]
    add_ctl(m.start(), kind="tiles", label="", binding=m.group(2) or m.group(3), options=opts, items_var="(inline)")
for m in re.finditer(r'tiles\((\w+)\s*,\s*' + BIND, ui):
    if m.group(1) in tile_sets_pre:
        add_ctl(m.start(), kind="tiles", label="", binding=m.group(2) or m.group(3), options=tile_sets_pre[m.group(1)], items_var=m.group(1))
for m in re.finditer(r'colourPicker\(' + STR + r'\s*,\s*\$(?:s|settings)\.(\w+)\s*,\s*\$(?:s|settings)\.(\w+)\s*,\s*\$(?:s|settings)\.(\w+)\)', ui):
    add_ctl(m.start(), kind="colour", label=m.group(1), binding=m.group(2), bindings=[m.group(2), m.group(3), m.group(4)])
for m in re.finditer(r'row\(' + STR + r'\)\s*\{\s*Stepper\([^,]+,\s*value:\s*\$(?:s|settings)\.(\w+)\s*,\s*in:\s*(\d+)\.\.\.(\d+)', ui):
    add_ctl(m.start(), kind="stepper", label=m.group(1), binding=m.group(2), min=float(m.group(3)), max=float(m.group(4)))

# tile titles for tile groups (var lyricStyleTiles = [Tile(title: ...)])
tile_sets = {}
for m in re.finditer(r'(?:private )?(?:var|let) (\w+): \[Tile\]\s*(?:\{|=)\s*\[?(.*?)\n\s*\]', ui, re.S):
    tile_sets[m.group(1)] = re.findall(r'Tile\(title:\s*' + STR + r'\s*,\s*caption:\s*' + STR, m.group(2))
for m in re.finditer(r'LyricTilesView\(items:\s*(\w+)\s*,\s*selection:\s*\$s\.(\w+)\)', ui):   # the 16 lyric styles
    p = pane_at(m.start())
    if p is None: continue
    ps = [st for st, pp in starts if pp == p][0]
    ctl.append({"pane": p, "card": card_at(m.start()), "conditions": cond_at(m.start(), ps, pane_end[p]), "pos": m.start(), "kind": "tiles", "label": "", "binding": m.group(2), "mode": "direct", "options": [], "items_var": m.group(1)})
for c in ctl:
    if c["kind"] == "tiles" and not c.get("options"):
        c["options"] = [{"title": t, "caption": cap} for t, cap in tile_sets.get(c["items_var"], [])]
# inline tile groups: Tile(title:..) used directly inside a card with selection binding
ctl.sort(key=lambda c: c["pos"])
# cards (title, footer, conditions) in source order, per pane
def unesc(t): return t.replace('\\"', '"').replace('\\n', ' ')
card_list = []
for pos, title, foot in cards:
    p = pane_at(pos)
    if p is None or pos > pane_end.get(p, 10**9): continue
    ps = [s for s, pp in starts if pp == p][0]
    card_list.append({"pane": p, "title": unesc(title), "footer": unesc(foot), "conditions": cond_at(pos, ps, pane_end[p]), "pos": pos})
# generic rows: row("title", "subtitle") { ... }  (static text, dynamic status, buttons)
rows = []
for m in re.finditer(r'(?m)^\s*row\(' + STR + r'(?:\s*,\s*(' + STR + r'|[^)]*?))?\)\s*\{([^\n]*)', ui):
    p = pane_at(m.start())
    if p is None or m.start() > pane_end.get(p, 10**9): continue
    tail = m.group(4) or ""
    if "Stepper(" in tail or "colourPicker" in tail: continue
    static = re.search(r'Text\(' + STR + r'\)', tail)
    rows.append({"pane": p, "kind": "info", "label": m.group(1), "caption": unesc(m.group(3) or "") if m.group(3) else "", "value": static.group(1) if static else None,
                 "dynamic": not static, "pos": m.start(), "card": card_at(m.start()), "conditions": []})
ctl.extend(rows)
ctl[:] = [c for c in ctl if not (c["kind"] == "tiles" and "mode" not in c)]   # drop the first-generation tile entries
ctl.sort(key=lambda c: c["pos"])
json.dump({"source": "Sources/SettingsUI.swift", "cards": card_list, "controls": ctl, "tile_sets": {k: [{"title": t, "caption": c} for t, c in v] for k, v in tile_sets.items()}}, open(out, "w"), indent=1)
from collections import Counter
print(len(ctl), "controls;", dict(Counter(c["pane"] for c in ctl)))
print("by kind:", dict(Counter(c["kind"] for c in ctl)))
print("tile sets:", {k: len(v) for k, v in tile_sets.items()})
bound = {c.get("binding") for c in ctl if c.get("binding")}
schema = json.load(open(os.path.join(os.path.dirname(out), "settings.schema.json")))
unb = [s["name"] for s in schema["settings"] if s["name"] not in bound]
print(f"{len(unb)} settings without a Settings-page control (bound elsewhere or engine-only):", unb)
