import json, subprocess, os, time
L = json.load(open('/home/claude/spindle-windows/shared/settings.layout.json'))
S = {s['name']: s['default'] for s in json.load(open('/home/claude/spindle-windows/shared/settings.schema.json'))['settings']}
cover = 'file:///home/claude/spindle-windows/app/tools-shot/fixtures/test-cover.png'
track = {'title':'Midnight Drive','artist':'The Test Band','artworkURL':cover,'position':83,'duration':215,'isPlaying':True,'polledAt':int(time.time()*1000),'source':'Spotify'}
state = {'accent':'#0a84ff','pane':'nowPlaying','settings':S,'track':track,'lyrics':[],'tint':{'r':.85,'g':.35,'b':.45},'audioLevel':0,'audioAgeMs':1e9,'bands':[0]*8}
steps=[{'name':'set_nowPlaying','state':state,'wait':1200}]
for p in L['panes'][1:]:
    steps.append({'name':'set_'+p['id'],'js':f"document.querySelector('[data-pane={p['id']}]').click()",'wait':700})
env=dict(os.environ, PAGE='settings', W='920', H='640', BG='#333', STEPS=json.dumps(steps), OUT='/tmp/shots')
r=subprocess.run('timeout 200 xvfb-run -a -s "-screen 0 1280x800x24" node_modules/.bin/electron --no-sandbox --disable-gpu tools-shot/ui.js',shell=True,env=env,cwd='/home/claude/spindle-windows/app',capture_output=True,text=True)
print([l for l in (r.stdout+r.stderr).splitlines() if 'rror' in l and 'dbus' not in l][:5])
