"""Place an opaque, camera-only stop outside a three-pixel guard around all registered wood pixels."""
import hashlib
from pathlib import Path

import bpy
import numpy as np


def camera_mask_stop(view, mask_path, camera_record):
    bitmap=bpy.data.images.load(str(Path(mask_path).resolve()))
    width,height=bitmap.size
    if (width,height)!=(camera_record["width"],camera_record["height"]):
        raise ValueError("Wood aperture mask differs from the registered sensor")
    rgba=np.empty(width*height*4,dtype=np.float32)
    bitmap.pixels.foreach_get(rgba)
    wood=rgba.reshape(height,width,4)[::-1,:,0]>0
    bpy.data.images.remove(bitmap)
    if not wood.any():raise ValueError("Empty wood aperture")
    guard=3
    padded=np.pad(wood,guard)
    keep=np.zeros_like(wood)
    for dy in range(2*guard+1):
        for dx in range(2*guard+1):
            keep|=padded[dy:dy+height,dx:dx+width]

    # Match pixel edges exactly. Rays through retained pixels intersect no
    # new surface and therefore consume no transparent bounce or path sample.
    rectangles=[]
    active={}
    for y in range(height+1):
        row=np.zeros(width,dtype=bool) if y==height else ~keep[y]
        changes=np.flatnonzero(np.diff(np.r_[False,row,False])).reshape(-1,2)
        spans={tuple(x) for x in changes}
        for span in active.keys()-spans:
            rectangles.append((*span,active.pop(span),y))
        for span in spans-active.keys():
            active[span]=y
    points=[];quads=[]
    projection=np.array(camera_record["projection"]).reshape(4,4).T
    inv=np.linalg.inv(projection);world=np.array(camera_record["world"]).reshape(4,4).T
    for x0,x1,y0,y1 in rectangles:
        face=[]
        for x,y in ((x0,y0),(x1,y0),(x1,y1),(x0,y1)):
            p=inv@np.array([2*x/width-1,1-2*y/height,-1,1])
            camera_space=.09*p[:3]/abs(p[2])
            pos=world[:3,:3]@camera_space+world[:3,3]
            face.append(len(points));points.append((pos[0],-pos[2],pos[1]))
        quads.append(face)
    mesh=bpy.data.meshes.new("Wood convergence sample aperture")
    mesh.from_pydata(points,[],quads);mesh.update()
    stop=bpy.data.objects.new(mesh.name,mesh);bpy.context.scene.collection.objects.link(stop)
    stop.pass_index=31001
    stop.visible_diffuse=stop.visible_glossy=stop.visible_transmission=stop.visible_volume_scatter=stop.visible_shadow=False
    black=bpy.data.materials.new("Stop outside measured pixels")
    black.use_nodes=True;black.cycles.emission_sampling="NONE"
    graph=black.node_tree;graph.nodes.clear();closure=graph.nodes.new("ShaderNodeEmission")
    closure.inputs["Strength"].default_value=0
    graph.links.new(closure.outputs[0],graph.nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])
    mesh.materials.append(black)
    return stop,{"view":view,"maskSHA256":hashlib.sha256(Path(mask_path).read_bytes()).hexdigest(),
                 "pixels":int(wood.sum()),"retainedWithGuard":int(keep.sum()),"guardPixels":guard,
                 "outsideRectangles":len(rectangles)}
