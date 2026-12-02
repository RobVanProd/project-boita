"""Executed inside the existing Cycles reference script after its primary fixture import."""
import copy, os,struct,collections,hashlib
donor_root=Path(args.secondary_donors).resolve()
donor_spec=json.loads((donor_root/"donors.json").read_text(encoding="utf-8-sig"))
assert donor_spec['time']==spec['audit']['time'] and donor_spec['weather']==spec['lighting']['weather']
if args.oak_street and (not donor_spec.get('exact') or donor_spec.get('wind')!=spec['audit']['wind']):
    raise ValueError('The street oak requires exact decoded donors and matching wind')
clock=donor_spec['time']
wind_strength=donor_spec.get('wind',.5)  # Archive predates recording wind; its sole registered run is noon.
oak_parts={'Coastal live oak: wood','Coastal live oak: leaves'}
oak_excluded={}
primary_objects=[o for o in scene.objects if o.type=='MESH']
base_materials={m['id']:spec['materials'][m['material']]['name'] for m in spec['meshes']}
donor_material_names={m['name'].lower() for m in donor_spec['materials']}
for o in primary_objects:
    if args.oak_street:
        if o.name in oak_parts: continue
        if '18 percent diffuse ground' not in o.name: raise ValueError('Unknown oak fixture object '+o.name)
        bpy.data.objects.remove(o,do_unlink=True)
        continue
    # The digital targets were installed after surveying the coast. Keep those and
    # new verge deposits physically present for secondary paths in both renderers.
    material_name=base_materials[o.pass_index].lower()
    if material_name.startswith(('calibration |','deposited-leaf-litter-')) and material_name not in donor_material_names:
        continue
    o.visible_diffuse=o.visible_glossy=o.visible_transmission=o.visible_volume_scatter=o.visible_shadow=False
base_spec,base_dir,base_cache,base_baked=spec,args.fixture,cache,baked_image
spec=donor_spec;args.fixture=donor_root;cache={}
def digest(path):
    with path.open('rb') as f:return hashlib.file_digest(f,'sha256').digest()
loaded={str(Path(bpy.path.abspath(im.filepath)).resolve()):im for im in bpy.data.images if im.filepath}
identical={}
for t in base_spec['textures']:
    f=(base_dir/t['filename']).resolve()
    if str(f) in loaded:identical[(digest(f),t['colorSpace'])]=loaded[str(f)]
for t in spec['textures']:
    f=donor_root/t['filename'];im=identical.get((digest(f),t['colorSpace']))
    if im is not None:cache[t['id']]=im
reused_images=len(cache)
def external_baked(record,key,tree,uv):
    info=record['baked'];f=donor_root/(info[key]+'.exr')
    if not f.exists():
        f=args.output.resolve()/'donor-bakes'/(info[key]+'.exr')
        f.parent.mkdir(exist_ok=True)
        # An external linear EXR allows Cycles to manage half-float image storage.
        w,h=info['width'],info['height']
        d=np.fromfile(donor_root/info[key],'<f2').reshape(h,w,4)
        assert np.isfinite(d).all()
        if key=='normal':
            d=d[:,:,[0,2,1,3]].astype('f4');d[:,:,1]*=-1;d[:,:,:3]=d[:,:,:3]*.5+.5;d=d.astype('<f2')
        def cstr(v):return v.encode()+b'\x00'
        def attr(n,t,v):return cstr(n)+cstr(t)+struct.pack('<i',len(v))+v
        channels=b''.join(cstr(c)+struct.pack('<i4xii',1,1,1) for c in ['A','B','G','R'])+b'\0'
        box=struct.pack('<4i',0,0,w-1,h-1)
        header=(struct.pack('<II',20000630,2)+attr('channels','chlist',channels)+attr('compression','compression',b'\0')+attr('dataWindow','box2i',box)+attr('displayWindow','box2i',box)+attr('lineOrder','lineOrder',b'\0')+attr('pixelAspectRatio','float',struct.pack('<f',1))+attr('screenWindowCenter','v2f',bytes(8))+attr('screenWindowWidth','float',struct.pack('<f',1))+b'\0')
        with open(f,'wb') as dest:
            dest.write(header);start=len(header)+8*h
            dest.write((start+np.arange(h,dtype='<u8')*(8+8*w)).astype('<u8').tobytes())
            for y in range(h):
                dest.write(struct.pack('<ii',y,w*8));dest.write(np.ascontiguousarray(d[y][:,[3,2,1,0]].T,dtype='<f2').tobytes())
    im=bpy.data.images.load(str(f),check_existing=True);im.colorspace_settings.name='Non-Color';im.alpha_mode='CHANNEL_PACKED'
    n=node(tree,'ShaderNodeTexImage',image=im);n.extension='EXTEND';attach(tree,n.inputs['Vector'],uv);return n
baked_image=external_baked
axis=np.array([[1,0,0,0],[0,0,-1,0],[0,1,0,0],[0,0,0,1]],dtype='f4')
mat_cache={};geo_cache={};linked={}
def material(mid,tangent,tints,spatial=None):
    k=(mid,tangent,tints,spatial['baked']['surface'] if spatial else None)
    if k not in mat_cache:
        record=dict(spec['materials'][mid]);record['vertexColors']=record['vertexColors'] or tints
        if spatial:record['baked']=spatial['baked']
        mat_cache[k]=setup_material(record,tangent)
    return mat_cache[k]
def geometry(i):
    if i not in geo_cache:
        g=spec['geometries'][i];a={k:np.memmap(donor_root/v['file'],'<f4','r').reshape(-1,v['size']) for k,v in g['attrs'].items()}
        idx=np.memmap(donor_root/g['indices'],'<u4','r') if g['indices'] else np.arange(g['count'],dtype='u4')
        first,count=g['range'];stop=min(first+count,len(idx));faces=idx[first:stop].reshape(-1,3)
        groups=np.zeros(len(faces),int)
        for sub in g['groups']:groups[max(0,sub['start']-first)//3:max(0,sub['start']+sub['count']-first)//3]=sub['materialIndex']
        geo_cache[i]=a,faces,groups
    return geo_cache[i]
def read_matrices(file):return np.memmap(donor_root/file,'<f4','r').reshape(-1,4,4).transpose(0,2,1)
def install_donor(name,mesh):
    o=bpy.data.objects.new(name,mesh);scene.collection.objects.link(o);o.visible_camera=bool(args.oak_street);return o
def normalized(v):return v/np.maximum(1e-12,np.linalg.norm(v,axis=-1,keepdims=True))
def tiled(v,n):return np.tile(v,(n,1))
total_faces=0
for k,rec in enumerate(donor_spec['objects']):
    a,face,groups=geometry(rec['geometry']);verts=a['position'];V=len(verts);F=len(face)
    world=np.asarray(rec['world'],dtype='f4').reshape(4,4).T
    mats=rec['materials'];inst=bool(rec['instances']);wind=rec['root']=='Coastal vegetation' and 'bend' in a
    spatial=rec['spatial'];tints=bool(rec['tints']);tg='tangent' in a
    uses_uv=any(any(v is not None for k,v in spec['materials'][mid]['maps'].items() if k!='aoMap') for mid in mats)
    uses_vertex_color=tints or any(spec['materials'][mid]['vertexColors'] for mid in mats)
    rigid=not inst and not wind and not spatial
    meshkey=(rec['geometry'],tuple(mats))
    if rigid and meshkey in linked:
        o=install_donor(rec['name'],linked[meshkey]);o.matrix_world=Matrix(axis@world@axis.T);total_faces+=F;continue
    matrices=(world[None]@read_matrices(rec['instances']) if inst else np.array([np.eye(4,dtype='f4') if rigid else world]))
    tint=np.memmap(donor_root/rec['tints'],'<f4','r').reshape(-1,3) if tints else None
    if args.oak_street and rec.get('stationPart'):
        if rec['name']!='Coastal live oak: '+rec['stationPart']:raise ValueError('Mismatched station geometry identity')
        expected=np.asarray(base_spec['audit']['instance']).reshape(4,4).T
        matched=np.all(np.isclose(matrices,expected[None],atol=1e-5,rtol=0),axis=(1,2))
        if matched.any():
            name=rec['name']
            if name in oak_excluded or matched.sum()!=1: raise ValueError('Duplicate hero donor '+name)
            part=next(m for m in base_spec['meshes'] if m['name']==name)
            expected_mat=base_spec['materials'][part['material']]
            source_mat=spec['materials'][mats[0]]
            if F!=part['attributes']['position']['length']//9 or source_mat['alphaTest']!=expected_mat['alphaTest']:
                raise ValueError('World donor geometry/detail does not match the primary '+name)
            canonical=matrices[matched][0]
            planted=verts.astype(np.float64)@canonical[:3,:3].T+canonical[:3,3]
            planted=planted.astype('f4').astype('f8')
            x,y,z=planted.T
            along=-.92*x+.38*z;across=.38*x+.92*z;bend=a['bend'][:,0].astype('f8')
            gust=.36*np.sin(along*.16-clock*.91)+.22*np.sin(along*.053+across*.073-clock*.36)+.48
            offset=(gust*bend*bend*.245+np.sin(along*1.35+y*.7-clock*3.4)*bend*.026)*wind_strength
            planted[:,0]-=.92*offset;planted[:,2]+=.38*offset
            p=part['attributes']['position']
            original=np.memmap(base_dir/'geometry.bin','<f4','r',offset=p['offset'],shape=(p['length']//3,3))
            vertex_error=np.abs(original-planted[face.ravel()]).max()
            if vertex_error>2e-5:raise ValueError(f'World donor wind/vertices differ on {name} by {vertex_error}m')
            for key in ('map','normalMap','roughnessMap'):
                left,right=expected_mat['maps'][key],source_mat['maps'][key]
                if left is None and right is None:continue
                if left is None or right is None or digest(base_dir/base_spec['textures'][left]['filename'])!=digest(donor_root/spec['textures'][right]['filename']):
                    raise ValueError('World donor texture mismatch '+name+' '+key)
            oak_excluded[name]={'triangles':int(F),'maxVertexErrorMetres':float(vertex_error),'instance':expected.T.ravel().tolist()}
            matrices=matrices[~matched]
            if tint is not None:tint=tint[~matched]
            if not len(matrices):continue
    # One Blender mesh per bounded batch avoids a separate Object for every grass tuft.
    batch=max(1,65000//V)
    for i in range(0,len(matrices),batch):
        tm=matrices[i:i+batch];n=len(tm);rot=tm[:,:3,:3];pos=np.einsum('bij,vj->bvi',rot,verts)+tm[:,None,:3,3]
        if wind:
            bend=a['bend'][:,0];x,y,z=pos.transpose(2,0,1);along=-.92*x+.38*z;across=.38*x+.92*z
            if donor_spec.get('exact'):
                grass=any(spec['materials'][mid].get('leafKind')=='grass' or spec['materials'][mid]['name']=='Grass Medium 02 photographic blades' for mid in mats)
            else:
                grass=any(word in rec['name'].lower() for word in ['grass cell','photographic verge','coastal rosettes','pennywort'])
            gust=.36*np.sin(along*.16-clock*.91)+.22*np.sin(along*.053+across*.073-clock*.36)+.48
            disp=(gust*bend*bend*(.085 if grass else .245)+np.sin(along*1.35+y*.7-clock*3.4)*bend*(.009 if grass else .026))*wind_strength
            pos[:,:,0]-=.92*disp;pos[:,:,2]+=.38*disp
        flat=pos.reshape(-1,3);idx=(face[None,:,:]+np.arange(n,dtype='u4')[:,None,None]*V).astype('i4').reshape(-1,3);loops=idx.ravel()
        mesh=bpy.data.meshes.new(rec['name']);mesh.vertices.add(n*V);mesh.vertices.foreach_set('co',axes(flat).ravel());mesh.loops.add(n*3*F);mesh.polygons.add(n*F)
        mesh.loops.foreach_set('vertex_index',loops);mesh.polygons.foreach_set('loop_start',np.arange(0,n*F*3,3,dtype='i4'));mesh.polygons.foreach_set('use_smooth',np.ones(n*F,dtype=bool));mesh.update(calc_edges=True)
        if 'normal' in a:
            normals=normalized(np.einsum('bij,vj->bvi',np.linalg.inv(rot).transpose(0,2,1),a['normal'])).reshape(-1,3)
            mesh.normals_split_custom_set_from_vertices(axes(normals))
        if 'uv' in a and uses_uv:mesh.uv_layers.new(name='UV').data.foreach_set('uv',np.ascontiguousarray(a['uv'][loops%V]).ravel())
        if uses_vertex_color:
            col=a.get('color',np.ones((V,3),dtype='f4'));base=np.ones((n,V,4),dtype='f4');base[:,:,:col.shape[1]]=col
            if tints:base[:,:,:3]*=tint[i:i+n,None,:]
            mesh.color_attributes.new('Color','FLOAT_COLOR','POINT').data.foreach_set('color',base.ravel())
        if tg:
            tan=normalized(np.einsum('bij,vj->bvi',rot,a['tangent'][:,:3])).reshape(-1,3)
            mesh.attributes.new('ThreeTangent','FLOAT_VECTOR','POINT').data.foreach_set('vector',axes(tan).ravel())
            mesh.attributes.new('ThreeHandedness','FLOAT','POINT').data.foreach_set('value',np.tile(a['tangent'][:,3],n))
        for mid in mats:mesh.materials.append(material(mid,tg,tints))
        mindex=np.tile(groups,n).astype('i4')
        if spatial:
            tri=flat[idx];normal=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);ax=abs(normal).argmax(axis=1)
            sides=ax*2+(normal[np.arange(len(idx)),ax]<0)
            uvl=np.zeros((len(idx),3,2),dtype='f4')
            for s in spatial:
                chosen=(sides==s['face'])&(np.asarray(mats)[np.tile(groups,n)]==s['material'])
                if not chosen.any():continue
                mindex[chosen]=len(mesh.materials);mesh.materials.append(material(s['material'],tg,tints,s))
                mapped=(tri[chosen][:,:,s['proj']]-s['low'])/s['span'];mapped=s['margin']+(1-2*s['margin'])*mapped
                if s['reverseU']:mapped[:,:,0]=1-mapped[:,:,0]
                uvl[chosen]=mapped
            mesh.uv_layers.new(name='Baked').data.foreach_set('uv',uvl.ravel())
        mesh.polygons.foreach_set('material_index',mindex)
        o=install_donor(rec['name'],mesh)
        if rigid:o.matrix_world=Matrix(axis@world@axis.T);linked[meshkey]=mesh
        total_faces+=len(idx)
    if k%100==0:print('Secondary objects processed',k,'/',len(donor_spec['objects']),'faces',total_faces,flush=True)
proof={'secondaryOnly':not args.oak_street,'fullWorldDonor':True,'sourceBundle':json.loads((donor_root/'source-bundle.json').read_text()),'primaryObjects':len(primary_objects),'nativeSourceObjects':len(spec['objects']),'uniqueSourceGeometries':len(spec['geometries']),'secondaryTriangleInstances':total_faces,'nativeMaterials':len(spec['materials']),'nativeTextures':len(spec['textures']),'reusedPrimaryImagesByHash':reused_images,'excluded':spec['excluded'],'warnings':spec['warnings'],'sourceTime':spec['time'],'weather':spec['weather']}
if args.oak_street and set(oak_excluded)!=oak_parts:raise ValueError('A released oak donor was not identified')
if args.oak_street:
    package_hash=hashlib.sha256()
    for source_file in sorted(donor_root.iterdir(),key=lambda f:f.name):
        if source_file.is_file() and source_file.name!="content-digest.json":
            package_hash.update((source_file.name+" "+digest(source_file).hex()+"\n").encode())
    proof['contentSHA256']=package_hash.hexdigest()
proof.update(wind=wind_strength,existingOak=oak_excluded,sourceManifestSHA256=digest(donor_root/"donors.json").hex(),
             provenance=donor_spec.get('provenance'),primaryStreetVisibility=bool(args.oak_street))
(args.output/'world-donors.json').write_text(json.dumps(proof,indent=2))
spec,args.fixture,cache,baked_image=base_spec,base_dir,base_cache,base_baked
print('Full-world secondary donor ready',total_faces,flush=True)

# Free the imported NumPy geometry tables and held atlas-export arrays before
# Cycles allocates the full street acceleration structure.
if args.oak_street:
    import gc
    for name in ("geo_cache","mat_cache","identical","loaded","linked"):
        globals().get(name,{}).clear()
    for name in ("pos","idx","loops","uvl","tri","normals","base","tan","mindex","mesh","matrices","tm","col","flat"):
        globals().pop(name,None)
    gc.collect()
