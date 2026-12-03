"""Fit the CC0 MakeHuman hand to BIOTA's steering grip, in metres.

The sculpt, mesh connectivity and original soft tissue weights remain intact as
the finger bones curl around the rim. The distributed derivative covers only
the arm from inside the sleeve to the fingertips.
"""
import argparse
import hashlib
import json
from pathlib import Path
import io
import struct
import zipfile
import zlib
from urllib.request import Request, urlopen, urlretrieve
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

REV = 'a8bc2d54ff0ac92e78ff71431b1023eda42bf482'
FILES = {
    '3dobjs/base.obj': '8e761e6624b8f54536409135d1636da63b32486a90d4897f84e121d144f6fb4c',
    'rigs/default.mhskel': '99f179bce0aa850b45d4191a1d0d234c5851f881c057439470ded3bddf729a24',
    'rigs/default_weights.mhw': '0f3641d651ae3d00ad6b4ccee43142edb109d3bd909d27d9e4139ef1beed8625',
}

SKIN_ARCHIVE = 'https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip'
SKIN_MEMBER = 'skins/middleage_caucasian_male/middleage_lightskinned_male_diffuse.png'
SKIN_SHA256 = '3f94f3f6a5cab92dedf5cce392a87332312fc435f1cb44c6e7b897daef9a5fbb'

def system_skin(folder):
    photo = folder / Path(SKIN_MEMBER).name
    if not photo.exists():
        # The provider serves byte ranges. Read the registered member without
        # downloading 267 MiB of other meshes and materials.
        start, packed_size = 43868622, 3664897
        request = Request(SKIN_ARCHIVE, headers={'Range': f'bytes={start}-{start+packed_size+1023}'})
        with urlopen(request) as response:
            payload = response.read()
            if response.status == 206:
                header = struct.unpack_from('<4s5H3I2H', payload)
                name = payload[30:30+header[-2]].decode()
                offset = 30+header[-2]+header[-1]
                if header[0] != b'PK\x03\x04' or name != SKIN_MEMBER:
                    raise ValueError('Source pack changed; check the registered skin entry')
                pixels = zlib.decompress(payload[offset:offset+packed_size], -15)
            else:
                with zipfile.ZipFile(io.BytesIO(payload)) as archive:
                    pixels = archive.read(SKIN_MEMBER)
        if hashlib.sha256(pixels).hexdigest() != SKIN_SHA256:
            raise ValueError('Source skin digest mismatch')
        photo.write_bytes(pixels)
    if hashlib.sha256(photo.read_bytes()).hexdigest() != SKIN_SHA256:
        raise ValueError('Expected the registered CC0 MakeHuman system skin')
    return photo

def unit(v):
    return v / np.linalg.norm(v)

def frame(axis, across):
    axis = unit(axis)
    across = unit(across - axis * np.dot(axis, across))
    return np.column_stack([axis, across, np.cross(axis, across)])

def build(folder, out, texture_out=None, car_overhand=False):
    folder.mkdir(parents=True, exist_ok=True)
    for name, digest in FILES.items():
        p = folder / Path(name).name
        if not p.exists():
            urlretrieve(f'https://raw.githubusercontent.com/makehumancommunity/makehuman/{REV}/makehuman/data/{name}', p)
        if hashlib.sha256(p.read_bytes()).hexdigest() != digest:
            raise ValueError(f'Unregistered source {name}')
    points, uvs, faces, group = [], [], [], None
    for line in (folder/'base.obj').read_text().splitlines():
        if line.startswith('v '):
            points.append(list(map(float, line.split()[1:4])))
        elif line.startswith('vt '):
            uvs.append(list(map(float, line.split()[1:3])))
        elif line.startswith('g '):
            group = line.split()[1]
        elif group == 'body' and line.startswith('f '):
            faces.append([tuple(int(k)-1 for k in x.split('/')[:2]) for x in line.split()[1:]])
    xyz = np.array(points) * .092
    rig = json.loads((folder/'default.mhskel').read_text())
    weights = json.loads((folder/'default_weights.mhw').read_text())['weights']
    def joint(bone, end='head'):
        indices = rig['joints'][rig['bones'][bone+'.L'][end]]
        return xyz[indices].mean(axis=0)
    wrist = joint('wrist')
    across = joint('finger2-1') - joint('finger5-1')
    distal = joint('finger3-1') - wrist
    # Index above little finger. Back of the hand runs from the forearm towards
    # the outside of the rim. The palm then turns forward behind the wheel.
    gripAcross = np.array([.06, 1., .19])
    # Seat the donor's middle knuckle just over the driver-facing surface.
    # Derive the wrist from the full measured metacarpal rather than reusing an
    # earlier grip origin. The dorsal plane faces the camera (wheel-local -Z).
    if car_overhand:
        target_distal = [.88, .36, .29]
        gripAcross = np.array([-.32, .95, -.06])
        rotation = frame(np.array(target_distal), gripAcross) @ frame(distal, across).T
        origin = np.array([.011, .006, -.029]) - rotation @ distal
    else:
        rotation = frame(np.array([.49, .05, .87]), gripAcross) @ frame(distal, across).T
        origin = np.array([-.012, -.002, -.084])
    def palm(p):
        return (p - wrist) @ rotation.T + origin

    if car_overhand:
        # Oppose the four fingers with the inner, driver-side thumb pad. Solve
        # the two proximal links to a chosen distal approach, at donor lengths.
        thumb_base = palm(joint('finger1-1'))
        lengths = [np.linalg.norm(joint(f'finger1-{i}', 'tail') - joint(f'finger1-{i}')) for i in (1,2,3)]
        thumb_tip = np.array([-.022, .052, -.014])
        thumb_ip = thumb_tip - lengths[2] * unit(np.array([.55,.60,.58]))
        line = thumb_ip - thumb_base
        reach = np.linalg.norm(line)
        axis = unit(line)
        along = (lengths[0]**2 - lengths[1]**2 + reach**2) / (2 * reach)
        pole = np.array([-.6,.2,.77])
        perpendicular = unit(pole - axis*np.dot(axis,pole))
        thumb_mcp = thumb_base + along*axis + np.sqrt(lengths[0]**2 - along**2) * perpendicular
        thumb_chain = [thumb_base, thumb_mcp, thumb_ip, thumb_tip]

    posed = np.zeros_like(xyz)
    totals = np.zeros(len(xyz))
    for name, pairs in weights.items():
        if not name.endswith('.L') or not name.startswith(('upperarm','lowerarm','wrist','finger','metacarpal')):
            continue
        indices = np.array([i for i, _ in pairs], dtype=int)
        influence = np.array([w for _, w in pairs])
        moved = palm(xyz[indices])
        if name.startswith('finger'):
            digit, segment = (int(x) for x in name[6:-2].split('-'))
            base = palm(joint(f'finger{digit}-1'))
            head = base.copy()
            for k in range(1,segment+1):
                b = f'finger{digit}-{k}'
                src = joint(b)
                delta = joint(b,'tail')-src
                # Opposition from the thumb pad; the other fingers curl over the
                # far side of the rim, with a slightly tighter ring/little grip.
                # The metacarpals stay outside the tube. Each phalanx advances
                # around the rim while preserving its measured bone length.
                # The thumb wraps from the cabin side in opposition.
                length = np.linalg.norm(delta)
                ystep = ([.010, .005, -.003][k-1] if digit == 1 else -.0012)
                chord = np.sqrt(length**2-ystep**2)
                axis_x = -head[1]**2 / (.17*2)
                x, z = head[0]-axis_x, head[2]
                radius = np.hypot(x,z)
                target_radius = ([.039,.031,.028] if digit == 1 else [.028,.025,.022] if digit == 5 else [.032,.029,.026])[k-1]
                target_radius = np.clip(target_radius, abs(radius-chord)+.00001, radius+chord-.00001)
                angular_step = np.arccos(np.clip((radius**2+target_radius**2-chord**2)/(2*radius*target_radius),-1,1))
                next_angle = np.arctan2(z,x) + (-1 if digit == 1 else 1)*angular_step
                direction = unit(np.array([target_radius*np.cos(next_angle)-x,ystep,target_radius*np.sin(next_angle)-z]))
                if car_overhand and digit == 1:
                    direction = unit(thumb_chain[k]-thumb_chain[k-1])
                if k == segment:
                    twist = frame(direction,gripAcross) @ frame(delta,across).T
                    moved = (xyz[indices]-src) @ twist.T + head
                head += direction * np.linalg.norm(delta)
        posed[indices] += moved*influence[:,None]
        totals[indices] += influence
    # Retain the continuous elbow-to-fingertip skin. The wrist blend follows
    # the same topology throughout articulation and introduces no open seam.
    elbow = joint('lowerarm01')
    axis = wrist-elbow
    arm_frame = frame(axis,across)
    arm = (xyz-elbow) @ arm_frame
    arm[:,0] /= np.linalg.norm(axis)
    shoulder = joint('upperarm01')
    humerus = elbow-shoulder
    upper = (xyz-shoulder) @ frame(humerus,across)
    upper[:,0] /= np.linalg.norm(humerus)
    # Skin begins well inside the sleeve. Keep every face distal to this ring.
    selected = [f for f in faces if all(totals[i]>.035 and (upper[i,0]>.47 or arm[i,0]>.28) for i,_ in f)]
    corners = sorted({corner for f in selected for corner in f})
    used=np.array([i for i,_ in corners])
    index = {key:i for i,key in enumerate(corners)}
    positions = np.round(posed[used]/totals[used,None]*10000).astype(int)
    if car_overhand:
        # Runtime uses the shared indices, UVs, normals groups and skin weights.
        data = {'wrist': origin.tolist(), 'positions': positions.flatten().tolist()}
        out.write_text(json.dumps(data, separators=(',', ':'))+'\n', encoding='utf8')
        print(out, len(used), 'car-only bind vertices')
        return
    arm_positions = np.round(arm[used]*10000).astype(int)
    upper_positions = np.round(upper[used]*10000).astype(int)
    hand_weight=np.zeros(len(xyz))
    lower_weight=np.zeros(len(xyz))
    digit=np.zeros(len(xyz),dtype=int)
    influence=np.zeros(len(xyz))
    for bone,pairs in weights.items():
        if not bone.endswith('.L'):
            continue
        if bone.startswith('finger'):
            for i,v in pairs:
                if v>influence[i]:
                    influence[i]=v
                    digit[i]=int(bone[6])
        target = hand_weight if bone.startswith(('finger','metacarpal','wrist')) else lower_weight if bone.startswith('lowerarm') else None
        if target is not None:
            for i,value in pairs:
                target[i]+=value
    hand=np.clip((arm[used,0]-.77)/.26,0,1)
    hand=np.maximum(hand*hand*(3-2*hand),hand_weight[used]/totals[used]).clip(0,1)
    lower=(lower_weight[used]/totals[used]).clip(0,1-hand)
    tri = [[index[f[0]],index[f[k]],index[f[k+1]]] for f in selected for k in range(1,len(f)-1)]
    # Keep the source UVs on both sides of seams. The discarded torso, face and
    # other atlas regions contribute no pixels to this derivative.
    px=np.array([uvs[k] for _,k in corners])
    im=Image.open(system_skin(folder)).convert('RGB')
    size=np.array(im.size)
    coords=px*size
    coords[:,1]=size[1]-coords[:,1]
    left,top=np.maximum(0,np.floor(coords.min(axis=0))-5).astype(int)
    right,bottom=np.minimum(size,np.ceil(coords.max(axis=0))+5).astype(int)
    im=im.crop((left,top,right,bottom))
    coord=coords-np.array([left,top])
    mask=Image.new('L',im.size)
    draw=ImageDraw.Draw(mask)
    for t in tri:
        draw.polygon([tuple(v) for v in coord[t]],fill=255)
    patch=Image.new('RGB',im.size,(166,122,105))
    patch.paste(im,mask=mask.filter(ImageFilter.MaxFilter(9)))
    texture_out.parent.mkdir(parents=True,exist_ok=True)
    patch.save(texture_out,quality=95,subsampling=0)
    uv=coord/np.array(im.size)
    uv[:,1]=1-uv[:,1]
    original_ids={v:i for i,v in enumerate(sorted(set(used)))}
    out.write_text(json.dumps({'unitMetres':.0001,'wrist':origin.tolist(),'positions':positions.flatten().tolist(),
                               'forearm':arm_positions.flatten().tolist(),'upper':upper_positions.flatten().tolist(),
                               'blend':np.round(hand*255).astype(int).tolist(),'lower':np.round(lower*255).astype(int).tolist(),
                               'normalGroup':[original_ids[v] for v in used],'uv':np.round(uv*65535).astype(int).flatten().tolist(),
                               'indices':np.array(tri).flatten().tolist()},separators=(',',':'))+'\n')
    (folder/'grip-digits.json').write_text(json.dumps(digit[used].tolist()))
    print(out, len(used), 'vertices', len(tri), 'triangles', positions.min(axis=0),positions.max(axis=0))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('texture_output',type=Path,nargs='?')
    parser.add_argument('--car-overhand',action='store_true',help='Write car-specific wrist and bind positions only.')
    args=parser.parse_args()
    if not args.car_overhand and args.texture_output is None:
        parser.error('the base grip requires texture_output')
    if args.car_overhand and args.texture_output is not None:
        parser.error('the car grip shares the base grip texture; omit texture_output')
    build(args.source,args.output,args.texture_output,args.car_overhand)

