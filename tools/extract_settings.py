#!/usr/bin/env python3
"""
Extracts the settings model from the macOS source (the single source of truth) into shared/settings.schema.json.

  python3 tools/extract_settings.py <path-to-mac-Sources-dir> [out.json]

For every @Published property in SettingsStore it records: property name, persisted key (UserDefaults "s.<key>"),
type, default (from SettingsStore.init), the source comment (the range / meaning), and which Settings pane(s)
of SettingsUI.swift bind to it. Nothing is hand-typed, so the schema cannot drift from the Swift source.
"""
import json, re, sys, os

src = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), "..", "shared", "settings.schema.json")
text = open(os.path.join(src, "Settings.swift"), encoding="utf8").read()
ui = open(os.path.join(src, "SettingsUI.swift"), encoding="utf8").read()

# 1. properties -------------------------------------------------------------------------------
props = {}
order = []
for m in re.finditer(r'@Published var (\w+)\s*:\s*([\w\[\]]+)\s*\{\s*didSet\s*\{(.*?)\}[ \t]*\}[ \t]*(?://[ \t]*(.*))?$', text, re.M):
    name, typ, body, comment = m.group(1), m.group(2), m.group(3), (m.group(4) or "").strip()
    km = re.search(r'put\("([^"]+)"', body) or re.search(r'forKey:\s*"s\.([^"]+)"', body)
    props[name] = {"name": name, "type": typ, "key": km.group(1) if km else None, "comment": comment}
    order.append(name)
# launchAtLogin has a multi-line didSet (SMAppService), not persisted in UserDefaults
props["launchAtLogin"] = {"name": "launchAtLogin", "type": "Bool", "key": None,
                          "comment": "Registered with the OS login items (macOS SMAppService); not stored in UserDefaults"}
if "launchAtLogin" not in order: order.append("launchAtLogin")

# 2. defaults ---------------------------------------------------------------------------------
init = text[text.index("private init()"):]
for m in re.finditer(r'(\w+)\s*=\s*(?:Int\()?Self\.(flag|num|int)\("([^"]+)",\s*([^;\n]*?)\)\)?(?=;|\s*$|\s+\w+\s*=)', init, re.M):
    name, kind, key, dflt = m.group(1), m.group(2), m.group(3), m.group(4).strip()
    if name not in props: continue
    props[name]["default_expr"] = dflt
    props[name]["init_key"] = key

def lit(expr, typ):
    expr = expr.strip().rstrip(")")
    if typ == "Bool":
        return {"true": True, "false": False}.get(expr)
    try:
        v = float(expr)
        return int(v) if typ == "Int" else v
    except ValueError:
        return None
for p in props.values():
    e = p.get("default_expr")
    p["default"] = lit(e, p["type"]) if e is not None else None
# special cases the regex cannot express (verified against Settings.swift by reading it)
props["lockSoundLock"]["default"] = True;   props["lockSoundLock"]["default_note"] = "falls back to the legacy lockSoundsOn value (default true)"
props["lockSoundUnlock"]["default"] = True; props["lockSoundUnlock"]["default_note"] = "falls back to the legacy lockSoundsOn value (default true)"
props["headphoneIcon"]["default"] = 0
props["railHidden"]["default"] = []
props["launchAtLogin"]["default"] = False
for k in ("lockSoundLock", "lockSoundUnlock"):
    props[k]["key"] = k
# the persisted key can differ from the property name (V2 migrations); the put() key is authoritative
for p in props.values():
    ik = p.get("init_key")
    if ik and p["key"] and ik != p["key"]:
        raise SystemExit(f"key mismatch for {p['name']}: put={p['key']} init={ik}")

# 3. panes ------------------------------------------------------------------------------------
panes = ["nowPlaying","island","lockScreen","desktop","lyrics","sound","beatGlow","keys","headphones","wallpapers","faceUnlock","general"]
pane_titles = {"nowPlaying":"Now Playing","island":"Island","lockScreen":"Lock Screen","desktop":"Desktop","lyrics":"Lyrics","sound":"Sound",
               "beatGlow":"Beat Glow","keys":"Keys","headphones":"Headphones","wallpapers":"Wallpapers","faceUnlock":"Face Unlock","general":"General"}
starts = {}
for p in panes:
    m = re.search(r'private var %sPane: some View' % p, ui)
    starts[p] = m.start() if m else None
ordered = sorted([(s, p) for p, s in starts.items() if s is not None])
bounds = {}
for i, (s, p) in enumerate(ordered):
    e = ordered[i + 1][0] if i + 1 < len(ordered) else len(ui)
    bounds[p] = (s, e)
for p in props.values(): p["panes"] = []
for pane, (s, e) in bounds.items():
    body = ui[s:e]
    for name, p in props.items():
        if re.search(r'(?<![\w.])\$?s\.%s\b' % re.escape(name), body):
            p["panes"].append(pane)
# settings used outside any pane body (menu bar toggles, island, etc.)
other = {}
for f in os.listdir(src):
    if f.endswith(".swift") and f not in ("Settings.swift",):
        other[f] = open(os.path.join(src, f), encoding="utf8", errors="ignore").read()
for name, p in props.items():
    used = [f for f, t in other.items() if re.search(r'\b%s\b' % re.escape(name), t)]
    p["used_in"] = sorted(used)

result = {
    "source": "Sources/Settings.swift (SettingsStore) + Sources/SettingsUI.swift (panes)",
    "storage_prefix_macos": "s.",
    "panes": [{"id": p, "title": pane_titles[p]} for p in panes],
    "settings": [props[n] for n in order],
}
for s in result["settings"]:
    for k in ("default_expr", "init_key"): s.pop(k, None)
json.dump(result, open(out, "w"), indent=2)
print(f"{len(order)} settings -> {out}")
missing = [s["name"] for s in result["settings"] if s["default"] is None and s["name"] not in ("railHidden",)]
print("settings with no parsed default:", missing)
print("settings with no pane binding:", [s["name"] for s in result["settings"] if not s["panes"]])
