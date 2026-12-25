// Offline worker. Model and runtime requests can only read the local package.
let pipe
async function start({ name, root, m }) {
  postMessage({ stage: 'Открываю локальные файлы' })
  const cache = await caches.open(name)
  const js = await cache.match(root + 'transformers.min.js')
  if (!js) throw Error('Нужно загрузить голосовой пакет')
  self.fetch = async (input) => {
    const u = new URL(input.url || input, location.href)
    if (u.href.startsWith(root)) return (await cache.match(u.href)) || new Response('', { status: 404 })
    throw Error('Нет локального файла ' + u.pathname)
  }
  postMessage({ stage: 'Запускаю WebAssembly' })
  const script = URL.createObjectURL(await js.blob())
  const { pipeline, env } = await import(script)
  URL.revokeObjectURL(script)
  env.allowRemoteModels = false
  env.allowLocalModels = true
  env.localModelPath = root
  env.useBrowserCache = false
  env.useFSCache = false
  env.backends.onnx.wasm.numThreads = 1
  env.backends.onnx.wasm.proxy = false
  env.backends.onnx.wasm.wasmPaths = root
  postMessage({ stage: 'Загружаю модель в память' })
  return await pipeline('automatic-speech-recognition', m, { quantized: true, local_files_only: true })
}
self.onmessage = async ({ data }) => {
  try {
    pipe ??= await start(data)
    if (!data.pcm) return postMessage({ text: '' })
    postMessage({ stage: 'Распознаю речь' })
    const result = await pipe(data.pcm, {
      language: 'russian',
      task: 'transcribe',
      max_new_tokens: 112,
      do_sample: false,
    })
    postMessage({ text: result.text.trim() })
  } catch (e) {
    postMessage({ error: String(e.message || e).slice(0, 200) })
  }
}
