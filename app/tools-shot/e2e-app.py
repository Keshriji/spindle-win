#!/usr/bin/env python3
"""Launches the real compiled app under Xvfb, drives it through the browser-bridge protocol and simulated keys/pointer, screenshots the X screen."""
import subprocess, time, os, json, threading, http.server, urllib.request, shutil, sys
from PIL import Image
from Xlib import X, display, XK
from Xlib.ext import xtest
APP = '/home/claude/spindle-windows/app'; OUT = '/tmp/shots'
shutil.rmtree('/tmp/spd-ud', ignore_errors=True)
cover = open(APP + '/tools-shot/fixtures/test-cover.png', 'rb').read()
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(s): s.send_response(200); s.send_header('Content-Type', 'image/png'); s.end_headers(); s.wfile.write(cover)
    def log_message(*a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
art = f'http://127.0.0.1:{srv.server_port}/c.png'
xv = subprocess.Popen(['Xvfb', ':77', '-screen', '0', '1600x900x24'], stderr=subprocess.DEVNULL); time.sleep(1.5)
env = dict(os.environ, DISPLAY=':77', SPINDLE_DEBUG='1', SPINDLE_SHOT_DIR='/tmp/shots')
comp = subprocess.Popen(['xcompmgr'], env=env, stderr=subprocess.DEVNULL); time.sleep(1)
# a plain desktop colour so transparency is visible
subprocess.run(['xsetroot','-solid','#4a6a8a'], env=env, stderr=subprocess.DEVNULL)
app = subprocess.Popen([APP + '/node_modules/.bin/electron', '--no-sandbox', '--disable-gpu', '--user-data-dir=/tmp/spd-ud', APP + '/dist/main/main.js'], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
d = display.Display(':77'); root = d.screen().root
def shot(name):
    g = root.get_image(0, 0, 1600, 900, X.ZPixmap, 0xffffffff)
    Image.frombytes('RGB', (1600, 900), g.data, 'raw', 'BGRX').save(f'{OUT}/{name}.png')
def key(keysym_names, press=True):
    for n in keysym_names:
        kc = d.keysym_to_keycode(XK.string_to_keysym(n)); xtest.fake_input(d, X.KeyPress if press else X.KeyRelease, kc)
    d.sync()
def combo(names):
    key(names, True); time.sleep(0.15); key(list(reversed(names)), False)
def post(path, body=None):
    req = urllib.request.Request(f'http://127.0.0.1:38917{path}', data=json.dumps(body).encode() if body else None, headers={'X-Spindle': '1', 'Origin': 'chrome-extension://test', 'Content-Type': 'application/json'})
    return json.loads(urllib.request.urlopen(req, timeout=5).read())
try:
    for i in range(30):
        try: print('bridge:', post('/ping')); break
        except Exception: time.sleep(0.5)
    time.sleep(2)
    def report(pos, playing=True): return post('/report', {'k': 'c:1', 'b': 'Google Chrome', 'title': 'Midnight Drive (Official Video)', 'artist': 'The Test Band', 'art': art, 'pos': pos, 'dur': 215, 'playing': playing})
    print('report ->', report(40)); time.sleep(3.5); report(43); shot('app_1_closed_playing')
    xtest.fake_input(d, X.MotionNotify, False, root=root, x=800, y=14); d.sync(); time.sleep(2.2); report(46); shot('app_2_hover_open')
    xtest.fake_input(d, X.MotionNotify, False, root=root, x=800, y=600); d.sync(); time.sleep(1.5)
    combo(['Control_L', 'Alt_L', 'l']); time.sleep(3.0); report(50); shot('app_3_lock_open_early'); print('CPU:', subprocess.run('ps -eo pcpu,comm --sort=-pcpu | head -8', shell=True, capture_output=True, text=True).stdout.replace(chr(10),' | ')); time.sleep(6.0); report(55); shot('app_3_lock_open')
    combo(['Control_L', 'Alt_L', 'l']); time.sleep(2.0); shot('app_4_lock_closed')
    print('queued command round trip ->', post('/report', {'k': 'c:1', 'b': 'Google Chrome', 'title': 'Midnight Drive', 'artist': 'The Test Band', 'pos': 51, 'dur': 215, 'playing': True}))
finally:
    app.terminate()
    try: out = app.communicate(timeout=8)[0]
    except Exception: app.kill(); out = ''
    print('--- app output (filtered):'); print('\n'.join(l for l in out.splitlines() if l.strip() and 'dbus' not in l and 'bus.cc' not in l and 'object_proxy' not in l and 'ERROR:gl' not in l and 'vaapi' not in l.lower())[:1500])
    comp.terminate(); xv.terminate()
