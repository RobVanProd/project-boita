"""Bake local material coverage into the workshop's existing three-sample asphalt budget.

World bounds in metres: X [-73,-33], Z [-59,15]. The top image row is +Z
(Three TextureLoader flips Y). Inputs are the checked-in CC0 scans. RGB blends
in linear light, normals in one world-aligned tangent frame, roughness in slope
variance. The alpha of the response carries uncovered mineral fraction.
"""
from pathlib import Path
import hashlib
import json
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "public/assets"
DENSITY = 20
WIDTH, HEIGHT = 40 * DENSITY, 74 * DENSITY


def smooth(a, b, t):
    u = np.clip((t-a)/(b-a), 0, 1)
    return u*u*(3-2*u)


def scan(path, x, z, repeat, ox=0., oz=0.):
    # Prefilter the source to its footprint before bilinear world-space lookup.
    image = Image.open(path)
    if image.mode=='L':
        image=image.convert('RGB')
    resolution = min(image.width, round(repeat * DENSITY))
    tile = np.asarray(image.resize((resolution, resolution), Image.Resampling.BOX), dtype=np.float32)/255
    # RGBA response data are independent channels. Pillow's RGBA resize
    # premultiplies by the coverage channel, so filter them independently.
    if image.mode == "RGBA":
        tile = np.stack([np.asarray(c.resize((resolution,resolution), Image.Resampling.BOX), dtype=np.float32) for c in image.split()],axis=-1)/255
    u, v = (x+ox)/repeat*resolution-.5, -(z+oz)/repeat*resolution-.5
    i, j = np.floor(u).astype(int), np.floor(v).astype(int)
    a, b = (u-i)[..., None], (v-j)[..., None]
    return ((1-b)*((1-a)*tile[j%resolution,i%resolution]+a*tile[j%resolution,(i+1)%resolution])
            + b*((1-a)*tile[(j+1)%resolution,i%resolution]+a*tile[(j+1)%resolution,(i+1)%resolution])).astype(np.float32)


def noise(x, z, scale, seed):
    rng=np.random.default_rng(seed)
    grid=rng.random((128,128),dtype=np.float32)
    u,v=x/scale,z/scale
    i,j=np.floor(u).astype(int),np.floor(v).astype(int)
    a,b=smooth(0,1,u-i),smooth(0,1,v-j)
    return ((1-b)*((1-a)*grid[j%128,i%128]+a*grid[j%128,(i+1)%128])
            + b*((1-a)*grid[(j+1)%128,i%128]+a*grid[(j+1)%128,(i+1)%128]))


def route_distance(x, z, points):
    distance=np.full((HEIGHT,WIDTH),np.inf,dtype=np.float32)
    for (ax,az),(bx,bz) in zip(points,points[1:]):
        dx,dz=bx-ax,bz-az
        t=np.clip(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz),0,1)
        distance=np.minimum(distance,np.hypot(x-ax-t*dx,z-az-t*dz))
    return distance


def bake():
    x=np.arange(WIDTH,dtype=np.float32)[None,:]/DENSITY-73+.5/DENSITY
    z=15-(np.arange(HEIGHT,dtype=np.float32)[:,None]+.5)/DENSITY
    # The driving aisle bends around the north end of the real shop and
    # returns to the open road at its south end. Two short approaches reach
    # existing roller doors on the east facade, centered at -26.5 and -31.3.
    routes=[
        [(-37,3),(-43,3),(-50,1.8),(-55,-1),(-59,-6),(-60.8,-12),
         (-61,-24),(-61,-37),(-60,-42),(-57,-45),(-53,-46),(-45,-47),(-40,-50)],
        [(-40,-20),(-42,-22),(-44,-25),(-46,-26.4),(-49,-26.5)],
        [(-40,-36),(-43,-33.5),(-45.8,-31.6),(-49,-31.3)]]
    routes.extend([[(-61,k+3),(-62.5,k+1.2),(-64.3,k)] for k in (-44.86,-33.91,-22.82,1.08)])
    d=np.minimum.reduce([route_distance(x,z,route) for route in routes])
    # Repeated passes sweep loose sand out of a vehicle-width corridor. Gates
    # across the open road edge stay paved. Deposits start at unsealed borders,
    # parked wheel stops, and the sheltered edge of the actual concrete plinth.
    grain=noise(x,z,.22,47)
    drift=.57*noise(x,z,4.1,312)+.30*noise(x,z,1.12,128)+.13*grain
    edge=np.minimum(x+71,np.minimum(z+54,10-z))
    # Exposed pavement is cut back in places, with a much longer intact edge
    # between failures. Nearest wheel paths clear detached stone from the cut.
    weather=noise(x,z,7.2,308)
    broken=smooth(.32,.76,weather*.68+noise(x,z,2.25,621)*.32)
    edge_width=.15+3.4*broken**1.4
    fracture_jitter=(grain-.5)*.46+(noise(x,z,.69,114)-.5)*.76+(noise(x,z,1.51,788)-.5)*1.18
    protected=(1-smooth(-.28,1.20,edge-edge_width+fracture_jitter))
    # Loose fines lodge in the channels left by ravelled binder. The secondary
    # narrow branches only carry gravel close to the open verge or a primary cut.
    fault=noise(x,z,3.5,492)+.18*noise(x,z,.79,285)
    channel=1-smooth(.015,.105,np.abs(fault-.60))
    erosion=channel*(1-smooth(1.2,6.2,edge))*(.24+.68*broken)
    plinth=np.hypot(np.maximum(np.abs(x+54)-5.65,0),np.maximum(np.abs(z+31)-9.66,0))
    at_shop=1-smooth(.18,2.7,plinth+(drift-.5)*1.7)
    stop_z=((z+49-1.36+1.375)%2.75)-1.375
    stall_zone=smooth(-50,-48,z)*(1-smooth(-13,-11,z))
    behind_stops=(1-smooth(.35,1.45,np.abs(x+67.7)))*(1-smooth(.55,1.31,np.abs(stop_z)))*stall_zone
    # Accumulated fines break into individual aggregate patches under partial coverage.
    dust=np.clip((.028+.62*protected+.29*at_shop+.40*behind_stops+.53*erosion+.12*drift**2)
                 *(.56+.75*drift)*(.22+.78*smooth(.65,2.75,d)),0,.96)
    mineral=smooth(.07,.80,dust+(grain-.5)*.20+(noise(x,z,.72,909)-.5)*.15)
    # Light coastal shell persists in the lee of actual wheel stops and in a
    # few hollows. Most of the failed edge exposes crushed gray driveway stone.
    stops=(1-smooth(.4,1.0,np.abs(stop_z)))*(1-smooth(.25,1.06,np.abs(x+67.55)))*stall_zone
    hollow=(1-smooth(-.1,1.3,edge))*(1-broken)*smooth(.58,.80,weather*.3+noise(x,z,1.8,880)*.7)
    shell=np.clip((.90*stops+.70*hollow)*(.65+.47*drift),0,.95)
    tires=(1-smooth(.16,.62,np.abs(d-.82)))*(.42+.4*drift)
    a=scan(ASSETS/'pbr/aerial_asphalt_01_diff_2k.jpg',x,z,30,3.7,-9.6)[:,:,:3]
    g=scan(ASSETS/'pbr/sandy_gravel_02_balanced_diff_1k.jpg',x,z,2.5)[:,:,:3]
    ra=scan(ASSETS/'surface-response/aerial_asphalt_01_2k.png',x,z,30,3.7,-9.6)
    rg=scan(ASSETS/'surface-response/sandy_gravel_02_1k.png',x,z,2.5)
    gray=scan(ASSETS/'pbr/gravel_floor_02_diff_1k.jpg',x,z,2.0)[:,:,:3]
    gray_normal=scan(ASSETS/'pbr/gravel_floor_02_nor_gl_1k.jpg',x,z,2.0)[:,:,:2]
    gray_rough=scan(ASSETS/'pbr/gravel_floor_02_rough_1k.jpg',x,z,2.0)
    if gray_rough.ndim==3:
        gray_rough=gray_rough[:,:,0]
    # Ravelled asphalt retains islands of bonded material among the loose
    # stones. The measured aerial photo supplies their original binder colour.
    # The driest pockets behind the stops collect a thicker layer of shell.
    fragment_field=.48*noise(x,z,.94,431)+.32*noise(x,z,.27,641)+.20*grain
    bonded=.15+.58*smooth(.22,.78,fragment_field)
    mineral*=1-bonded*(1-.91*shell)
    f=mineral[:,:,None]
    linear=lambda c: np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
    albedo=linear(a)*(1-.13*tires[:,:,None])*(1-f)+(linear(g)*shell[:,:,None]+linear(gray)*(1-shell[:,:,None]))*f
    normal=ra[:,:,:2]*(1-f)+(rg[:,:,:2]*shell[:,:,None]+gray_normal*(1-shell[:,:,None]))*f
    rough=((np.maximum(.1,ra[:,:,2]-.09*tires)**4)*(1-mineral)+((rg[:,:,2]**4)*shell+(gray_rough**4)*(1-shell))*mineral)**.25

    # Paving was patched along three failures in the turning aisle. Each
    # repair ends inside intact asphalt. The old binder breaks through at the
    # edge, then the new mix supplies its own aggregate, roughness and slopes.
    patch = np.zeros_like(mineral)
    for path,width in [
        ([(-60.4,-41.8),(-60.7,-39.9),(-60.2,-37.6),(-60.8,-36.7)], .72),
        ([(-46.8,-9.4),(-48.8,-10.3),(-50.3,-11.7),(-51.0,-13.7),(-52.1,-14.9)], .66),
        ([(-46.5,.8),(-48.8,.35),(-51.4,-.62),(-53.2,-1.00)], .52)
    ]:
        center=route_distance(x,z,path)
        width_field=width*(.41+1.04*noise(x,z,1.71,21))
        edge=center-width_field+(noise(x,z,.51,52)-.5)*.39+(grain-.5)*.22
        patch=np.maximum(patch,(1-smooth(-.09,.10,edge))*(1-.30*mineral))
    fresh=scan(ASSETS/'pbr/asphalt_02_diff_1k.jpg',x,z,3.0,-1.4,.85)
    patch_response=scan(ASSETS/'surface-response/asphalt_02_1k.png',x,z,3.0,-1.4,.85)
    albedo=albedo*(1-patch[:,:,None])+linear(fresh)*patch[:,:,None]*(.67+.22*weather[:,:,None])
    normal=normal*(1-patch[:,:,None])+patch_response[:,:,:2]*patch[:,:,None]
    rough=(rough**4*(1-patch)+(patch_response[:,:,2]-.08-.09*tires).clip(.34,.95)**4*patch)**.25
    mineral*=1-patch

    # Oil under parked engines and beside the outboard service bench seeps
    # into the real aggregate. The transparent perimeter has no other surface.
    oil=np.zeros_like(rough)
    rng=np.random.default_rng(173)
    def spot(px,pz,rx,rz,strength):
        radius=np.hypot((x-px)/rx,(z-pz)/rz)
        return strength*(1-smooth(.06,1,radius+.15*(grain-.5)))
    for slot in [-47.6,-42.1,-33.8,-22.8,-17.4,1.1,6.6]:
        oil=np.maximum(oil,spot(-64.3,slot,2.28,1.05,.16))
        for _ in range(10):
            radius=.06+.42*rng.random()**2
            oil=np.maximum(oil,spot(-62.9+(rng.random()-.5)*1.1,slot+(rng.random()-.5)*.87,
                                    1.3*radius,radius,.24+.54*rng.random()))
    for _ in range(18):
        oil=np.maximum(oil,spot(-46.8+(rng.random()-.5)*2.2,-26.6+(rng.random()-.5)*2.8,
                                .12+rng.random()*.58,.12+rng.random()*.35,.19+.45*rng.random()))
    albedo*=1-oil[:,:,None]*np.array([.54,.62,.69],dtype=np.float32)
    rough=(rough**4*(1-oil)+.36**4*oil)**.25
    srgb=np.where(albedo<=.0031308,albedo*12.92,1.055*albedo**(1/2.4)-.055)
    out=ASSETS/'site-surfaces'
    out.mkdir(exist_ok=True)
    pixels=lambda image: np.clip(np.rint(image*255),0,255).astype('uint8')
    Image.fromarray(pixels(srgb)).save(out/'service-yard-albedo.jpg',quality=93,subsampling=0)
    packed=np.dstack((normal,rough,.5+.5*mineral))
    Image.fromarray(pixels(packed)).save(out/'service-yard-response.png',optimize=True)
    def record(name):
        file=out/name
        return {'path':file.relative_to(ROOT).as_posix(),'sha256':hashlib.sha256(file.read_bytes()).hexdigest()}
    # The eye-level outer shoulder has its own real metre-scaled surface. Keep
    # four-millimetre source detail there without loading three full provider
    # JPEGs into the runtime; CPU acquisition and the site bake retain originals.
    edge_maps={}
    for channel in ('diff','nor_gl','rough'):
        name=f'service-yard-edge-{channel}.jpg'
        image=Image.open(ASSETS/f'pbr/gravel_floor_02_{channel}_1k.jpg')
        image=image.resize((512,512),Image.Resampling.BOX)
        if channel=='rough':
            image=image.convert('L')
        image.save(out/name,quality=91,subsampling=0)
        edge_maps[channel]=record(name)
    manifest={'edge':edge_maps,'generator':'scripts/bake_service_yard.py','sources':['aerial_asphalt_01','sandy_gravel_02','gravel_floor_02','asphalt_02'],
              'license':'CC0-1.0','boundsXZ':[-73,-59,-33,15],'pixelsPerMetre':DENSITY,
              'albedo':record('service-yard-albedo.jpg'),'response':record('service-yard-response.png')}
    (ROOT/'assets/service-yard.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8')
    print("Yard mineral coverage at 10/50/90 percentiles:",np.percentile(mineral,[10,50,90]).round(3))


if __name__=="__main__":
    bake()
