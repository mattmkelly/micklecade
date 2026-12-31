// Hands the microphone's sound to movie.js, piece by piece (runs beside the page, so filming can't make it skip)
registerProcessor('dream-mic', class extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(4096); this.n = 0; }
  process(inputs) {
    const c = inputs[0] && inputs[0][0];
    if (c) {
      for (let i = 0; i < c.length; i++) {
        this.buf[this.n++] = c[i];
        if (this.n === 4096) { this.port.postMessage(this.buf.slice()); this.n = 0; }
      }
    }
    return true;
  }
});
