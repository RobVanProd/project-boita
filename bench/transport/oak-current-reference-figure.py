"""Publish registered per-pixel light and identical crops from the two immutable streets."""
import argparse,csv,gzip,io
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFont
from exr import read_exr,layer_rgb

p=argparse.ArgumentParser(description=__doc__)
p.add_argument('historical',type=Path,help='Historical street-reference/front')
p.add_argument('current',type=Path,help='Current reference/front')
p.add_argument('mask',type=Path)
p.add_argument('output',type=Path)
a=p.parse_args();a.output.mkdir(parents=True,exist_ok=True)
mask=np.asarray(Image.open(a.mask))>0
Y=np.array([.2126,.7152,.0722])
def load(folder,stem):
    frames=[]
    for seed in (17,83):
        x=read_exr(folder/f'{stem}-{seed}'/'reference.exr'); assert np.all(x['transport.Object Index.X'][mask]==1)
        rgb=lambda key:layer_rgb(x,key)
        frames.append({'beauty':rgb('Combined'),'directDiffuse':rgb('Diffuse Direct')*rgb('Diffuse Color'),
           'indirectDiffuse':rgb('Diffuse Indirect')*rgb('Diffuse Color'),'directGlossy':rgb('Glossy Direct')*rgb('Glossy Color'),'indirectGlossy':rgb('Glossy Indirect')*rgb('Glossy Color')})
    return frames
old=load(a.historical,'full-1024');new=load(a.current,'wood-4096')
yy,xx=np.where(mask);terms=list(old[0]);v=[]
for pair in (old,new):
    for fram in pair:
        v.extend([(fram[k]@Y)[mask] for k in terms])
text=io.StringIO(newline='');w=csv.writer(text);w.writerow(['x','y']+[f'{date}-{seed}-{k}Y' for date in ('historical','current') for seed in (17,83) for k in terms])
for i,(x,y) in enumerate(zip(xx,yy)):w.writerow([int(x),int(y),*[f'{s[i]:.9g}' for s in v]])
(a.output/'front-bark.csv.gz').write_bytes(gzip.compress(text.getvalue().encode('utf8'),mtime=0))
def font(sz):
    for ft in ['segoeui.ttf','DejaVuSans.ttf']:
        try:return ImageFont.truetype(ft,sz)
        except OSError:pass
    return ImageFont.load_default()
sheet=Image.new('RGB',(1030,574),(23,25,27));label=ImageDraw.Draw(sheet)
for c,(tag,frames) in enumerate([('Previous street',old),('Current street',new)]):
    xoff=10+c*515
    label.text((xoff+5,4),tag,font=font(21),fill=(239,239,239))
    for row,(key,title) in enumerate([('beauty','Combined outgoing light'),('indirectDiffuse','Diffuse indirect light')]):
        rgb=np.mean([f[key] for f in frames],axis=0).clip(0,1)
        rgb=np.where(rgb<=.0031308,12.92*rgb,1.055*rgb**(1/2.4)-.055)
        pic=np.rint(255*rgb).astype('u1');pic[~mask]=[34,36,38]
        im=Image.fromarray(pic[90:180,105:306]);im=im.resize((500,224),Image.Resampling.NEAREST)
        top=40+row*263
        label.text((xoff,top-5),title,font=font(17),fill=(205,209,211))
        sheet.paste(im,(xoff,top+21))
sheet.save(a.output/'registered-bark.png')
