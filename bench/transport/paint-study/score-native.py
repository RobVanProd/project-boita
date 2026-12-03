"""Compare identically registered paint samples and retain uncompressed native sample identities."""
from pathlib import Path
import argparse,csv,json,gzip,hashlib
from PIL import Image,ImageDraw,ImageFont
import numpy as np

def summarize(value):
    y=value@np.array([.2126,.7152,.0722])
    return {"rgbMean":value.mean(axis=0).tolist(),"mean":float(y.mean()),"median":float(np.median(y)),"p95":float(np.percentile(y,95)),"p99":float(np.percentile(y,99))}
def delta(original,candidate):
    a=summarize(original);b=summarize(candidate)
    return {"control":a,"candidate":b,"ratioMean": b["mean"]/a["mean"] if a["mean"]>0 else None}
def load(folder,case,field):
    path=folder/f"{case}-{field}.f32.gz"
    return np.frombuffer(gzip.decompress(path.read_bytes()),dtype="<f4").reshape(-1,4)
def beauty_patch(root, case):
    samples = np.array(case["xy"][:case["paintCount"]])
    cx, cy = np.mean(samples, axis=0)
    box = (round(cx-270), round(cy-90), round(cx+270), round(cy+90))
    full = root / (case["name"] + ".png")
    patch = (Image.open(full).convert("RGB").crop(box) if full.is_file()
             else Image.open(root / (case["name"] + "-crop.png")).convert("RGB"))
    return patch, box[:2]

def save_sheet(base,trial,records,out):
    panels=Image.new('RGB',(1080,3*218+58),'#f2f0ea')
    d=ImageDraw.Draw(panels)
    f=ImageFont.load_default(size=17); fbig=ImageFont.load_default(size=24)
    d.text((18,10),'Released teal paint',font=fbig,fill='#272727')
    d.text((554,10),'Measured green metallic fit',font=fbig,fill='#272727')
    for i,case in enumerate(records):
        pts=np.array(case["xy"][:case["paintCount"]]); center=np.mean(pts,axis=0)
        for x,root in [(0,base),(540,trial)]:
            im,origin=beauty_patch(root,case)
            cx,cy=center;box=(round(cx-270),round(cy-90),round(cx+270),round(cy+90))
            panels.paste(im,(x,55+i*218))
        d.text((14,238+i*218),case["name"],font=f,fill='#282828')
    panels.save(out/'paired-paint.jpg',quality=95)
def main():
    ap=argparse.ArgumentParser();ap.add_argument('control',type=Path);ap.add_argument('candidate',type=Path);ap.add_argument('out',type=Path)
    args=ap.parse_args();args.out.mkdir(parents=True,exist_ok=True);A,B=args.control,args.candidate
    meta=[json.loads((d/'capture.json').read_bytes()) for d in [A,B]]
    assert all(not m['errors'] and m['initial']['dirty'] is False for m in meta)
    out={'sources':[m['source'] for m in meta],'bundles':[m['bundle'] for m in meta],'cases':{}}
    for aa,bb in zip(meta[0]['cases'],meta[1]['cases']):
        for k in ['name','camera','lens','spots','exposure','weather','time','xy','paintCount']:assert aa[k]==bb[k],k
        n=aa['name'];N=aa['paintCount'];xy=np.array(aa['xy'][:N])
        alb,alb2=[load(d,n,'albedo') for d in [A,B]]
        assert np.array_equal(alb,alb2)
        expected=np.array(meta[0]['initial']['paint']['color'])
        valid=np.max(abs(alb[:N,:3]-expected),axis=1)<.003
        _,ix=np.unique(xy,axis=0,return_index=True);ids=np.sort(ix[valid[ix]])
        assert len(ids)>500 and (n=='overcast-quarter' or len(ids)==N)
        dims=load(A,n,'normals');norm2=load(B,n,'normals')
        assert np.array_equal(dims,norm2)
        yx=xy[ids]; row={"registered":N,"uniquePaintPixels":len(ids),"candidateZeroOtherGeometryNormalChanges":True,"camera":aa['camera'],"exposure":aa['exposure']}
        for ch in ['direct','reflections','beauty-opaque']:
            sa,sb=[load(d,n,ch) for d in [A,B]]
            row[ch]=delta(sa[ids,:3],sb[ids,:3])
        if n=='night':
            pairs=[[load(d,n,'direct'),load(d,n,'no-follower')] for d in [A,B]]
            row['followingBeam']=delta(*[(a-b)[ids,:3] for a,b in pairs])
            road=[p[0][N:,:] for p in pairs]
            row['adjacentRoadSamples']=len(road[0]); row['maxAdjacentDirectDelta']=float(np.max(abs(road[0]-road[1])))
        rgb=[]
        for folder in [A,B]:
            patch,origin=beauty_patch(folder,aa)
            local=yx-origin
            rgb.append(np.array(patch)[local[:,1],local[:,0]])
        row['display']=[{"sRGBMedianChannels":np.median(im,axis=0).tolist(),"allChannelsAtLeast200":int((im>=200).all(axis=1).sum()),"allChannelsAtLeast245":int((im>=245).all(axis=1).sum()),"allChannelsAtLeast230":int((im>=230).all(axis=1).sum()),"medianMaxByte":float(np.median(im.max(axis=1)))}for im in rgb]
        out['cases'][n]=row
    save_sheet(A,B,meta[0]['cases'],args.out)
    (args.out/'native-comparison.json').write_text(json.dumps(out,indent=2)+'\n')
    for k,r in out['cases'].items():
        print(k,r['uniquePaintPixels'],{c:round(r[c]['ratioMean'],3) if r[c]['ratioMean'] is not None else None for c in ['direct','reflections','beauty-opaque','followingBeam'] if c in r},r['display'])
if __name__=='__main__': main()
