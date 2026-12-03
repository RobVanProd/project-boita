"""Analytic unit-receiver scenes for independent CPU/HIP, optical and emission controls."""
import math
import bpy
import numpy as np
from bounce_control import absorb_material

MODES=('window','tinted-window','floor','black-floor','disk','black-disk')


def setup(mode,clear_sheet):
    scene=bpy.context.scene
    world=bpy.data.worlds.new('Known constant radiance')
    world.use_nodes=True;scene.world=world
    bg=world.node_tree.nodes.get('Background')
    world_rgb=1 if 'window' in mode else .3 if 'floor' in mode else 0
    bg.inputs['Color'].default_value=(world_rgb,world_rgb,world_rgb,1)
    bg.inputs['Strength'].default_value=1
    def material(label,shader,color):
        mat=bpy.data.materials.new(label);mat.use_nodes=True
        t=mat.node_tree;t.nodes.clear()
        n=t.nodes.new(shader)
        n.inputs['Color' if shader!='ShaderNodeBsdfPrincipled' else 'Base Color'].default_value=(*color,1)
        t.links.new(n.outputs[0],t.nodes.new('ShaderNodeOutputMaterial').inputs['Surface'])
        return mat,n
    def plane(name,z,mat,radius=4096,segments=4):
        m=bpy.data.meshes.new(name)
        verts=[(radius*math.cos(2*i*math.pi/segments),radius*math.sin(2*i*math.pi/segments),z) for i in range(segments)]
        m.from_pydata(verts,[],[list(range(segments))]);m.update();m.materials.append(mat)
        obj=bpy.data.objects.new(name,m);scene.collection.objects.link(obj)
    normal=[0,0,1];component='sky'
    if 'window' in mode:
        pane,_=material('IOR 1.5 sheet','ShaderNodeBsdfDiffuse',[0,0,0])
        clear_sheet(pane);plane('Clear window',1,pane)
        backing,_=material('Opaque black floor','ShaderNodeBsdfDiffuse',[0,0,0]);plane('Floor',-.5,backing)
        # Integrate the same two-polarization physical sheet by deterministic Gauss-Legendre quadrature.
        x,w=np.polynomial.legendre.leggauss(128);cos=(x+1)/2
        transmitted_cos=np.sqrt(1-(1-cos*cos)/2.25)
        rs=((cos-1.5*transmitted_cos)/(cos+1.5*transmitted_cos))**2
        rp=((transmitted_cos-1.5*cos)/(transmitted_cos+1.5*cos))**2
        unit=float(np.sum(w*cos*(1-rs/(1+rs)-rp/(1+rp))))
        if mode=='tinted-window':
            neutral,_=material('Linear neutral filter','ShaderNodeBsdfTransparent',[.23,.23,.23])
            plane('Neutral filter',.5,neutral);unit*=.23
        expected=[unit]*3
    elif 'floor' in mode:
        normal=[0,0,-1]; component='bounce'
        value=.4 if mode=='floor' else 0.
        floor,_=material('Known diffuse floor','ShaderNodeBsdfDiffuse',[value]*3)
        plane('Lambertian floor',-1.,floor)
        expected=[.3*value]*3
    else:
        disk,n=material('Measured emissive disk','ShaderNodeBsdfPrincipled',[.7,.7,.7])
        emission=(.2,.4,.6)
        n.inputs['Emission Color'].default_value=(*emission,1);n.inputs['Emission Strength'].default_value=1
        if mode=='black-disk':absorb_material(disk)
        plane('On-axis disk',1.,disk,radius=1.,segments=256)
        expected=[v*.5 for v in emission]
    row=dict(id=mode,point=[0,0,0],normal=normal,geometric=normal,expected=expected)
    return [row],component
