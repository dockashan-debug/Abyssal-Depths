"""Local-only cut list, FFmpeg composition and QC for Chromium recordings."""
from pathlib import Path
import argparse, base64, hashlib, json, os, re, subprocess as sp
os.chdir(Path(__file__).resolve().parent)
root = Path('takes')
root.mkdir(exist_ok=True)
game = Path('../ABYSSAL_DEPTHS_v18_Ultimates (1).html')
os.environ.setdefault('XDG_CACHE_HOME',str(root.resolve()/'cache'))
def run(cmd):
    return sp.run(cmd,check=True,stdout=sp.PIPE,stderr=sp.STDOUT,text=True).stdout
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()
def probe(path):
    return json.loads(run(['ffprobe','-v','error','-show_streams','-show_format','-of','json',path]))
def clock(t):
    return f'0:{int(t//60):02d}:{t%60:05.2f}'

HEADER="""[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Roman,C059,76,&H00EEF7FF,&H00FFFFFF,&H000A0410,&H6008000A,0,0,0,0,100,100,1,0,1,1,2,5,0,0,0,1
Style: Gold,DejaVu Sans,29,&H0094D7FF,&H00FFFFFF,&H000A0410,&H6008000A,-1,0,0,0,100,100,6,0,1,1,2,5,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
def overlay(scene,start,end):
    title=scene.get('card')
    if not title and 'text' not in scene:return ''
    out=[]
    length=min(end-start,5)
    def line(style,tags,words,delay=0):
        out.append(f'Dialogue: 1,{clock(start+delay)},{clock(start+length)},{style},,0,0,0,,{{\\fad(350,330){tags}}}{words}\n')
    if title:
        line('Roman',r'\move(960,737,960,710)\fs122\fsp10\blur0.7\bord2','ABYSSAL DEPTHS')
        line('Gold',r'\pos(960,813)\bord0\shad0\p1','m 0 9 l 230 9 230 11 0 11 m 258 0 l 268 10 258 20 248 10 m 286 9 l 516 9 516 11 286 11',.14)
        if title=='open':
            line('Gold',r'\pos(960,878)\fsp9','THE LAST DOOR',.22)
        else:
            line('Gold',r'\pos(960,888)\fs30\fsp4','A GAME BY M.K.     /     MUSIC BY TALAL ARSHAD',.22)
    else:
        x,y=(1360,466) if scene.get('view')=='west' else (960,scene.get('y',808))
        line('Gold',fr'\pos({x},{y})\fsp7',scene['tag'])
        line('Roman',fr'\move({x},{y+88},{x},{y+74})\fs74\blur0.45',scene['text'],.08)
    return ''.join(out)

views={'wide':'null','cards':'crop=1600:900:160:90','intro':'crop=1280:720:320:180',
       'west':'crop=1232:694:0:180','north':'crop=1248:702:336:58','action':'crop=1376:774:272:154',
       'title':'crop=1104:622:618:388','menu':'crop=1536:864:192:108'}

def source_base(key):
    # Keep each recording and its timing markers together.
    local=root/key
    return local if local.with_suffix('.mkv').exists() else Path('sources')/key

def check(scenes,name):
    total=0
    sources={}
    edl=[]
    for s in scenes:
        key=s['take']
        base=source_base(key)
        path=base.with_suffix('.mkv')
        if key not in sources:
            meta=probe(path)
            v,a=meta['streams']
            assert (v['width'],v['height'],v['r_frame_rate'])==(1920,1080,'30/1')
            assert (a['sample_rate'],a['channels'])==('48000',2)
            sources[key]=float(meta['format']['duration'])
        marks=json.loads(base.with_suffix('.json').read_text())
        pos=marks[s['at']]+s.get('offset',0)
        frames=round(s['seconds']*30)
        assert frames>0 and abs(s['seconds']*30-frames)<.001
        assert pos>=0 and pos+s['seconds']<=sources[key],s
        assert s.get('view','wide') in views
        edl.append(dict(frame=total,take=key,start=round(pos,4),frames=frames))
        if not s.get('mute'):
            log=run(['ffmpeg','-hide_banner','-ss',str(pos),'-t',str(s['seconds']),'-i',str(path),'-vn','-af','volumedetect','-f','null','-'])
            peak=float(re.search(r'max_volume: ([-.\d]+)',log)[1])
            assert peak>-80,(s,peak)
            edl[-1]['peak']=peak
        total+=frames
    assert (450<=total<=600 if name=='sample' else 4500<=total<=5100)
    (root/(name+'.edl.json')).write_text(json.dumps(edl,indent=2))
    print(name,len(scenes),'shots,',total,'frames,',total/30,'seconds',flush=True)
    return edl,total/30

def render(scenes,name,edl,total):
    score=root/'boss.mp3'
    score.write_bytes(base64.b64decode(re.search(rb'boss:"data:audio/mpeg;base64,([^"]+)',game.read_bytes())[1]))
    args=['ffmpeg','-nostdin','-y','-v','error','-filter_complex_threads','3']
    graph=[]; sources=''; captions=HEADER; t=0
    for i,s in enumerate(scenes):
        path=source_base(s['take']).with_suffix('.mkv')
        pos=edl[i]['start']
        d=s['seconds'];frames=round(d*30)
        args+=['-threads','1','-ss',str(pos),'-t',str(d+.1),'-i',str(path)]
        view=s.get('view','wide')
        vf=[views[view],"scale=1920:1080:flags=lanczos:out_color_matrix=bt709",'setsar=1']
        if view=='title':
            vf+=['eq=brightness=-0.035:saturation=1.08','vignette=PI/4']
            vf += [f'drawbox=0:{y}:iw:ih:black@0.052:t=fill' for y in range(440,930,22)]
        if 'fade' in s:
            vf+=['fade=in:d='+str(s['fade']),f"fade=out:st={d-s['fade']}:d={s['fade']}"]
        graph.append(f'[{i}:v]trim=end_frame={frames},setpts=N/(30*TB),'+','.join(vf)+f'[v{i}]')
        gain=0 if s.get('mute') else s.get('gain',9)
        graph.append(f'[{i}:a]atrim=end_sample={frames*1600},asetpts=N/SR/TB,highpass=f=65,volume={gain},alimiter=limit=0.66:level=0:latency=1,afade=in:d=0.065,afade=out:st={d-.1}:d=0.1[a{i}]')
        captions+=overlay(s,t,t+d)
        sources+=f'[v{i}][a{i}]'
        t+=d
    ass=root/(name+'.ass');ass.write_text(captions)
    args+=['-ss','12' if name=='sample' else '0','-i',str(score)]
    bed=f'[{len(scenes)}:a]aresample=48000'
    if name=='final':
        # The boss track fades to silence at 107s. Bring in the title theme
        # during the transition to floor III, well before either track's tail.
        title=root/'title.mp3'
        title.write_bytes(base64.b64decode(re.search(rb'title:"data:audio/mpeg;base64,([^"]+)',game.read_bytes())[1]))
        args+=['-ss','60','-i',str(title)]
        graph.extend([bed+',atrim=duration=101,asetpts=PTS-STARTPTS[first]',
                      f'[{len(scenes)+1}:a]aresample=48000,asetpts=PTS-STARTPTS[second]'])
        bed='[first][second]acrossfade=d=4:c1=qsin:c2=qsin'
    # The live boss encounter already contains the score. Cross to that mix.
    music=''
    for j,shot in enumerate(scenes):
        if shot.get('live_score'):
            begin=edl[j]['frame']/30
            end=begin+shot['seconds']
            music+=f",volume='if(between(t,{begin},{end}),0,if(lt(t,{begin}),min(1,({begin}-t)/0.5),min(1,(t-{end})/0.4)))':eval=frame"
    graph.extend([sources+f'concat=n={len(scenes)}:v=1:a=1[pic][live]',
        f'[pic]fps=30,ass={ass},format=yuv420p[video]',
        f'{bed},atrim=duration={total},volume=0.74{music},afade=in:d=0.5,afade=out:st={total-1.55}:d=1.55[score]',
        '[live]asplit[fx][key]',
        '[score][key]sidechaincompress=threshold=0.09:ratio=3:attack=10:release=280[bed]',
        '[fx][bed]amix=inputs=2:normalize=0:duration=first,acompressor=threshold=0.22:ratio=2:attack=10:release=180:makeup=1.45,alimiter=limit=0.84:level=0:latency=1[mix]'])
    output=root/f'abyssal-depths-{name}.mp4'
    sp.run(args+['-filter_complex',';'.join(graph),'-map','[video]','-map','[mix]','-t',str(total),
        '-c:v','libx264','-crf','16','-preset','veryfast','-threads','4','-g','60','-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',
        '-c:a','aac','-b:a','224k','-ar','48000','-ac','2','-movflags','+faststart','-metadata','title=Abyssal Depths | The Last Door',str(output)],check=True)
    validate(output,total)

def validate(output,total):
    v,a=probe(output)['streams']
    assert (v['width'],v['height'],v['codec_name'],v['pix_fmt'],v['avg_frame_rate'])==(1920,1080,'h264','yuv420p','30/1')
    assert int(v['nb_frames'])==round(total*30)
    assert (a['codec_name'],a['channels'],a['sample_rate'])==('aac',2,'48000')
    assert abs(float(a['duration'])-total)<.05
    qc=run(['ffmpeg','-hide_banner','-nostats','-xerror','-i',str(output),'-vf','blackdetect=d=0.5:pix_th=0.025,freezedetect=n=-55dB:d=2','-af','silencedetect=n=-55dB:d=1,ebur128=peak=true:framelog=verbose','-f','null','-'])
    report={'sha256':digest(output),'source':digest(game),'frames':v['nb_frames'],'video':v['duration'],'audio':a['duration'],
        'checks':[s.strip() for s in qc.splitlines() if re.search('freeze_|black_start|silence_start|LUFS|Peak:',s)]}
    print(json.dumps(report,indent=2))
    output.with_suffix('.qc.json').write_text(json.dumps(report,indent=2))
    assert not re.search('black_start|silence_start',qc)
    assert float(re.findall(r'Peak:\s+([-\d.]+)',qc)[-1])<0
    sp.run(['ffmpeg','-loglevel','error','-y','-i',str(output),'-vf',f'fps={24/total},scale=384:216,tile=4x6','-frames:v','1',str(output.with_suffix('.jpg'))],check=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('name',choices=['sample','final'])
    parser.add_argument('--check-only',action='store_true')
    parser.add_argument('--approved-sample-sha256')
    args=parser.parse_args()
    if args.name=='final' and not args.check_only:
        sample=root/'abyssal-depths-sample.mp4'
        if not sample.exists():sample=Path('review')/sample.name
        if not sample.exists() or args.approved_sample_sha256!=digest(sample):
            parser.error('Final render requires the SHA-256 of the sample approved by the user')
    scenes=json.loads(Path(args.name+'.json').read_text())
    edl,total=check(scenes,args.name)
    if not args.check_only:render(scenes,args.name,edl,total)
