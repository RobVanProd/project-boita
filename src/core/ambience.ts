import type { PerspectiveCamera, Vector3 } from 'three';
import type { EnvironmentState, WorldLayout } from './types';
import { seededRandom } from './random';
import { boatPosition } from '../water/waves';

/** Surf breaks at the beach. The outboard and road noise follow their visible sources. */
export class CoastalAmbience {
  private context:AudioContext|null=null;
  private master!:GainNode;
  private wash!:GainNode;
  private breeze!:GainNode;
  private surfFilter!:BiquadFilterNode;
  private outboard!:GainNode;
  private motor!:OscillatorNode;
  private road!:GainNode;
  private shoreTrack!:HTMLAudioElement;
  private shoreLevel!:GainNode;
  private shorePan!:StereoPannerNode;
  private roadPan!:StereoPannerNode;
  private launchPan!:StereoPannerNode;
  private lastMix=-1;
  enabled=false;

  private start() {
    const c = new AudioContext();
    this.context=c;this.master=c.createGain();this.master.gain.value=0;this.master.connect(c.destination);
    const noise=c.createBuffer(1,c.sampleRate*6,c.sampleRate), samples=noise.getChannelData(0);
    const rng=seededRandom(71119);
    for(let i=0;i<samples.length;i++) samples[i]=rng()*2-1;
    const panner=()=>{
      const node=c.createStereoPanner();node.connect(this.master);return node;
    };
    this.shorePan=panner();this.roadPan=panner();this.launchPan=panner();
    this.shoreTrack=new Audio('/assets/audio/kalundborg-surf.m4a');
    this.shoreTrack.loop=true;this.shoreLevel=c.createGain();this.shoreLevel.gain.value=0;
    c.createMediaElementSource(this.shoreTrack).connect(this.shoreLevel).connect(this.shorePan);
    const band=(type:BiquadFilterType,hz:number,offset:number,destination:AudioNode=this.master)=>{
      const source=c.createBufferSource();source.buffer=noise;source.loop=true;
      const filter=c.createBiquadFilter();filter.type=type;filter.frequency.value=hz;filter.Q.value=.35;
      const gain=c.createGain();gain.gain.value=0;
      source.connect(filter).connect(gain).connect(destination);source.start(0,offset);
      return {gain,filter};
    };
    const surf=band('lowpass',1300,0,this.shorePan);
    this.wash=surf.gain;this.surfFilter=surf.filter;
    this.breeze=band('bandpass',940,2.1).gain;
    this.road=band('lowpass',520,3.3,this.roadPan).gain;
    this.motor=c.createOscillator();this.motor.type='triangle';this.motor.frequency.value=47;
    this.outboard=c.createGain();this.outboard.gain.value=0;
    this.motor.connect(this.outboard).connect(this.launchPan);this.motor.start();
  }

  async toggle() {
    if(!this.context)this.start();
    const c=this.context!;
    this.enabled=!this.enabled;
    if(this.enabled)void this.shoreTrack.play().catch(()=>{ /* The procedural surf continues if the browser cannot decode AAC. */ });
    else this.shoreTrack.pause();
    await c.resume();
    this.lastMix=-1;
    this.master.gain.setTargetAtTime(this.enabled ? .65 : 0,c.currentTime,.18);
    return this.enabled;
  }

  update(state:EnvironmentState,camera:PerspectiveCamera,vehicle:Vector3,layout:WorldLayout,cabin:boolean) {
    const c=this.context;
    if(!c || !this.enabled || c.currentTime-this.lastMix<.09)return;
    const now=c.currentTime;this.lastMix=now;
    const near=(distance:number,range:number)=>1/(1+(distance/range)**2);
    const listener=camera.position,right=camera.matrixWorld.elements;
    const pan=(node:StereoPannerNode,x:number,z:number,width:number)=>{
      const dx=x-listener.x,dz=z-listener.z;
      node.pan.setTargetAtTime(width*(dx*right[0]+dz*right[2])/Math.max(1,Math.hypot(dx,dz)),now,.15);
    };
    const shore=layout.shoreX(listener.z);
    const coast=near(Math.hypot(shore-listener.x,listener.y),32);
    const boat=boatPosition(state.time);
    const launch=near(Math.hypot(listener.x-boat.x,listener.z-boat.z,listener.y-.7),17);
    const t=state.time;
    const pulse=(1+Math.sin(t*.77+.95*Math.sin(t*.23)+.52*Math.sin(t*.41)))*.5;
    const swell=.25+.75*pulse*pulse;
    const openAir=cabin ? .25 : 1;
    const level=(node:GainNode,value:number)=>node.gain.setTargetAtTime(value,now,.18);
    const recorded=this.shoreTrack.readyState>=2&&!this.shoreTrack.paused;
    const nearShore=coast*openAir;
    level(this.shoreLevel,recorded ? nearShore*(.73+.16*state.wind) : 0);
    pan(this.shorePan,shore,listener.z,.55);
    pan(this.launchPan,boat.x,boat.z,.83);
    pan(this.roadPan,vehicle.x,vehicle.z,cabin ? .12 : .77);
    level(this.wash,(recorded?.12:1)*coast*(.18+.12*state.wind)*swell*openAir);
    this.surfFilter.frequency.setTargetAtTime(480+swell*2000,now,.32);
    level(this.breeze,(.022+state.wind*.078)*(.85+.15*Math.sin(t*.34))*openAir);
    level(this.outboard,launch*(.014+.008*boat.speed)*openAir);
    this.motor.frequency.setTargetAtTime(39+11*boat.speed+.6*Math.sin(t*4),now,.12);
    level(this.road,(cabin ? .17 : .12)*near(listener.distanceTo(vehicle),10));
  }
}
