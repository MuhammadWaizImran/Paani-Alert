/** Foreground staff transport for a client component. Copy paani-mic.js into public/. */
export type CallEvent = {
  type:
    | 'ready'
    | 'incoming'
    | 'ringing'
    | 'connected'
    | 'ended'
    | 'unavailable'
    | 'prompt'
    | 'disconnected'
    | 'audio_error'
  id?: string
  ticketId?: string
  alertId?: string
  reason?: string
}

export class StaffCalls {
  private socket: WebSocket
  private context?: AudioContext
  private stream?: MediaStream
  private worklet?: AudioWorkletNode
  private active?: string
  private nextPlayback = 0
  private generation = 0
  private disposed = false
  muted = false

  constructor(
    api: string,
    token: string,
    private event: (message: CallEvent) => void,
  ) {
    const url = new URL(api)
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== '/' ||
      (url.protocol !== 'https:' &&
        !(
          url.protocol === 'http:' &&
          ['localhost', '127.0.0.1'].includes(url.hostname)
        ))
    )
      throw Error('Invalid API origin')
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    url.pathname = '/calls'
    const ws = (this.socket = new WebSocket(url))
    ws.binaryType = 'arraybuffer'
    ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token }))
    ws.onmessage = ({ data }) => {
      if (this.disposed) return
      if (data instanceof ArrayBuffer) {
        this.play(data)
        return
      }
      const msg: CallEvent = JSON.parse(data)
      if (msg.type === 'connected' && msg.id) {
        this.active = msg.id
        void this.capture(msg.id)
      }
      if (msg.type === 'ended' || msg.type === 'unavailable') this.stop()
      this.event(msg)
    }
    ws.onclose = () => {
      this.stop()
      this.disposed = true
      this.event({ type: 'disconnected' })
    }
  }
  private command(msg: object) {
    if (this.socket.readyState !== WebSocket.OPEN)
      throw Error('Staff channel disconnected')
    this.socket.send(JSON.stringify(msg))
  }
  // Invoke both of these from an explicit click so the browser can resume playback.
  private arm() {
    if (this.context) throw Error('Already in a call')
    this.muted = false
    this.context = new AudioContext({ sampleRate: 16000 })
    void this.context.resume().catch(() => this.event({ type: 'audio_error' }))
  }
  dial(ticketId: string) {
    this.arm()
    try {
      this.command({ type: 'dial', ticketId })
    } catch (e) {
      this.stop()
      throw e
    }
  }
  accept(id: string) {
    this.arm()
    try {
      this.command({ type: 'accept', id })
    } catch (e) {
      this.stop()
      throw e
    }
  }
  end(id: string) {
    this.stop()
    this.command({ type: 'end', id })
  }
  close() {
    this.disposed = true
    this.stop()
    this.socket.close()
  }
  private stop() {
    this.generation++
    this.active = undefined
    this.worklet?.disconnect()
    if (this.worklet) this.worklet.port.onmessage = null
    this.worklet = undefined
    this.stream?.getTracks().forEach((t) => t.stop())
    this.stream = undefined
    void this.context?.close().catch(() => {})
    this.context = undefined
    this.nextPlayback = 0
  }
  private async capture(id: string) {
    const ctx = this.context,
      generation = this.generation
    try {
      if (!ctx) throw Error('Audio unavailable')
      await ctx.audioWorklet.addModule('/paani-mic.js')
      if (generation !== this.generation) return
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
        video: false,
      })
      if (generation !== this.generation) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      this.stream = stream
      const node = (this.worklet = new AudioWorkletNode(ctx, 'paani-mic', {
        numberOfOutputs: 0,
      }))
      node.port.onmessage = ({ data }) => {
        if (
          this.active === id &&
          !this.muted &&
          this.socket.readyState === WebSocket.OPEN &&
          this.socket.bufferedAmount < 6400
        )
          this.socket.send(data)
      }
      ctx.createMediaStreamSource(stream).connect(node)
      stream.getAudioTracks()[0].onended = () => {
        if (this.active === id) this.end(id)
      }
    } catch {
      if (generation !== this.generation) return
      this.stop()
      if (this.socket.readyState === WebSocket.OPEN)
        this.command({ type: 'end', id })
      this.event({ type: 'audio_error' })
    }
  }
  private play(data: ArrayBuffer) {
    const ctx = this.context
    if (
      !this.active ||
      !ctx ||
      data.byteLength !== 640 ||
      ctx.state !== 'running'
    )
      return
    if (this.nextPlayback > ctx.currentTime + 0.2) return
    const frame = ctx.createBuffer(1, 320, 16000)
    const samples = frame.getChannelData(0),
      input = new DataView(data)
    for (let i = 0; i < 320; i++)
      samples[i] = input.getInt16(i * 2, true) / 32768
    const player = ctx.createBufferSource()
    player.buffer = frame
    player.connect(ctx.destination)
    if (this.nextPlayback <= ctx.currentTime)
      this.nextPlayback = ctx.currentTime + 0.045
    player.start(this.nextPlayback)
    this.nextPlayback += 0.02
  }
}
