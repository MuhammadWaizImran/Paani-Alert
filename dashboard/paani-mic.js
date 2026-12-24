// Pack the live microphone into 20 ms frames. No audio is retained between calls.
class MicFrames extends AudioWorkletProcessor {
  constructor() {
    super()
    this.frame = new DataView(new ArrayBuffer(640))
    this.index = 0
  }
  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel) return true
    for (const x of channel) {
      this.frame.setInt16(
        2 * this.index++,
        Math.round(Math.max(-1, Math.min(1, x)) * 32767),
        true,
      )
      if (this.index === 320) {
        this.port.postMessage(this.frame.buffer, [this.frame.buffer])
        this.frame = new DataView(new ArrayBuffer(640))
        this.index = 0
      }
    }
    return true
  }
}
registerProcessor('paani-mic', MicFrames)
