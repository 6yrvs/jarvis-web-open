// Count speech and silence on the audio clock, independently of rendering speed.
class MicrophoneMeter extends AudioWorkletProcessor {
  constructor(){
    super();
    this.samples=0;this.power=0;
  }
  process(inputs){
    const ch=inputs[0]?.[0];
    if(ch){
      for(let i=0;i<ch.length;i++)this.power+=ch[i]*ch[i];
    }
    this.samples+=ch?.length||128;
    if(this.samples>=sampleRate*.032){
      this.port.postMessage([Math.sqrt(this.power/this.samples),currentTime*1000]);
      this.samples=0;this.power=0;
    }
    // Output remains silent to avoid microphone monitoring.
    return true;
  }
}
registerProcessor('jarvis-input',MicrophoneMeter);
