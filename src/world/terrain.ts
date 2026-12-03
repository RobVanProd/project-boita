import { setBankStolonCover } from './bank-bed';
import { WOODLAND } from './woodland-footprint';
import { createSeabedLight } from '../water/seabed-light';
import { DOWNWELLING_PATH_PER_DEPTH, DOWNWELLING_SURFACE_TRANSMITTANCE, WATER_EXTINCTION_PER_METRE } from '../water/optics';
import { PATH_START_Z, PATH_END_Z, PATH_START_X, PATH_END_X } from './footpath';
import { buildCoastalTerrain, buildTerrainTiles } from './terrain-grid';
import { stationCoverNode } from './station-groundcover';
import { createVergeDeposit } from './verge-deposits';
import { placeWorkshopLeaves } from './workshop-leaves';
import { DataTexture, LinearFilter, RGBAFormat, Group, Mesh, Float32BufferAttribute, type Object3D } from 'three';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { attribute, exp, float, int, mix, mx_noise_float, normalMap, positionWorld, smoothstep, texture, vec2, vec3, uniform } from 'three/tsl';
import type { WorldLayout, WorldSystem } from '../core/types';
import { scanNormal } from './ground-materials';
import { landScanLayers } from '../materials/ground-scans';
import { createHarbor } from './harbor';
import { createOuterWaterfront } from './outer-waterfront';
import { createCoastalHinterland } from './backcountry';
import { createTidalStones } from './tidal-stones';

export function createTerrain(layout: WorldLayout): WorldSystem & { gradedTiles: ReturnType<typeof buildTerrainTiles>; setPlantCover(weights:Uint8Array,vegetation?:Object3D):void } {
  const group = new Group(); group.name = 'coastal-terrain';
  const wetness = uniform(0);
  const seabedLight=createSeabedLight();
  const pigments=landScanLayers(true), responses=landScanLayers(false);
  const footprintBytes = new Uint8Array(WOODLAND.width*WOODLAND.height*4);
  const footprint = new DataTexture(footprintBytes,WOODLAND.width,WOODLAND.height,RGBAFormat);
  footprint.minFilter=footprint.magFilter=LinearFilter;
  footprint.needsUpdate=true;
  const p = positionWorld;
  const shore = p.z.div(101).sin().mul(10).add(p.z.div(29).sin().mul(2.4)).add(15);
  const inland = shore.sub(p.x);
  const road = p.z.div(108).sin().mul(9).add(-34);
  const shoulder = p.x.sub(road).abs();
  const macro = mx_noise_float(p.xz.mul(0.024));
  const dryShore = smoothstep(5, 20, inland.add(macro.mul(5)));
  const shoulderGrass = smoothstep(5.2, 8.5, shoulder.add(mx_noise_float(p.xz.mul(0.3)).mul(1.1)));
  // Mown turf reaches the back edge of the sidewalk. Abrasion exposes soil in
  // small irregular pockets where it meets the slab, rather than a continuous trench.
  const eastOffset = p.x.sub(road);
  const walkLength = smoothstep(-73,-69,p.z).mul(smoothstep(105,108,p.z).oneMinus());
  const turfEdge = eastOffset.add(mx_noise_float(p.xz.mul(1.7)).mul(.34))
    .add(mx_noise_float(p.xz.mul(.34)).mul(.43));
  const walkTurf = smoothstep(5.85,6.57,turfEdge).mul(walkLength);
  const keyInterior=smoothstep(.65,2.35,p.y).mul(smoothstep(35,65,p.x));
  const station=stationCoverNode(layout,p,eastOffset);
  const biome = dryShore.mul(shoulderGrass.max(walkTurf)).max(keyInterior).max(station.g);
  // Perturb sample origins over metres, preserving the scan's scale and tangent axes locally.
  const warp = vec2(p.z.mul(.091).add(p.x.mul(.041)).sin(), p.x.mul(.118).sub(p.z.mul(.054)).sin()).mul(.74);
  const groundUV = p.xz.add(warp);
  const grassUV = groundUV.div(1.4);
  const soilUV = groundUV.div(3).add(vec2(0.37,0.61));
  const sandUV = groundUV.div(2.5);
  const pathU = p.z.sub(PATH_START_Z).div(PATH_END_Z-PATH_START_Z).clamp(0,1);
  const angle = pathU.mul(Math.PI*2);
  const pathCentre = vec2(pathU.mul(PATH_END_X-PATH_START_X).add(PATH_START_X).add(angle.sin().mul(2.40)).sub(angle.mul(2).sin().mul(1.45)),
    pathU.mul(PATH_END_Z-PATH_START_Z).add(PATH_START_Z));
  const pathDistance = p.xz.distance(pathCentre);
  const pathEdge = mx_noise_float(p.xz.mul(2.3)).mul(.15).add(mx_noise_float(p.xz.mul(.34)).mul(.33));
  const pathWear = pathDistance.add(pathEdge);
  const wear = smoothstep(.26,.90,pathWear).oneMinus();
  const pathMargin = smoothstep(.9,2.6,pathWear).oneMinus();
  const material = new MeshStandardNodeMaterial({roughness:1, metalness:0});
  material.name='photographic-turf-soil-and-shore';
  const clumps = mx_noise_float(p.xz.mul(.59).add(vec2(macro.mul(1.8),0)));
  const soil = mx_noise_float(p.xz.mul(.19)).mul(.63).add(macro.mul(.54)).add(clumps.mul(.26));
  const vergeTurf = smoothstep(5.8,6.55,turfEdge).mul(smoothstep(10,17,eastOffset).oneMinus()).mul(walkLength);
  // Use the same metre-scale establishment pattern as the living grass. In
  // the poorly colonised gaps, foot traffic and rain expose the coastal soil.
  const cover=p.x.mul(.31).add(p.z.mul(.073).sin()).sin().mul(p.z.mul(.19).cos()).mul(.26)
    .add(p.x.mul(.093).sub(p.z.mul(.057)).sin().mul(.15)).add(.54);
  const openTurf=smoothstep(.30,.63,cover).oneMinus().mul(vergeTurf);
  const sparseAmount = smoothstep(-.16,.46,soil).mul(float(.78).sub(vergeTurf.mul(.44))).max(openTurf.mul(.74));
  // Fines exposed at the two real access points. The sidewalk flares into a
  // narrow shortcut at -49 and crosses a much wider launch apron at +75.
  // Broken cover along the cutoff's outer turn gives way to established turf.
  const turnWear=smoothstep(0,5.8,p.xz.distance(vec2(PATH_START_X,PATH_START_Z))).oneMinus()
    .mul(smoothstep(.55,1.65,pathWear).oneMinus());
  const launchEdge=p.z.sub(75).abs().sub(3.0).abs().add(clumps.mul(.53));
  const apronWear=smoothstep(.05,1.55,launchEdge).oneMinus().mul(vergeTurf);
  const trafficWear=wear.max(turnWear.mul(.90)).max(apronWear.mul(.78));
  // Wear removes living cover and exposes packed earth. The same coverage controls
  // albedo, roughness and tangent normal, from the footpath centre to its ragged margin.
  const backgroundSoil=sparseAmount.oneMinus().mul(pathMargin.mul(.23).oneMinus()).mul(trafficWear.mul(.98).oneMinus()).oneMinus();
  // Intermediate runners use the same establishment field on the sloped bank.
  // Keep soil between colonies, and blend back into the original ten-metre patch.
  const marginWidth=eastOffset.sub(6.21);
  const marginExtent=smoothstep(-36,-33,p.z).mul(smoothstep(-10,-7,p.z).oneMinus())
    .mul(smoothstep(.04,.24,marginWidth)).mul(smoothstep(3.6,4.6,marginWidth).oneMinus());
  const colonySignal=p.z.mul(1.37).add(marginWidth.mul(2.3)).add(p.z.mul(.49).sin().mul(.8)).sin()
    .mul(marginWidth.mul(3.5).sub(p.z.mul(.51)).cos());
  const colony=smoothstep(-.48,.58,colonySignal);
  const established=smoothstep(.28,.72,cover).mul(.74).add(.18).mul(colony.mul(.47).add(.53));
  const marginSoil=mix(backgroundSoil,established.oneMinus(),marginExtent.mul(station.g.oneMinus()));
  const soilFraction=mix(marginSoil,station.r.oneMinus(),station.g);
  const grassColor=texture(pigments,grassUV).depth(int(0)).rgb;
  const soilColor=texture(pigments,soilUV).depth(int(1)).rgb;
  const sandColor=texture(pigments,sandUV).depth(int(2)).rgb;
  // Shell-bearing gravel is exposed where the path is repeatedly worn down.
  // It grades from drier compact earth to the sandy boardwalk approach.
  const mineralWear=trafficWear.mul(pathU.mul(.30).add(.22)).add(apronWear.mul(.22)).clamp();
  const coverUV=p.xz.sub(vec2(WOODLAND.x,WOODLAND.z)).div(vec2(WOODLAND.width,WOODLAND.height));
  const deposits=texture(footprint,coverUV);
  const litter=deposits.r, bank=deposits.g, workshop=deposits.b, establishedFloor=deposits.a;
  const bankUV = groundUV.div(15), leafyUV=groundUV.div(2);
  const bankPigment = texture(pigments,bankUV).depth(int(3)).rgb;
  const leafyPigment = texture(pigments,leafyUV).depth(int(4)).rgb;
  const bankResponse = texture(responses,bankUV).depth(int(3));
  const leafyResponse = texture(responses,leafyUV).depth(int(4));
  const understoryUV=groundUV.div(1.30),forestUV=groundUV.div(3.001);
  const lowPlants=texture(pigments,understoryUV).depth(int(8)).rgb;
  const debris=texture(pigments,forestUV).depth(int(9)).rgb;
  const plantResponse=texture(responses,understoryUV).depth(int(8));
  const debrisResponse=texture(responses,forestUV).depth(int(9));
  const originalLand=mix(grassColor,mix(soilColor,sandColor,mineralWear),soilFraction);
  const thatch=texture(pigments,groundUV.div(2)).depth(int(7)).rgb;
  const thatchResponse=texture(responses,groundUV.div(2)).depth(int(7));
  // The photographed soil includes its bare patches. Its distribution follows
  // where the mown verge gives way to the bank, even between living shoots.
  const bankInterior=smoothstep(7.15,9.8,eastOffset.add(clumps.mul(.68)))
    .mul(smoothstep(6,12,inland)).mul(smoothstep(.55,1.45,pathWear)).mul(station.g.oneMinus());
  // Exposed, drier parts of the sandy slope carry dormant stubble. Use the
  // local photographed relief to resolve a narrow transition between surfaces.
  const establishment=smoothstep(.27,.73,cover);
  const drySignal=bank.mul(.51).add(establishment.oneMinus().mul(.31)).add(clumps.mul(.29));
  const dryChoice=smoothstep(.47,.61,drySignal.sub(plantResponse.a.sub(.75).mul(.88)));
  const loose=smoothstep(.22,.78,clumps.add(debrisResponse.a.sub(.75).mul(2)).add(.51));
  const rootedCover=attribute('bankStolonCover','float').mul(.86);
  const surveyed=mix(mix(lowPlants,thatch,dryChoice),grassColor,rootedCover);
  const sward=mix(thatch,grassColor,establishedFloor);
  const workshopLand=mix(lowPlants,sward,establishedFloor);
  const openLand=mix(mix(mix(originalLand,bankPigment,bank),surveyed,bankInterior),workshopLand,workshop);
  const landColor=mix(openLand,mix(leafyPigment,debris,loose),litter);
  // Washed shell sand and darker marine growth occupy different parts of the submerged bank.
  const bedDepth = p.y.negate().max(0);
  const submerged = smoothstep(.06, 1.6, bedDepth);
  // Light reaches the shallow bank well beyond the exposed wash zone.
  // Sand windows cut through irregular patches of dark submerged vegetation.
  // The 15 m littoral rock survey resolves cobbles, mineral sand and attached
  // growth. A separate 2 m carbonate bed supplies the local broken substrate.
  // Sheltered swales retain finer sand. Vary their extent along the bed slope.
  const coastUV=groundUV.div(15),coralUV=groundUV.div(2);
  const shelf=texture(pigments,coastUV).depth(int(5)).rgb;
  const carbonate=texture(pigments,coralUV).depth(int(6)).rgb;
  const coastResponse=texture(responses,coastUV).depth(int(5));
  const coralResponse=texture(responses,coralUV).depth(int(6));
  const mobileBed=smoothstep(-.42,.63,macro.mul(.48).add(mx_noise_float(p.xz.mul(.16)).mul(.68)).add(clumps.mul(.21)));
  const rockFraction=smoothstep(.4,2.3,bedDepth).mul(mobileBed.mul(-.82).add(.92));
  const looseFraction=smoothstep(-.48,.60,clumps.add(macro.mul(.31))).mul(.78);
  const sandyBed=mix(mix(sandColor,carbonate,looseFraction),shelf,rockFraction);
  // Bottom illumination crosses the column before the refracted view ray
  // returns to the surface. The water material handles that return path.
  const downLight = exp(vec3(...WATER_EXTINCTION_PER_METRE).mul(bedDepth.mul(-DOWNWELLING_PATH_PER_DEPTH)))
    .mul(DOWNWELLING_SURFACE_TRANSMITTANCE);
  // Tidal wrack collects in discontinuous bands at the upper wash limit.
  const washDistance = inland.sub(macro.mul(2.8)).sub(p.z.mul(.47).sin().mul(.28)).sub(2.8).abs();
  const wrack = smoothstep(.07,.5,washDistance).oneMinus().mul(smoothstep(-.15,.3,macro)).mul(.38);
  const beach = mix(sandColor.mul(wrack.oneMinus()), sandyBed.mul(seabedLight.focus).mul(downLight), submerged);
  const macroVariation=macro.mul(.12).add(1);
  const tidalWet=float(1).sub(smoothstep(-.2,1.6,p.y));
  const damp=tidalWet.max(wetness.mul(float(.52).add(soilFraction.mul(.22))));
  const grainWetness=damp.mul(submerged.oneMinus());
  const grassResponse=texture(responses,grassUV).depth(int(0));
  const soilResponse=texture(responses,soilUV).depth(int(1));
  const sandResponse=texture(responses,sandUV).depth(int(2));
  material.colorNode=mix(beach,landColor,biome).mul(macroVariation).mul(grainWetness.mul(-.37).add(1));
  const bladeMean=vec3(grassResponse.rg,grassResponse.a).mul(2).sub(1);
  const mineralNormal=mix(scanNormal(soilResponse),scanNormal(sandResponse),mineralWear);
  const originalNormal=mix(bladeMean.normalize(),mineralNormal,soilFraction);
  const bankNormal=mix(mix(originalNormal,scanNormal(bankResponse),bank),mix(mix(scanNormal(plantResponse),scanNormal(thatchResponse),dryChoice),bladeMean.normalize(),rootedCover),bankInterior);
  const workshopNormal=mix(scanNormal(plantResponse),mix(scanNormal(thatchResponse),bladeMean.normalize(),establishedFloor),establishedFloor);
  const openNormal=mix(bankNormal,workshopNormal,workshop);
  const landNormal=mix(openNormal,mix(scanNormal(leafyResponse),scanNormal(debrisResponse),loose),litter);
  const bedNormal=mix(mix(scanNormal(sandResponse),scanNormal(coralResponse),looseFraction),scanNormal(coastResponse),rockFraction);
  const n=mix(mix(scanNormal(sandResponse),bedNormal,submerged),landNormal,biome).normalize();
  // Absorption darkens grass and soil without levelling the blade and grain
  // normals. A continuous film still softens the relief of the open shore.
  const reliefLoss=grainWetness.mul(mix(float(.19),float(.035),biome));
  material.normalNode=normalMap(n.mul(.5).add(.5),vec2(float(.72).sub(wear.mul(.18)).sub(reliefLoss)));
  // Waxy blade faces are locally smooth. Once the footprint spans several blades,
  // their normals cancel. Carry the mean unit normal's lost length into the
  // microfacet slope variance, using the same normal amplitude as the BRDF.
  const agreement=bladeMean.length().clamp(.08,1);
  const slopeVariance=agreement.oneMinus().div(agreement).mul(.72*.72);
  const turfRough=grassResponse.b.pow(4).add(slopeVariance).min(1).pow(.25);
  const originalRough=mix(turfRough,mix(soilResponse.b,sandResponse.b,mineralWear),soilFraction).sub(trafficWear.mul(.065));
  // Keep the scanned slope distribution on porous ground. Damp packed soil
  // exposes more coherent microfacets than a mat of separate grass blades.
  const bankRough=mix(mix(originalRough,bankResponse.b,bank),mix(mix(plantResponse.b,thatchResponse.b,dryChoice),turfRough,rootedCover),bankInterior);
  const workshopRough=mix(plantResponse.b,mix(thatchResponse.b,turfRough,establishedFloor),establishedFloor);
  const openRough=mix(bankRough,workshopRough,workshop);
  const landRough=mix(openRough,mix(leafyResponse.b,debrisResponse.b,loose),litter);
  const dampLandRough=landRough.mul(mix(float(.92),float(.76),soilFraction));
  const wetRough=mix(float(.26),dampLandRough,biome);
  const bedRough=mix(mix(sandResponse.b,coralResponse.b,looseFraction),coastResponse.b,rockFraction);
  material.roughnessNode=mix(mix(mix(sandResponse.b,bedRough,submerged),landRough,biome),wetRough,grainWetness).clamp(.19,1);

  // Each tile keeps its own bounds, and fine samples survive where the grade changes.
  const makePatch = (width:number, depth:number, sx:number, sz:number, cx:number, cz:number, name:string) => {
    const tiles=name==='graded-terrain-and-seabed'?buildCoastalTerrain(layout):buildTerrainTiles(layout,width,depth,sx,sz,cx,cz);
    tiles.forEach((geometry,index)=>{
      geometry.setAttribute('bankStolonCover',new Float32BufferAttribute(new Float32Array(geometry.getAttribute('position').count),1));
      const mesh=new Mesh(geometry,material);
      mesh.name=name+'-tile-'+index;mesh.receiveShadow=true;group.add(mesh);
    });
    return tiles;
  };
  const gradedTiles=makePatch(520,660,400,400,-8,0,'graded-terrain-and-seabed');
  const verge = createVergeDeposit(layout, group.children.map(object => (object as Mesh).geometry), 'turf');
  group.add(verge.mesh);
  const fallenLeaves=new Group();
  fallenLeaves.name='Workshop leaf litter';
  group.add(fallenLeaves);
  function clearWorkshopLeaves(){
    for(const part of fallenLeaves.children)if(part instanceof Mesh)part.geometry.dispose();
    fallenLeaves.clear();
  }
  makePatch(450,1700,100,220,-493,0,'inland-extension');
  makePatch(380,620,100,160,-78,-640,'north-headland');
  makePatch(380,620,100,160,-78,640,'south-headland');
  makePatch(360,248,72,50,292,-741,'outer-key-and-shoals');

  const stones=createTidalStones(layout);
  group.add(stones.group);
  const hinterland=createCoastalHinterland(layout);
  const town=createOuterWaterfront(layout);
  group.add(hinterland.group,createHarbor(layout),town.group);
  return { group, gradedTiles, setPlantCover(weights,vegetation){
    if(weights.length!==footprintBytes.length)throw Error('Ground deposit channels do not match the terrain footprint.');
    footprintBytes.set(weights);footprint.needsUpdate=true;
    clearWorkshopLeaves();
    for(const part of placeWorkshopLeaves(layout,gradedTiles,weights,verge.mesh.material))fallenLeaves.add(part);
    if(vegetation)setBankStolonCover(layout,gradedTiles,vegetation);
  },
    dispose(){clearWorkshopLeaves();footprint.dispose();pigments.dispose();responses.dispose();}, update:e=>{wetness.value=e.wetness;verge.wetness(e.wetness);seabedLight.update(e);town.update(e.weather);}, assets:[
    hinterland.asset,town.asset,
    {id:'north-inlet-harbor',kind:'harbor',source:'Original graded island, nine-span road bridge, working wharf and harbor buildings in src/world/harbor.ts',license:'Project original',version:'1',seed:layout.seed,count:1},
    {id:'coastal-terrain',kind:'terrain',source:'Original authored height field and grade masks',license:'Project original',version:'1',seed:layout.seed,dimensions:[970,30,1900]},
    {id:'terrain-grass-pbr',kind:'material',source:'https://ambientcg.com/view?id=Grass004',license:'CC0-1.0',version:'1k-pinned-sha256',seed:0},
    {id:'littoral-rock-bed',kind:'material',source:'https://polyhaven.com/a/coast_sand_rocks_02',license:'CC0-1.0',version:'15m survey, 1k',seed:0},
    {id:'carbonate-bed',kind:'material',source:'https://polyhaven.com/a/coral_ground_02',license:'CC0-1.0',version:'2m survey, 1k',seed:0},
    {id:'coastal-bank-ground',kind:'material',source:'https://polyhaven.com/a/aerial_grass_rock',license:'CC0-1.0',version:'15m survey, 1k',seed:0},
    {id:'exposed-bank-stubble',kind:'material',source:'https://polyhaven.com/a/sparse_grass',license:'CC0-1.0',version:'1k, pigment, normal and roughness',seed:0},
    {id:'coastal-bank-understorey',kind:'material',source:'https://polyhaven.com/a/brown_mud_leaves_01',license:'CC0-1.0',version:'1.30m, pigment, normal, roughness and relief',seed:0},
    {id:'coastal-bank-twigs',kind:'material',source:'https://polyhaven.com/a/forest_leaves_02',license:'CC0-1.0',version:'3.001m, pigment, normal, roughness and relief',seed:0},
    {id:'oak-litter-ground',kind:'material',source:'https://polyhaven.com/a/dry_decay_leaves',license:'CC0-1.0',version:'2m survey, 1k',seed:0},
    {id:'dry-verge-leaf-litter',kind:'material',source:'https://polyhaven.com/a/dry_decay_leaves — Amal Kumar',license:'CC0-1.0',version:'1k-pinned-sha256',seed:0,count:3},
    {id:'terrain-compact-soil-pbr',kind:'material',source:'https://polyhaven.com/a/dry_mud_field_001',license:'CC0-1.0',version:'1k-pinned-sha256',seed:0},
    {id:'terrain-sand-pbr',kind:'material',source:'https://polyhaven.com/a/sandy_gravel_02; albedo corrected by scripts/balance_sand.py',license:'CC0-1.0',version:'1k-balanced-albedo',seed:0},
    ...stones.assets,
  ]};
}
