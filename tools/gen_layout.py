#!/usr/bin/env python3
"""
Builds shared/settings.layout.json: the ordered cards and controls of every Settings pane (from the Swift source), with
(1) Windows wording where the macOS text names a macOS-only thing (every change is logged in `changes`), and
(2) an `implemented` flag per control: true only when code in app/src/{main,renderer} actually reads that setting.
A control whose setting nothing reads is shown dimmed with "Coming soon" in the UI, never as a working control.
"""
import json, os, re, sys
root = os.path.join(os.path.dirname(__file__), "..")
d = json.load(open(os.path.join(root, "shared/settings.controls.json")))
schema = json.load(open(os.path.join(root, "shared/settings.schema.json")))
names = [s["name"] for s in schema["settings"]]

# ---- which settings does the Windows code read? --------------------------------------------------
code = ""
for sub in ("src/main", "src/renderer"):
    base = os.path.join(root, "app", sub)
    for f in os.listdir(base):
        if f.endswith(".ts") and f not in ("tray.ts", "settings.ts"):   # the tray lists toggles and the Settings page is generic: neither makes a setting work
            txt = open(os.path.join(base, f), encoding="utf8").read()
            txt = re.sub(r"/\*.*?\*/", "", txt, flags=re.S); txt = re.sub(r"(?m)//.*$", "", txt)   # names in comments do not count
            code += txt + "\n"
implemented = {n for n in names if re.search(r"\b%s\b" % n, code)}

PANES = [("nowPlaying","Now Playing","music","top"),("island","Island","capsule","features"),("lockScreen","Lock Screen","lock","features"),
         ("desktop","Desktop","window","features"),("lyrics","Lyrics","quote","features"),("sound","Sound","speaker","features"),
         ("beatGlow","Beat Glow","light","features"),("keys","Keys","keyboard","features"),("headphones","Headphones","headphones","features"),
         ("wallpapers","Wallpapers","photo","bottom"),("faceUnlock","Face Unlock","face","bottom"),("general","General","gear","bottom")]
KEYWORDS = {"nowPlaying":"music spotify apple music chrome edge browser player cover","island":"notch island shape floating glass hover click dashboard pages weather calendar timer notes tasks popups volume brightness charging focus",
 "lockScreen":"lock screen record cover card controls darkening title vinyl lens preview shortcut","desktop":"desktop widget turntable sleeve aura lyrics card",
 "lyrics":"lyrics constellation big words lens web spider chrome silver metal spiral orbit ring frame shake terminal aura colour color background timing",
 "sound":"equalizer bars volume brightness edge sound","beatGlow":"beat glow rim edges corners sides light thickness brightness motion colour lock","keys":"keys typing key sounds keyboard click",
 "headphones":"headphones airpods battery bluetooth popup","wallpapers":"wallpaper background paint","faceUnlock":"face unlock camera private tabs",
 "general":"general login startup tray icon units fahrenheit clock sleep awake permissions camera location about"}

changes = []
def win(text, where):
    o = text
    for a, b in [("macOS","Windows"),("this Mac","this PC"),("your Mac","your PC"),("Macs","PCs"),("the Mac","the PC"),(" Mac "," PC "),("menu bar icon","tray icon"),("Menu bar icon","Tray icon"),("the menu bar","the tray")]:
        text = text.replace(a, b)
    if text != o: changes.append({"where": where, "from": o, "to": text})
    return text
FOOT = {
 "Player control": "Spindle reads Spotify, Apple Music and other desktop players through the Windows media controls. If play, pause, skip or the progress bar do nothing for a player, that player does not offer them to Windows.",
 "Browser extension": "Install the Spindle extension once and Chrome, Brave, Edge and Firefox tell Spindle exactly what is playing, with no browser switches to turn on. Chrome, Brave and Edge: open chrome://extensions (edge://extensions in Edge), turn on Developer mode, choose Load unpacked, and pick the folder this button opens.",
 "Equalizer": "Moves with the real sound once Spindle can hear what your PC plays. Until then the bars play a gentle demo pattern.",
 "Key sounds": "Spindle has to see key presses to click for them. Nothing you type is recorded or stored.",
 "In the player": "Which earbuds the island shows when your headphones connect. The battery levels come from Windows, and nothing shows unless they really are connected.",
 "Startup": "If you hide the tray icon, open Spindle again from the Start menu to bring these settings back.",
 "Licence": "The code is checked with the Spindle site, so it must be a real one. One code works on two PCs. To move it, turn it off on the old PC first. Turn off needs the internet; with no connection, Spindle keeps the last answer it got.",
}
def cond(expr):
    m = re.fullmatch(r"s\.(\w+)\s*(==|!=|>|<)\s*(-?\d+)", expr.strip())
    if m: return {"key": m.group(1), "op": m.group(2), "value": int(m.group(3))}
    m = re.fullmatch(r"s\.(\w+)", expr.strip())
    if m: return {"key": m.group(1), "op": "truthy"}
    m = re.fullmatch(r"(\w+)\.(\w+)\s*(>)\s*(\d+)", expr.strip())
    if m: return {"key": f"{m.group(1)}.{m.group(2)}", "op": m.group(3), "value": int(m.group(4)), "dynamic": True}
    return {"key": expr.strip(), "op": "unknown", "dynamic": True}

ACTIONS = {"Preview for 10 seconds": "lock.preview", "Reset Beat Glow": "glow.reset", "Extension folder": "extension.reveal"}
layout = {}
for pid, title, icon, sec in PANES:
    cards = [c for c in d["cards"] if c["pane"] == pid]
    ctls = [c for c in d["controls"] if c["pane"] == pid and c["kind"] != "permission"]
    out = []
    def new_card(c=None):
        out.append({"title": c["title"] if c else "", "footer": c["footer"] if c else "", "conditions": [cond(x) for x in (c["conditions"] if c else [])], "items": [], "_pos": c["pos"] if c else -1})
        return out[-1]
    for c in cards: new_card(c)
    first = ctls[0]["pos"] if ctls else 0
    if not out or (ctls and min(c["_pos"] for c in out) > first): out.insert(0, {"title":"","footer":"","conditions":[],"items":[],"_pos":-1})
    for c in ctls:
        owner = [x for x in out if x["_pos"] <= c["pos"]][-1]
        item = {k: v for k, v in c.items() if k in ("kind","label","caption","binding","bindings","min","max","format","options","value","dynamic","mode")}
        item["conditions"] = [cond(x) for x in c.get("conditions", []) if x not in (owner and [])]
        b = c.get("bindings") or ([c["binding"]] if c.get("binding") else [])
        item["implemented"] = all(x in implemented for x in b) if b else (c["kind"] == "info" and not c.get("dynamic"))
        if item.get("binding") == "lyricStyle": item["enabledOptions"] = [0, 1, 2, 3, 4, 5, 6, 7, 13, 14]   # Constellation, Big Words, Focus, Terminal, Aura, Mist, Lens, Web, Tideline, Polaris are built; the rest show "Soon"
        if item.get("label") in ACTIONS:
            item["action"] = ACTIONS[item["label"]]; item["implemented"] = True
        if item.get("label") == "Extension folder":
            item["kind"] = "button"; item["label"] = "Show the extension folder"; item["caption"] = "Load this into Chrome, Brave or Edge"
            changes.append({"where": "nowPlaying/Extension folder", "from": "Load this into Chrome, Brave or Edge, or convert it for Safari", "to": "Load this into Chrome, Brave or Edge (Safari does not exist on Windows)"})
        if item.get("label") == "Version" and item.get("kind") == "info": item["value"] = "@version"; item["dynamic"] = False; item["implemented"] = True
        if item.get("label") == "Spotify and Apple Music": item["caption"] = "Read and controlled through the Windows media controls"
        if item.get("label"): item["label"] = win(item["label"], f"{pid}/label")
        if item.get("caption"): item["caption"] = win(item["caption"], f"{pid}/caption")
        owner["items"].append(item)
    for c in out:
        c.pop("_pos")
        if c["title"] in FOOT:
            changes.append({"where": f"{pid}/{c['title']}/footer", "from": c["footer"], "to": FOOT[c["title"]]}); c["footer"] = FOOT[c["title"]]
        else: c["footer"] = win(c["footer"], f"{pid}/{c['title']}/footer")
    layout[pid] = [c for c in out if c["items"] or c["footer"] or c["title"]]

# ---- controls that are not a plain setting binding ---------------------------------------------------
RAIL = [("weather","Weather"),("calendar","Calendar"),("clock","Timer"),("tasks","Tasks"),("notes","Notes"),("clipboard","Clipboard"),("status","Headphones"),("diary","Listening diary"),("typing","Typing speed"),("wallpapers","Wallpapers"),("mini","Mini apps")]
for c in layout["island"]:
    if c["title"] == "Pages":
        c["items"] = [{"kind": "rail", "label": t, "railKey": k, "implemented": False, "conditions": []} for k, t in RAIL]   # the wide dashboard is not built yet
for c in layout["headphones"]:
    for i in c["items"]:
        if i["kind"] == "toggle" and not i.get("binding"): i["kind"] = "rail"; i["railKey"] = "status"; i["implemented"] = False
for c in layout["faceUnlock"]:
    for i in c["items"]:
        if i["kind"] == "slider" and not i.get("binding"): i["binding"] = "face.threshold"; i["implemented"] = False   # a FaceLock value, not a stored setting; Face Unlock is not built

# ---- Lock screen: the Windows meaning of the switch, plus the shortcut that turns the mode on ----------
for c in layout["lockScreen"]:
    for i in c["items"]:
        if i.get("binding") == "lockLyricsOn":
            changes.append({"where": "lockScreen/lockLyricsOn", "from": f"{i['label']} / {i.get('caption')}", "to": "Lock screen mode / full screen, turned on with the shortcut (Windows cannot draw on its real lock screen)"})
            i["label"] = "Lock screen mode"; i["caption"] = "Record, cover and lyrics full screen, turned on with the shortcut"
    if c["title"] == "Lock screen":
        c["items"].insert(1, {"kind": "shortcut", "label": "Shortcut", "caption": "Press it again, or Esc, to leave", "implemented": True, "conditions": []})
        changes.append({"where": "lockScreen/Shortcut", "from": "(none: macOS shows it when the Mac locks)", "to": "added: the global shortcut that toggles Lock screen mode"})

# ---- Windows adaptations of macOS-only content ---------------------------------------------------
def drop(pid, title, why):
    before = len(layout[pid]); layout[pid] = [c for c in layout[pid] if c["title"] != title]
    if len(layout[pid]) != before: changes.append({"where": f"{pid}/{title}", "from": "card", "to": f"removed: {why}"})
# the macOS "Allow" / Automation / Safari-AppleScript cards have no Windows counterpart
for c in layout["nowPlaying"]:
    c["items"] = [i for i in c["items"] if not (i["kind"] == "button" and i.get("label") in ("Allow",))]
layout["nowPlaying"] = [c for c in layout["nowPlaying"] if not c["footer"].startswith("Without the extension, Spindle can still read a browser through AppleScript")]
changes.append({"where": "nowPlaying/(unnamed card)", "from": "AppleScript browser fallback (Safari Develop menu, Allow JavaScript from Apple Events)", "to": "removed: AppleScript does not exist on Windows"})
perm = {"title": "Permissions", "footer": "Windows does not ask for audio capture: Spindle listens to what your PC plays and only for the beat, nothing is recorded or sent. Camera and location are controlled in Windows Settings, Privacy.",
        "conditions": [], "items": [
  {"kind": "link", "label": "Camera", "caption": "Mirror and Face Unlock", "url": "ms-settings:privacy-webcam", "implemented": True, "conditions": []},
  {"kind": "link", "label": "Location", "caption": "Weather. Without it your approximate city is used", "url": "ms-settings:privacy-location", "implemented": True, "conditions": []}]}
layout["general"] = [c for c in layout["general"] if c["title"] != "Permissions"]
idx = next((i for i, c in enumerate(layout["general"]) if c["title"] == "Licence"), len(layout["general"]))
layout["general"].insert(idx, perm)
changes.append({"where": "general/Permissions", "from": "Audio capture, Accessibility, Camera, Automation, Location, Full Disk Access (macOS privacy panes)", "to": "Camera and Location link to Windows privacy settings; the rest do not exist on Windows"})
# macOS-only key-press permission row
for c in layout["keys"]:
    c["items"] = [i for i in c["items"] if not (i["kind"] == "info" and i.get("label") == "Access")]
changes.append({"where": "keys/Access", "from": "Input Monitoring trust status", "to": "removed: Windows needs no permission to see key presses"})

res = {"panes": [{"id": p, "title": t, "icon": i, "section": s, "keywords": KEYWORDS[p]} for p, t, i, s in PANES],
       "layout": layout, "tile_sets": d["tile_sets"], "implemented": sorted(implemented), "changes": changes}
json.dump(res, open(os.path.join(root, "shared/settings.layout.json"), "w"), indent=1)
tot = sum(len(c["items"]) for p in layout.values() for c in p); impl = sum(1 for p in layout.values() for c in p for i in c["items"] if i["implemented"])
print(f"{tot} items in {sum(len(p) for p in layout.values())} cards; {impl} implemented now, {tot-impl} shown as Coming soon; {len(changes)} Windows wording changes")
