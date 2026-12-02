"""Publish BIOTA-only holdout images and a compact camera/material receipt. Originals stay local."""
import argparse,hashlib,json,subprocess,tempfile
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('capture',type=Path)
parser.add_argument('reference_originals',type=Path)
parser.add_argument('output',type=Path)
parser.add_argument('--standard',type=Path,help='Same-build 64-frame settled V0, V1, V4, V7 reference captures')
args=parser.parse_args()
root=Path(__file__).resolve().parents[2]
recipe=json.loads((root/'bench/transport/holdout-poses.json').read_text(encoding='utf-8-sig'))
receipt=json.loads((args.capture/'holdouts.json').read_text(encoding='utf8'))
def sha(data):
    return hashlib.sha256(data).hexdigest()
def font(size):
    try:return ImageFont.truetype('segoeui.ttf',size)
    except OSError:return ImageFont.load_default()
labels={'bank':'Ground beyond the verge','oak':'Whole roadside crown','workshop':'Service lot and its edges',
        'coast':'Standing on the shore','launch':'Launch at near water height','shoal':'Oblique wake and seabed',
        'pane':'Oblique windshield','cabin':'Night cabin'}
if set(receipt['poses'])!=set(labels):raise ValueError('Incomplete holdout set')
review={'recipe':receipt['recipe'],'bundle':receipt['bundle'],'cameras':{},'realTimeMotion':{},'references':{}}
sheet=Image.new('RGB',(1280,4*395),(25,29,31));draw=ImageDraw.Draw(sheet)
args.output.mkdir(parents=True,exist_ok=True)
for i,pose in enumerate(recipe['poses']):
    key=pose['id']; row=receipt['poses'][key]; png=args.capture/(key+'.png');d=row['diagnostics']
    assert row['sha256']==sha(png.read_bytes())
    assert d['internalResolution']==d['outputResolution']=={'width':1920,'height':1080}
    review['cameras'][key]={k:v for k,v in row.items() if k!='diagnostics'}
    review['cameras'][key]['runtime']={k:d[k] for k in ['commit','sourceDirty','adapter','backend','browser','threeRevision',
                                      'quality','weather','time','seed','internalResolution','outputResolution','assetErrors','geometryErrors','errors']}
    review['cameras'][key]['fleetDetail']=d['fleetDetail']
    review['cameras'][key]['assetsSha256']=sha(json.dumps(d['assets'],sort_keys=True,separators=(',',':')).encode('utf8'))
    im=Image.open(png);assert im.size==(1920,1080)
    x,y=i%2*640,i//2*395
    draw.text((x+9,y+5),labels[key]+'  |  '+pose['weather'],fill='white',font=font(18))
    sheet.paste(im.convert('RGB').resize((640,360),Image.Resampling.LANCZOS),(x,y+31))
sheet.save(args.output/'holdouts.jpg',quality=92)
for m in recipe['motionWindows']:
    key=m['preset']+'-'+m['weather']; row=receipt['motion'][key]
    assert sha((args.capture/(key+'.webm')).read_bytes())==row['sha256']
    review['realTimeMotion'][key]={k:v for k,v in row.items() if k!='times'}
    review['realTimeMotion'][key]['observedCallbacks']=len(row['times'])
    review['realTimeMotion'][key]['callbackTimesMs']=row['times']
for p in sorted(args.reference_originals.glob('*.png')):
    with Image.open(p) as im:
        review['references'][p.name]={'sha256':sha(p.read_bytes()),'width':im.width,'height':im.height}
if len(review['references'])!=10:raise ValueError('Expected the ten local supplied PNGs')
(args.output/'holdouts.json').write_text(json.dumps(review,indent=2)+'\n',encoding='utf8')

if args.standard:
    for view in ['V0-night','V1-noon','V4-noon','V7-noon']:
        proof=json.loads((args.standard/(view+'.json')).read_text(encoding='utf8'))
        if proof['bundle']['sha256']!=receipt['bundle'] or proof['settleFrames']<64:
            raise ValueError('Wrong standard-view bundle or settling time')
    # Fixed source pixels at native resolution for checking geometry and material detail.
    close=Image.new('RGB',(1030,714),(25,29,31));pen=ImageDraw.Draw(close)
    for i,(view,x,y) in enumerate([('V1-noon',110,320),('V4-noon',470,655),('V7-noon',765,710),('V0-night',1150,715)]):
        tile=Image.open(args.standard/(view+'.png')).crop((x,y,x+505,y+325))
        px=i%2*515;py=i//2*357
        pen.text((px+6,py+3),view+' | native pixels',font=font(16),fill='white');close.paste(tile,(px,py+25))
    close.save(args.output/'surface-crops.jpg',quality=94)
    motion=args.capture/'V0-night.webm'
    kwargs=['ffmpeg','-hide_banner','-loglevel','error']
    target=args.output/'night-drive.mp4'
    subprocess.run([*kwargs,'-i',str(motion),'-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','20','-preset','fast',
                    '-fps_mode','passthrough','-movflags','+faststart','-y',str(target)],check=True)
    with tempfile.TemporaryDirectory() as temp:
        tiles=[(args.standard/'V0-night.png','Stationary chase camera at 42 s')]
        for t in [.5,1.5,2.5]:
            png=Path(temp)/(str(t)+'.png')
            subprocess.run([*kwargs,'-ss',str(t),'-i',str(motion),'-frames:v','1',str(png)],check=True)
            tiles.append((png,'Real-time chase +'+str(t)+' s'))
        detail=Image.new('RGB',(1160,570),(32,36,38));pen=ImageDraw.Draw(detail)
        for i,(png,label) in enumerate(tiles):
            tile=Image.open(png).crop((680,700,1252,946))
            x=i%2*580;y=i//2*285
            pen.text((x+6,y+4),label,font=font(20),fill='white');detail.paste(tile,(x,y+36))
        detail.save(args.output/'night-motion.jpg',quality=94)
