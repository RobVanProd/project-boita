import test from 'node:test';
import assert from 'node:assert/strict';
import {createCanvas} from '@napi-rs/canvas';
import {Color,DoubleSide,Group,InstancedMesh,Matrix4,Mesh,PerspectiveCamera,PlaneGeometry,Scene,Vector2} from 'three';
import {positionLocal} from 'three/tsl';
import {buildTransportFixture} from '../bench/transport/fixture';
import {ThinLeafMaterial} from '../src/vegetation/material';
import {createLeafClusterTexture,LEAF_ALPHA_THRESHOLD} from '../src/vegetation/textures';

test('freezing a tinted live oak keeps cutout texels and physical material inputs at the real fixture entry',()=>{
  const documentBefore=Object.getOwnPropertyDescriptor(globalThis,'document');
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>createCanvas(1,1)}});
  try {
    const map=createLeafClusterTexture(51017)!;
    const material=new ThinLeafMaterial({map,alphaTest:LEAF_ALPHA_THRESHOLD,alphaToCoverage:true,side:DoubleSide,
      color:0xd4d9be,roughness:.84,ior:1.46,specularIntensity:.65,clearcoat:.11,normalScale:new Vector2(.52,.79)},.00023,'broadleaf');
    material.positionNode=positionLocal;
    const scene=new Scene(),vegetation=new Group();vegetation.name='Coastal vegetation';scene.add(vegetation);
    const cards=new InstancedMesh(new PlaneGeometry(2,2),material,1);
    cards.name='Coastal live oak: leaves';cards.setMatrixAt(0,new Matrix4().makeTranslation(-40,8,-31));
    cards.setColorAt(0,new Color(.42,.58,.34));vegetation.add(cards);
    const {group}=buildTransportFixture(scene,new PerspectiveCamera());
    assert.equal(group.children.length,1);
    const mesh=group.children[0] as Mesh<PlaneGeometry,ThinLeafMaterial>,frozen=mesh.material;
    assert.notEqual(frozen,material);assert.equal(frozen.map,map);
    assert.equal(frozen.alphaTest,LEAF_ALPHA_THRESHOLD);assert.equal(frozen.alphaToCoverage,true);assert.equal(frozen.side,DoubleSide);
    const pixels=map.image.data as Uint8Array;
    let covered=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i]/255>=frozen.alphaTest)covered++;
    const fraction=covered/(pixels.length/4);
    assert.ok(fraction>.25 && fraction<.31,'The real source card contains both open sky and opaque leaves');
    assert.deepEqual([frozen.roughness,frozen.ior,frozen.specularIntensity,frozen.clearcoat,frozen.leafThicknessMetres,frozen.leafKind],
      [.84,1.46,.65,.11,.00023,'broadleaf']);
    assert.ok(frozen.color.equals(material.color)&&frozen.normalScale.equals(material.normalScale));
    assert.equal(frozen.positionNode,null);assert.equal(material.positionNode,positionLocal);
    assert.equal(frozen.vertexColors,true);assert.ok(Math.abs(mesh.geometry.getAttribute('color').getX(0)-.42)<1e-5);
    assert.ok(Math.abs(mesh.geometry.getAttribute('position').getZ(0)+31)<1e-5);
  }finally{
    if(documentBefore)Object.defineProperty(globalThis,'document',documentBefore);
    else Reflect.deleteProperty(globalThis,'document');
  }
});
