// Download is only invoked by the install button. Each file is verified before caching.
const name = 'dng-local-whisper-2172'
const root = new URL('./voice-data/', location.href).href
const library = 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/'
const assets = {
  small: [
    ['transformers.min.js', 897938, 'bcf7cf304e51f470ed59409622b9d6ffbad80dfcf5baf6a40c919e4b9c4ff812'],
    ['ort-wasm-simd.wasm', 10014674, '9bd07bababc65f53d061f457233eeae501be7ceb8a2adb9eef52d87fe776d865'],
    ['small/config.json', 2232, '5a6429d21d7a3379dd0861b74510f9f7076f32b563bffc9fcb072482d55ab3be'],
    [
      'small/generation_config.json',
      3837,
      '0b7407a4e53a677f826e03c75d409e6f830663932bf43dda3b08c5efa2223279',
    ],
    [
      'small/preprocessor_config.json',
      339,
      'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d',
    ],
    ['small/tokenizer.json', 2480466, '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566'],
    [
      'small/tokenizer_config.json',
      282683,
      '2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce',
    ],
    [
      'small/onnx/decoder_model_merged_quantized.onnx',
      156780950,
      'fcfc6100dc7339e7507e10f8b274350be7c4f8d8b575f0293f94cc0e156d6d24',
    ],
    [
      'small/onnx/encoder_model_quantized.onnx',
      92324809,
      '969f5ac12974340386bf7a02ea6626003e5e2dee396ffc6ab0eec282bf55ba06',
    ],
  ],
  base: [
    ['transformers.min.js', 897938, 'bcf7cf304e51f470ed59409622b9d6ffbad80dfcf5baf6a40c919e4b9c4ff812'],
    ['ort-wasm-simd.wasm', 10014674, '9bd07bababc65f53d061f457233eeae501be7ceb8a2adb9eef52d87fe776d865'],
    ['base/config.json', 2248, 'd1d347fdb422e6347c2f843a90d375aa67ea3f4b3e20d2c3075f9a9f6243685b'],
    ['base/generation_config.json', 3776, '3bba359e33fdd6dc1c10f71846a477d339b0242f462f70ea1dd73274caa38d05'],
    [
      'base/onnx/decoder_model_merged_quantized.onnx',
      53707539,
      'a6beb6baabb66f00b6a686d828c95ffca6146d51900cbad0266cad38f64cf861',
    ],
    [
      'base/onnx/encoder_model_quantized.onnx',
      23200850,
      '3e345e977b55620a37c0c2b2af0644e019afdfad562dcf71eb929bb7274285f9',
    ],
    [
      'base/preprocessor_config.json',
      339,
      'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d',
    ],
    ['base/tokenizer.json', 2480466, '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566'],
    [
      'base/tokenizer_config.json',
      282683,
      '2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce',
    ],
  ],
  tiny: [
    ['transformers.min.js', 897938, 'bcf7cf304e51f470ed59409622b9d6ffbad80dfcf5baf6a40c919e4b9c4ff812'],
    ['ort-wasm-simd.wasm', 10014674, '9bd07bababc65f53d061f457233eeae501be7ceb8a2adb9eef52d87fe776d865'],
    ['tiny/config.json', 2248, '2b2e4e519084e0ea028b19b153f95202735a971870d6844aa26e559edd292e94'],
    ['tiny/generation_config.json', 3716, '68ac791fcb4999461a313472125042934656240ba1cba7d1c2627fcbb19ac24c'],
    [
      'tiny/onnx/decoder_model_merged_quantized.onnx',
      30727765,
      '6c0c125986b007d2e3734bec84c18bda0152071b90b87fadac6d7764499927a0',
    ],
    [
      'tiny/onnx/encoder_model_quantized.onnx',
      10124910,
      'fd9d995b9dcb0520f0dbf6cf68651af639fc385f594d9d876e69ca2802dc438e',
    ],
    [
      'tiny/preprocessor_config.json',
      339,
      'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d',
    ],
    ['tiny/tokenizer.json', 2480466, '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566'],
    [
      'tiny/tokenizer_config.json',
      282683,
      '2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce',
    ],
  ],
}
const url = (file) => root + file
export async function available(m) {
  if (!assets[m] || !window.caches) return false
  const cache = await caches.open(name)
  const keys = new Set((await cache.keys()).map((x) => x.url))
  return assets[m].every(([f]) => keys.has(url(f)))
}
export async function install(m, progress, signal) {
  const cache = await caches.open(name)
  const total = assets[m].reduce((n, [, size]) => n + size, 0)
  let done = 0
  for (const [f, size, hash] of assets[m]) {
    if (signal.aborted) throw Error('Загрузка остановлена')
    if (!(await cache.match(url(f)))) {
      const source = f.startsWith(m + '/')
        ? 'https://huggingface.co/Xenova/whisper-' +
          m +
          '/resolve/' +
          (m === 'small' ? '2d67713f236afa48a18992566e7647f6ca848e13' : 'main') +
          '/' +
          f.slice(m.length + 1)
        : library + f
      const response = await fetch(source, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
      if (!response.ok) throw Error('Не удалось загрузить ' + f + ' (' + response.status + ')')
      const reader = response.body.getReader(),
        data = new Uint8Array(size)
      let pos = 0
      while (true) {
        const chunk = await reader.read()
        if (chunk.done) break
        data.set(chunk.value, pos)
        pos += chunk.value.length
        progress(Math.min(99, Math.floor(((done + pos) * 100) / total)))
      }
      const digest = await crypto.subtle.digest('SHA-256', data)
      if (
        pos !== size ||
        Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('') !== hash
      )
        throw Error('Не прошла проверка файла ' + f)
      await cache.put(
        url(f),
        new Response(data, {
          headers: {
            'Content-Type': f.endsWith('.js')
              ? 'text/javascript'
              : f.endsWith('wasm')
                ? 'application/wasm'
                : f.endsWith('.json')
                  ? 'application/json'
                  : 'application/octet-stream',
          },
        }),
      )
    }
    done += size
    progress(Math.floor((done * 100) / total))
  }
}
let worker, timer, rejectJob, active
export function unload() {
  clearTimeout(timer)
  worker?.terminate()
  worker = null
  const reject = rejectJob
  rejectJob = null
  reject?.(Error('Распознавание остановлено'))
}
export function transcribe(m, pcm, onStage = () => {}) {
  if (active !== m || rejectJob) unload()
  active = m
  return new Promise((resolve, reject) => {
    try {
      worker ??= new Worker(new URL('./recognize.js', import.meta.url), { type: 'module' })
      rejectJob = reject
      clearTimeout(timer)
      timer = setTimeout(
        () => {
          reject(Error('Превышено время обработки. Попробуйте Base или диктовку iPhone.'))
          unload()
        },
        m === 'small' ? 180000 : 120000,
      )
      worker.onerror = (e) => {
        reject(Error(e.message || 'Ошибка запуска модели'))
        unload()
      }
      worker.onmessageerror = () => {
        reject(Error('Не получен ответ модели'))
        unload()
      }
      worker.onmessage = ({ data }) => {
        if (data.stage) {
          onStage(data.stage)
          return
        }
        clearTimeout(timer)
        rejectJob = null
        if (data.error) {
          reject(Error(data.error))
          unload()
          return
        }
        resolve(data.text)
        // Release Small and the installation warm-up immediately to reduce memory pressure.
        if (m === 'small' || !pcm) unload()
        else timer = setTimeout(unload, 45000)
      }
      onStage('Запускаю голосовой модуль')
      worker.postMessage({ name, root, m, pcm }, pcm ? [pcm.buffer] : [])
    } catch (e) {
      reject(e)
      unload()
    }
  })
}
