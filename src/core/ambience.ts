/** Optional, local synthesis. Nothing plays until the listener presses the sound control. */
export class CoastalAmbience {
  private context:AudioContext|null=null;
  private master:GainNode|null=null;
  enabled=false;
  async toggle(){
    if(!this.context){
      this.context=new AudioContext();this.master=this.context.createGain();this.master.gain.value=0;this.master.connect(this.context.destination);
      const c=this.context,buffer=c.createBuffer(1,c.sampleRate*12,c.sampleRate),data=buffer.getChannelData(0);
      let brown=0;
      for(let i=0;i<data.length;i++){brown=(brown+(Math.random()*2-1)*0.025)/1.02;data[i]=brown*3;}
      const source=c.createBufferSource();source.buffer=buffer;source.loop=true;
      const filter=c.createBiquadFilter();filter.type='lowpass';filter.frequency.value=1300;
      const swell=c.createGain();swell.gain.value=0.22;
      const lfo=c.createOscillator();lfo.frequency.value=0.11;
      const depth=c.createGain();depth.gain.value=0.10;lfo.connect(depth);depth.connect(swell.gain);
      source.connect(filter);filter.connect(swell);swell.connect(this.master);source.start();lfo.start();
    }
    await this.context.resume();this.enabled=!this.enabled;
    this.master!.gain.setTargetAtTime(this.enabled?0.6:0,this.context.currentTime,0.3);
    return this.enabled;
  }
}
