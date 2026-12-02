"""Serve the captured lab evidence alongside the existing local review gallery."""
from pathlib import Path
from html import escape
import argparse, json
import shutil

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--root', type=Path, default=Path('bench/results/transport/road-lab'))
parser.add_argument('--output', type=Path, default=Path('bench/results/transport/review/lab'))
parser.add_argument('--preview-url', default='http://127.0.0.1:4173', help='URL of the live local Vite preview')
args=parser.parse_args()

root=args.root
dest=args.output
dest.mkdir(parents=True,exist_ok=True)
def copy(file,name):
    target=dest/name
    target.parent.mkdir(parents=True,exist_ok=True)
    shutil.copy2(file,target)
    return name

subjects=[('original','City Sample · standard'),('city-close','City Sample · close detail'),('pickup','Switchboard · pickup'),('sedan','Switchboard · sedan')]
subjects=[(k,v) for k,v in subjects if (root/'vehicle-grid/noon'/k/'audit.json').is_file() and (root/'vehicle-grid/noon'/k/'pickup.jpg').is_file()]
if not subjects:raise ValueError('Capture the noon vehicle grid with lab-fleet.mjs before building the gallery.')
noon_audit=json.loads((root/'vehicle-grid/noon'/subjects[0][0]/'audit.json').read_text())
if noon_audit.get('originalVehicle')=='coastal-work-pickup':
    subjects=[(k,'BIOTA work pickup' if k=='original' else label) for k,label in subjects]
weathers=['noon','sunset','overcast','wet']
weather_options=[]
for weather in weathers:
    available=True
    for subject,_ in subjects:
        path=root/'vehicle-grid'/weather/subject
        if not (path/'audit.json').is_file() or not (path/'pickup.jpg').is_file():
            available=False
            break
    if available:
        weather_options.append(weather)
        for subject,_ in subjects:
            copy(root/'vehicle-grid'/weather/subject/'pickup.jpg',f'vehicles/{weather}/{subject}.jpg')

def item_img(url,label):
    return '<figure><a href="'+url+'"><img src="'+url+'" alt="'+escape(label)+'"></a><figcaption>'+escape(label)+'</figcaption></figure>'
def vehicle_figure(subject,label):
    image=f'vehicles/noon/{subject}.jpg'
    street=f'PREVIEW_URL/lab/?labView=pickup&amp;labContext=street&amp;labVehicle={subject}&amp;weather=noon'
    return (f'<figure><a href="{image}"><img src="{image}" alt="{escape(label)}"></a>'
            f'<figcaption>{escape(label)} · <a class="street" href="{street}">View on street</a></figcaption></figure>')
vehicles=''.join(vehicle_figure(subject,label) for subject,label in subjects)
conditions=''.join('<option>'+w+'</option>' for w in weather_options)
props=[
 ('Roadside leaf and soil coverage',root/'deposit-coverage.json','deposit-coverage.json'),
 ('Source geometry checks',root/'oak/geometry.json','oak-geometry.json'),
 ('Wind attachment checks',root/'oak/wind.json','oak-wind.json'),
 ('Surface measurements (CSV)',root/'final-evaluation/surface-error.csv','surface-error.csv'),
 ('Capture provenance',root/'final-evaluation/provenance.json','provenance.json'),
 ('Wet reflections before and after',root/'wet-reflection-comparison.jpg','wet-reflection-comparison.jpg'),
 ('Calibration with full surroundings',root/'chart-world/chart-world.csv','chart-world.csv')]
links=' · '.join('<a href="'+copy(p,n)+'">'+label+'</a>' for label,p,n in props if p.is_file())
lights=''.join(item_img(copy(root/'final-evaluation'/(w+'.png'),'lighting/'+w+'.png'),w.capitalize()) for w in weathers if (root/'final-evaluation'/(w+'.png')).is_file())
oak=''
if all((root/'oak'/side/'audit.json').is_file() for side in ('before','after')):
    oak='<section><h2>Canopy structure</h2><div class="grid">'+''.join(item_img(copy(root/'oak'/side/'canopy.png',side+'-oak.png'),label) for side,label in [('before','Original scaffold'),('after','Connected twigs and curved scaffold')])+'</div></section>'
scan=root/'oak/optics/noon'
if (scan/'canopy-1080.jpg').is_file():
    oak+='<section><h2>Scanned leaf study</h2>'+item_img(copy(scan/'canopy-1080.jpg','oak-blades.jpg'),'Same canopy camera and wind phase, original leaf sprays and individually oriented scanned blades')
    if (scan/'wind-comparison.mp4').is_file():
        oak+='<video style="width:100%" controls preload="metadata" src="'+copy(scan/'wind-comparison.mp4','oak-wind.mp4')+'"></video>'
    oak+='<p><a href="PREVIEW_URL/lab-oak-optics/?labView=canopy&amp;oak=scans">Explore the scanned oak in the live lab</a></p></section>'
integrated=root/'integrated-canopy'
canopy_link=''
if all((integrated/name).is_file() for name in ('overview.jpg','canopy.jpg','REPORT.md')):
    canopy_link='<a href="#scanned-skylight">Oak lighting comparison</a>'
    oak+='<section id="scanned-skylight"><h2>Skylight through the scanned oak</h2>'
    for view,label in [('overview','The ten-metre station'),('canopy','Close canopy')]:
        oak+=item_img(copy(integrated/(view+'.jpg'),'scanned-skylight-'+view+'.jpg'),label+' with the same blades and wind phase in each lighting comparison')
    if (integrated/'detail.jpg').is_file():
        oak+='<p><a href="'+copy(integrated/'detail.jpg','scanned-skylight-detail.jpg')+'">Inspect the leaves at native pixel scale</a></p>'
    oak+='<p><a href="PREVIEW_URL/lab-oak-optics/?oak=scans-backlit&amp;labView=canopy&amp;weather=noon">Explore the combined foliage and lighting study</a></p></section>'
charts=''
if (root/'final-evaluation'/'noon-chart.png').exists():
    charts='<section><h2>Reference targets</h2>'+item_img(copy(root/'final-evaluation'/'noon-chart.png','chart-comparison.png'),'Noon chart and spheres')+'</section>'
if (root/'chart-world/chart-world.png').is_file():
    charts+='<section><h2>Effect of the surrounding street</h2>'+item_img(copy(root/'chart-world/chart-world.png','chart-world.png'),'WebGPU, clipped Cycles and Cycles with full surroundings')+'</section>'
leaf=root/'leaf-transport'
if (leaf/'canopy-comparison.png').is_file() and (leaf/'transport/wet/temporal.json').is_file():
    charts+='<section><h2>Indirect light through leaves</h2>'+item_img(copy(leaf/'canopy-comparison.png','leaf-light.png'),'Matched controls and reverse-side sky lighting across four conditions')+'<p><a href="PREVIEW_URL/lab-leaf-transport/?labContext=cutaway&amp;labView=canopy&amp;weather=overcast">View reverse-side lighting</a></p></section>'
seam=''
ground=root/'ground-review/noon/original'
if (ground/'audit.json').exists() and (ground/'seam-without-deposits.jpg').exists():
    seam='<section><h2>Sidewalk and verge</h2><div class="grid">'+''.join(item_img(copy(ground/(n+'.jpg'),n+'.jpg'),label) for n,label in [('seam-without-deposits','Existing concrete and turf'),('seam','With deposited leaves and stems')])+'</div></section>'
page="""<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BIOTA · Roadside laboratory</title>
<style>*{box-sizing:border-box}body{margin:0;background:#131715;color:#edece6;font:16px/1.55 system-ui,sans-serif}main{max-width:1480px;margin:auto;padding:24px clamp(16px,4vw,60px) 64px}nav{display:flex;gap:1.5rem;flex-wrap:wrap}h1{font-size:clamp(2rem,4vw,3.8rem);margin:.6em 0 .2em;letter-spacing:-.045em}h2{font-size:1.4rem;margin:.8em 0 .5em}section{margin:2rem 0}figure{margin:0}figcaption{margin:.25rem 0 .75rem}img{width:100%;height:auto;display:block}a{color:#b8dcbe}p{max-width:82ch;color:#d2d1c8}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}select{background:#27352e;color:white;border:1px solid #5f7367;padding:.3rem;border-radius:.25rem}header{display:flex;align-items:center;justify-content:space-between;gap:1rem}@media(max-width:650px){.grid{grid-template-columns:1fr}}</style>
<main><nav><a href="PREVIEW_URL/lab/">Open interactive lab</a> CANOPY_LINK <a href="../street-pass/">Street and ten reference images</a></nav><h1>Roadside laboratory</h1>
<section><header><h2>Vehicle comparison</h2><label>Weather <select id="weather">OPTIONS</select></label></header><p>The captured configurations share the same axle position, lens and exposure in the ten-metre cutaway. Open a street view to see each vehicle with the surrounding buildings and trees.</p><div class="grid" id="vehicles">VEHICLES</div></section>SEAM OAK
<section id="renderer-comparison"><h2>WebGPU and Cycles</h2><p>Both renderers use the exported vehicle, trees, surfaces, camera and sky. The WebGPU irradiance field and reflection probe include surrounding scenery beyond the cutaway.</p><div class="grid">LIGHTS</div></section>CHARTS
<footer>LINKS</footer></main>
<script>document.querySelector('#weather').onchange=e=>{
  for (const figure of document.querySelectorAll('#vehicles figure')) {
    const img=figure.querySelector('img'), url=new URL(img.src), path=url.pathname.split('/');
    path[path.length-2]=e.target.value; url.pathname=path.join('/');
    img.src=url; img.closest('a').href=url;
    const link=figure.querySelector('.street'), street=new URL(link.href);
    street.searchParams.set('weather',e.target.value); link.href=street;
  }
}</script></html>"""
if not lights:
    start=page.index('<section id="renderer-comparison">'); end=page.index('</section>',start)
    page=page[:start]+page[end+len('</section>'):]
for token,html in [('OPTIONS',conditions),('VEHICLES',vehicles),('SEAM',seam),('OAK',oak),('LIGHTS',lights),('CHARTS',charts),('LINKS',links),('CANOPY_LINK',canopy_link)]:
    page=page.replace(token,html)
(dest/'index.html').write_text(page.replace('PREVIEW_URL',escape(args.preview_url.rstrip('/'),quote=True)),encoding='utf-8')
