"""Publish measured pane weights, identical-input controls, and the moving body-panel reflection."""
import argparse,json,shutil
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
def read(p):return json.loads(p.read_text(encoding='utf8'))
parser=argparse.ArgumentParser(description=__doc__)
for name in ['before','after','output']:parser.add_argument(name,type=Path)
args=parser.parse_args();args.output.mkdir(exist_ok=True,parents=True)
before,after=(read(p/'pane.json')['rows'] for p in (args.before,args.after))
measurements=[]
def font(size):
    try:return ImageFont.truetype('segoeui.ttf',size)
    except OSError:return ImageFont.load_default(size=size)
w,h=560,315;sheet=Image.new('RGB',(w*3,(h+34)*3+39),'#14201b')
d=ImageDraw.Draw(sheet)
for col,t in enumerate(['Cabin with pane hidden','Previous glazing','Corrected sheet Fresnel']):d.text((col*w+8,4),t,font=font(23),fill='white')
for i,(b,a) in enumerate(zip(before,after,strict=True)):
    assert b['requestedAngle']==a['requestedAngle'] and b['camera']==a['camera'] and b['backing']==a['backing'] and b['rayDepths']==a['rayDepths']==[1]
    assert abs(a['measuredF']-a['independentPolarizationsF'])<.006 and abs(b['measuredF']-b['priorModelF'])<.006,(a['measuredF'],a['independentPolarizationsF'])
    deg=a['requestedAngle'];y=38+i*(h+34)
    d.text((8,y),f"{a['actualMeanAngle']:.1f}° incidence",font=font(22),fill='white')
    for col,(folder,key) in enumerate([(args.before,'cabin'),(args.before,'combined'),(args.after,'combined')]):
        p=folder/f'pane-{deg}-{key}.jpg'
        with Image.open(p) as im:
            assert max(v[1]-v[0] for v in im.getextrema())>30,p
            sheet.paste(im.convert('RGB').resize((w,h),Image.Resampling.LANCZOS),(col*w,y+31))
    measurements.append({'rayIncidenceDeg':a['actualMeanAngle'],'rays':a['sampledRays'],'distinctIntersections':a['rayDepths'],'oldWeight':b['measuredF'],'correctedWeight':a['measuredF'],'physicalClearSheet':a['independentPolarizationsF'],'reflection':a['reflectedRGB'],'transmitted':a['transmittedRGB'],'backing':a['backing'],'radiance':a['linear'],'camera':a['camera']})
sheet.save(args.output/'windshield.jpg',quality=92,subsampling=0)
data={'pane':after[0]['pane'],'samples':measurements,'textureAudit':read(args.after/'color.json'),'paint':read(args.before/'paint.json')}
(args.output/'optics.json').write_text(json.dumps(data,indent=2)+'\n',encoding='utf8')
shutil.copyfile(args.before/'paint-strips.mp4',args.output/'paint-strips.mp4')
row=Image.new('RGB',(w*3,h),'#14201b')
for i,frame in enumerate([0,35,71]):
    with Image.open(args.before/f'paint-{frame}.jpg') as im:row.paste(im.resize((w,h),Image.Resampling.LANCZOS),(w*i,0))
row.save(args.output/'paint-strips.jpg',quality=93,subsampling=0)
