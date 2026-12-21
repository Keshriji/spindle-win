import json, subprocess, os, time
S = {s['name']: s['default'] for s in json.load(open('/home/claude/spindle-windows/shared/settings.schema.json'))['settings']}
cover = 'file:///home/claude/spindle-windows/app/tools-shot/fixtures/test-cover.png'
now = int(time.time()*1000)
texts = ['Driving through the quiet town','Lights are low and the road is wide','Nothing left to say tonight','We keep the radio on','Hold the line hold the line','Dawn is coming up behind us','And the song goes on and on','Counting stars on the dashboard','Wherever the highway leads','Bring me home before the sun']
lines = [{'t':i*4.0,'s':s} for i,s in enumerate(texts)]
def state(style, pos, **kw):
    track = {'title':'Midnight Drive','artist':'The Test Band','artworkURL':cover,'position':pos,'duration':215,'isPlaying':False,'polledAt':now,'source':'Spotify'}
    return {'settings':{**S,'lockStage':2,'lyricStyle':style,'glowOn':False,**kw},'track':track,'lyrics':lines,'tint':{'r':1,'g':.45,'b':.5},'audioLevel':0,'audioAgeMs':1e9,'bands':[0]*8}
steps=[{'name':'style0_constellation','state':state(0,13.3),'wait':2600},
       {'name':'style1_bigwords','state':state(1,13.9),'wait':2600},
       {'name':'style2_focus','state':state(2,13.5),'wait':2400},
       {'name':'style3_terminal','state':state(3,13.9),'wait':2400},
       {'name':'style1_behind','state':state(1,13.9,constellationBehind=True),'wait':2400}]
env=dict(os.environ, PAGE='lock', W='1600', H='900', BG='#222', STEPS=json.dumps(steps), OUT='/tmp/shots')
r=subprocess.run('timeout 200 xvfb-run -a -s "-screen 0 1700x1000x24" node_modules/.bin/electron --no-sandbox --disable-gpu tools-shot/ui.js',shell=True,env=env,cwd='/home/claude/spindle-windows/app',capture_output=True,text=True)
print([l for l in (r.stdout+r.stderr).splitlines() if ('rror' in l or 'PAGE' in l) and 'dbus' not in l and 'Security' not in l][:6])
