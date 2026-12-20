import json, subprocess, os, time
S = {s['name']: s['default'] for s in json.load(open('/home/claude/spindle-windows/shared/settings.schema.json'))['settings']}
cover = 'file:///home/claude/spindle-windows/app/tools-shot/fixtures/test-cover.png'
now = int(time.time()*1000)
lines = [{'t':i*4.0,'s':s} for i,s in enumerate(['(synthetic test lyrics)','Driving through the quiet town','Lights are low and the road is wide','Nothing left to say tonight','We keep the radio on','Hold the line, hold the line','Dawn is coming up behind us','And the song goes on and on','Counting stars on the dashboard','Wherever the highway leads','Bring me home before the sun'])]
track = {'title':'Midnight Drive','artist':'The Test Band','artworkURL':cover,'position':17.5,'duration':215,'isPlaying':True,'polledAt':now,'source':'Spotify'}
st = lambda stage, **kw: {'settings':{**S,'lockStage':stage,'glowOn':True,'glowOnLock':True,**kw},'track':track,'lyrics':lines,'tint':{'r':1,'g':.45,'b':.5},'audioLevel':0,'audioAgeMs':1e9,'bands':[.5]*8}
steps=[{'name':'lock_lyrics','state':st(2),'wait':2200},
       {'name':'lock_cover','state':st(1),'wait':2200},
       {'name':'lock_record','state':st(0),'wait':2200}]
env=dict(os.environ, PAGE='lock', W='1600', H='900', BG='linear-gradient(135deg,#1d2b4a,#6a4a7a)', STEPS=json.dumps(steps), OUT='/tmp/shots')
r=subprocess.run('timeout 150 xvfb-run -a -s "-screen 0 1700x1000x24" node_modules/.bin/electron --no-sandbox --disable-gpu tools-shot/ui.js',shell=True,env=env,cwd='/home/claude/spindle-windows/app',capture_output=True,text=True)
print([l for l in (r.stdout+r.stderr).splitlines() if 'rror' in l and 'dbus' not in l][:5])
