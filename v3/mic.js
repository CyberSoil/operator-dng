class Recorder extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buf = new Float32Array(1024)
    this.pos = 0
  }
  process(inputs) {
    const a = inputs[0]?.[0]
    if (a)
      for (const sample of a) {
        this.buf[this.pos++] = sample
        if (this.pos === this.buf.length) {
          this.port.postMessage(this.buf, [this.buf.buffer])
          this.buf = new Float32Array(1024)
          this.pos = 0
        }
      }
    return true
  }
}
registerProcessor('dng-mic', Recorder)
