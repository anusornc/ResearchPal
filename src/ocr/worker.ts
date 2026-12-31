// All OCR inference stays in this worker. The only network reads are packaged,
// same-origin assets. No PDF, image or provider credential is sent to a server.
import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { canonicalText, decode, lineBoxes, type OcrLine } from './model.ts'
import type { Rect } from '../reader/annotations.ts'

env.wasm.numThreads = 1
env.wasm.wasmPaths = { wasm: new URL(wasm, location.href).href }
const models = new Map<string, Promise<InferenceSession>>()
let alphabet: string[] | undefined

async function dictionary() {
  if (alphabet) return alphabet
  const response = await fetch('/ocr/rec_dict.txt')
  if (!response.ok) throw new Error('Missing OCR dictionary')
  alphabet = ['', ...(await response.text()).split(/\r?\n/).filter(Boolean), ' ']
  return alphabet
}

async function infer(name: 'det' | 'rec' | 'rec2' | 'judge9', pixels: Float32Array, shape: number[]) {
  if (!models.has(name)) models.set(name, InferenceSession.create(new URL('/ocr/' + name + '.onnx', location.href).href, {
    executionProviders: ['wasm'], enableCpuMemArena: false, enableMemPattern: false,
  }))
  const session = (await models.get(name))!
  const input = new Tensor('float32', pixels, shape)
  const result = await session.run({ [session.inputNames[0]!]: input })
  const tensor = result[session.outputNames[0]!]!
  const data = tensor.data as Float32Array
  const dims = tensor.dims
  input.dispose()
  tensor.dispose()
  return { data, dims }
}

async function detect(image: ImageBitmap) {
  const border = 32
  const scale = Math.min(1, (1280 - 2 * border) / Math.max(image.width, image.height))
  const dimension = (n: number) => Math.max(1, Math.round(n * scale / 32)) * 32 + 2 * border
  const w = dimension(image.width), h = dimension(image.height)
  const surface = new OffscreenCanvas(w, h).getContext('2d')!
  surface.fillStyle = 'white'
  surface.fillRect(0, 0, w, h)
  surface.drawImage(image, border, border, w - 2 * border, h - 2 * border)
  const rgba = surface.getImageData(0, 0, w, h).data
  const area = w * h
  const bgr = new Float32Array(3 * area)
  for (let i = 0; i < area; i++) {
    bgr[i] = (rgba[i * 4 + 2]! / 255 - .485) / .229
    bgr[i + area] = (rgba[i * 4 + 1]! / 255 - .456) / .224
    bgr[i + area * 2] = (rgba[i * 4]! / 255 - .406) / .225
  }
  const { data, dims } = await infer('det', bgr, [1, 3, h, w])
  if (dims[2] !== h || dims[3] !== w) throw new Error('Unexpected detector shape')
  // Include punctuation and overhanging glyphs in the recognition crop only.
  // The selectable layer keeps the detector's original line coordinates.
  return { boxes: lineBoxes(data, w, h, border), dx: 5 / (w - 2 * border), dy: 1 / (h - 2 * border) }
}

const height = 48
const lineWidth = (box: Rect, image: ImageBitmap) =>
  Math.min(3200, Math.max(16, Math.ceil(height * box.w * image.width / (box.h * image.height))))

// Flatten the local background so coloured labels and white-on-dark print
// have the same polarity and approximate contrast as a black-on-white scan.
function crop(image: ImageBitmap, box: Rect, dx: number, dy: number) {
  const x = Math.max(0, box.x - dx), y = Math.max(0, box.y - dy)
  const w = Math.min(1, box.x + box.w + dx) - x, h = Math.min(1, box.y + box.h + dy) - y
  const width = lineWidth({ x, y, w, h }, image)
  const ctx = new OffscreenCanvas(width, height).getContext('2d')!
  ctx.drawImage(image, x * image.width, y * image.height, w * image.width, h * image.height,
    0, 0, width, height)
  const pixels = ctx.getImageData(0, 0, width, height).data
  const gray = new Uint8Array(width * height)
  const margins = new Uint8Array(16)
  const background = new Uint8Array(width)
  for (let i = 0; i < gray.length; i++) {
    gray[i] = Math.round(.299 * pixels[4 * i]! + .587 * pixels[4 * i + 1]! + .114 * pixels[4 * i + 2]!)
  }
  for (let x = 0; x < width; x++) {
    for (let i = 0; i < 8; i++) {
      margins[i] = gray[i * width + x]!
      margins[i + 8] = gray[(height - i - 1) * width + x]!
    }
    background[x] = margins.sort()[8]!
  }
  const histogram = new Uint32Array(256)
  const contrast = new Uint8Array(gray.length)
  for (let x = 0; x < width; x++) {
    const band = background.slice(Math.max(0, x - 24), x + 25)
    const bg = band.sort()[Math.floor(band.length / 2)]!
    for (let j = x; j < gray.length; j += width) {
      const d = Math.abs(gray[j]! - bg)
      contrast[j] = d
      histogram[d]!++
    }
  }
  let high = 255, count = 0
  while (high > 24 && (count += histogram[high]!) < gray.length * .02) high--
  return { width, gray, contrast, high, box }
}

type Crop = ReturnType<typeof crop>
type Result = ReturnType<typeof decode>

async function recognize(crops: Crop[], model: 'rec' | 'rec2') {
  const width = Math.max(...crops.map(line => line.width))
  const area = height * width
  const input = new Float32Array(crops.length * area * 3)
  crops.forEach((line, n) => {
    const start = n * 3 * area
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < line.width; x++) {
        const offset = start + y * width + x
        const value = 1 - 2 * Math.min(1, line.contrast[y * line.width + x]! / line.high)
        input[offset] = input[offset + area] = input[offset + area * 2] = value
      }
    }
  })
  const chars = await dictionary()
  const { data, dims } = await infer(model, input, [crops.length, 3, height, width])
  if (dims[2] !== chars.length || dims[0] !== crops.length) throw new Error('Unexpected recognizer shape')
  const size = data.length / crops.length
  return crops.map((line, n) => decode(data.subarray(n * size, (n + 1) * size), chars, width / line.width))
}

function mixedLetters(result: Result) {
  return result.chars.join('').split(/\s+/).reduce((count, word) =>
    count + (/[ก-ฮ]/.test(word) ? word.match(/[a-z]/gi)?.length ?? 0 : 0), 0)
}

async function checkDigits(line: Crop, result: Result) {
  for (const [index, letter] of result.chars.entries()) {
    if (letter !== '๕') continue
    const left = Math.round(result.centers[index]! * line.width) - 40
    const pixels = new Float32Array(80 * height)
    for (let i = 0; i < pixels.length; i++) {
      const x = Math.min(line.width - 1, Math.max(0, left + i % 80))
      pixels[i] = line.gray[Math.floor(i / 80) * line.width + x]! / 127.5 - 1
    }
    const { data } = await infer('judge9', pixels, [1, 1, height, 80])
    if (data[0]! >= .95) result.chars[index] = '๙'
  }
}

async function read(image: ImageBitmap) {
  const { boxes, dx, dy } = await detect(image)
  const lines: OcrLine[] = []
  boxes.sort((a, b) => a.w / a.h - b.w / b.h)
  for (let i = 0; i < boxes.length; i += 8) {
    const crops = boxes.slice(i, i + 8).map(box => crop(image, box, dx, dy))
    const decoded = await recognize(crops, 'rec')
    for (const [index, line] of crops.entries()) {
      let result = decoded[index]!
      // Loopless Thai fonts sometimes look like Latin letters to the main model.
      const mixed = mixedLetters(result)
      const ambiguousCapitals = /\b[A-Z]{2}[a-z]{2,}/.test(result.chars.join(''))
      if (mixed || ambiguousCapitals) {
        const alternate = (await recognize([line], 'rec2'))[0]!
        if (mixedLetters(alternate) < mixed ||
            (!mixed && alternate.confidence > result.confidence && !mixedLetters(alternate))) result = alternate
      }
      if (result.confidence < .8) continue
      await checkDigits(line, result)
      const text = canonicalText(result.chars.join(''))
      if (text.length < 2 && !/[a-z0-9๐-๙]/i.test(text)) continue
      lines.push({ ...line.box, text, confidence: result.confidence })
    }
  }
  return lines
}

self.onmessage = async (event: MessageEvent<ImageBitmap>) => {
  try {
    self.postMessage(await read(event.data))
  } catch {
    self.postMessage(null)
  } finally {
    event.data.close()
  }
}
