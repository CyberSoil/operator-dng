let dbp
function store(mode, action) {
  dbp ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('operator-dng-recordings', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('audio')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return dbp.then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction('audio', mode)
        const req = action(tx.objectStore('audio'))
        tx.oncomplete = () => resolve(req.result)
        tx.onabort = () => reject(tx.error)
      }),
  )
}
export const put = (id, data) => store('readwrite', (s) => s.put(data, id))
export const read = (id) => store('readonly', (s) => s.get(id))
export const remove = (id) => store('readwrite', (s) => s.delete(id))
export const keys = () => store('readonly', (s) => s.getAllKeys())
function wav(samples) {
  const a = new ArrayBuffer(44 + samples.length * 2),
    v = new DataView(a)
  const tag = (i, s) => [...s].forEach((c, j) => v.setUint8(i + j, c.charCodeAt(0)))
  const int = (i, n) => v.setUint32(i, n, true)
  tag(0, 'RIFF')
  int(4, a.byteLength - 8)
  tag(8, 'WAVEfmt ')
  int(16, 16)
  int(20, 65537)
  int(24, 16000)
  int(28, 32000)
  int(32, 1048578)
  tag(36, 'data')
  int(40, a.byteLength - 44)
  samples.forEach((s, i) => v.setInt16(44 + 2 * i, Math.max(-1, Math.min(1, s)) * 32767, true))
  return a
}
export function decode(buffer) {
  const ints = new Int16Array(buffer, 44)
  return Float32Array.from(ints, (x) => x / 32768)
}
// One channel, no codec dependency. Short recordings only.
export async function record({ meter, ready, auto, finish, fail }) {
  const ctx = new AudioContext(),
    chunks = []
  let stream,
    src,
    proc,
    gain,
    count = 0,
    stopped = false,
    voiced = 0,
    last = 0,
    noise = 0.002,
    watch
  const clean = () => {
    clearTimeout(watch)
    document.removeEventListener('visibilitychange', hidden)
    for (const node of [src, proc, gain]) node?.disconnect()
    stream?.getTracks().forEach((t) => t.stop())
    return ctx.close().catch(() => {})
  }
  const stop = async (interrupted = false) => {
    if (stopped) return
    stopped = true
    await clean()
    if (!count) {
      fail('Нет звука. Проверьте доступ к микрофону.')
      return
    }
    try {
      const mono = new Float32Array(count)
      let pos = 0
      for (const a of chunks) {
        mono.set(a, pos)
        pos += a.length
      }
      const size = Math.max(1, Math.round((count * 16000) / ctx.sampleRate))
      const offline = new OfflineAudioContext(1, size, 16000)
      const buf = offline.createBuffer(1, count, ctx.sampleRate)
      buf.copyToChannel(mono, 0)
      const input = offline.createBufferSource()
      input.buffer = buf
      input.connect(offline.destination)
      input.start()
      const out = (await offline.startRendering()).getChannelData(0)
      await finish(wav(out), interrupted ? 'Запись прервана' : voiced < 0.16 ? 'Речь не обнаружена' : '')
    } catch (e) {
      fail('Ошибка обработки звука. ' + e.message)
    }
  }
  function hidden() {
    if (document.hidden) stop(true)
  }
  function sample(a) {
    if (stopped) return
    chunks.push(a)
    count += a.length
    let sum = 0
    for (const x of a) sum += x * x
    const rms = Math.sqrt(sum / a.length),
      sec = count / ctx.sampleRate
    const speech = rms > Math.max(0.006, noise * 2.7)
    if (speech) {
      voiced += a.length / ctx.sampleRate
      last = sec
    } else noise = noise * 0.93 + Math.min(rms, 0.018) * 0.07
    meter(Math.min(1, Math.sqrt(rms * 6)), sec)
    if (sec >= 25 || (auto && voiced > 0.28 && sec - last > 1.8)) stop()
  }
  try {
    const resuming = ctx.resume()
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true },
      video: false,
    })
    await resuming
    src = ctx.createMediaStreamSource(stream)
    if (ctx.audioWorklet) {
      try {
        await ctx.audioWorklet.addModule(new URL('./mic.js', import.meta.url))
        proc = new AudioWorkletNode(ctx, 'dng-mic')
        proc.port.onmessage = (e) => sample(e.data)
      } catch {}
    }
    if (!proc) {
      proc = ctx.createScriptProcessor(2048, 1, 1)
      proc.onaudioprocess = (e) => sample(e.inputBuffer.getChannelData(0).slice())
    }
    gain = ctx.createGain()
    gain.gain.value = 0
    src.connect(proc)
    proc.connect(gain)
    gain.connect(ctx.destination)
    stream.getAudioTracks()[0].onended = () => stop(true)
    document.addEventListener('visibilitychange', hidden)
    watch = setTimeout(() => stop(true), 27000)
    ready(() => stop())
  } catch (e) {
    clean()
    fail('Откройте доступ к микрофону в настройках браузера или введите текст.')
  }
}
