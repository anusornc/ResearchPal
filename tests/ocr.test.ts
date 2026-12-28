import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import { additionalLines, canonicalText, decode, lineBoxes, type OcrLine } from '../src/ocr/model.ts'
import { orderRecognized } from '../src/reader/readingLines.ts'

it('ships the verified OpenThai detector, character dictionary, recognizers and digit classifier', async () => {
  const root = 'public/ocr/'
  const manifest = (await readFile(root + 'SHA256SUMS', 'utf8')).trim().split('\n')
  const files = ['NOTICE', 'det.onnx', 'judge9.onnx', 'rec.onnx', 'rec2.onnx', 'rec_dict.txt']
  expect(manifest).toHaveLength(files.length)
  for (const file of files) {
    const sha = createHash('sha256').update(await readFile(root + file)).digest('hex')
    expect(manifest).toContain(sha + '  ./' + file)
  }
})

it('recognizes separated printed rows, ignores noise and clips boxes to the source', () => {
  const map = new Float32Array(80 * 64)
  expect(lineBoxes(map, 80, 64, 4)).toEqual([])
  for (let y = 3; y <= 8; y++) map.fill(.99, y * 80 + 3, y * 80 + 60)
  for (let y = 38; y < 44; y++) map.fill(.96, y * 80 + 35, y * 80 + 79)
  for (let y = 26; y <= 30; y++) map.fill(.21, y * 80 + 5, y * 80 + 22)
  map[20 * 80 + 45] = 1
  const regions = lineBoxes(map, 80, 64, 4)
  expect(regions).toHaveLength(2)
  expect(regions[0]).toMatchObject({ x: 0, y: 0 })
  expect(regions[0]!.h).toBeLessThan(.25)
  expect(regions[1]!.y).toBeGreaterThan(.5)
  expect(regions[1]!.x + regions[1]!.w).toBeCloseTo(1)
})

it('decodes repeated letters, Thai numerals and blank frames without losing their order', () => {
  const alphabet = ['', 'ก', '๕', ' ']
  const frames = new Float32Array([1, 1, 0, 1, 3, 2, 2].flatMap(n => alphabet.map((_, i) => n === i ? .96 : .01)))
  const result = decode(frames, alphabet, 1)
  expect(result.chars.join('')).toBe('กก ๕')
  expect(result.confidence).toBeCloseTo(.96)
  expect(result.centers[3]).toBeCloseTo(6 / 7)
  expect(decode(new Float32Array([1, 0, 0, 0]), alphabet, 1)).toEqual({ chars: [], confidence: 0, centers: [] })
  expect(canonicalText('  นํ้า  เเละ  น้ำ  ')).toBe('น้ำ และ น้ำ')
})

it('keeps side-by-side image labels, drops duplicate native text and reads columns down each side', () => {
  function line(text: string, x: number, y: number, w = .3): OcrLine {
    return { text, confidence: .95, x, y, w, h: .04 }
  }
  const native = [line('Results', .1, .1, .25)]
  const detected = [line('Results', .102, .103), line('labels', .6, .1)]
  expect(additionalLines(detected, native).map(row => row.text)).toEqual(['labels'])
  const rows = [.25, .35, .45].flatMap((y, i) => [line('A' + i, .1, y), line('B' + i, .55, y)])
  const all = orderRecognized([line('title', .1, .05, .65), ...rows])
  expect(all.map(row => row.text)).toEqual(['title', 'A0', 'A1', 'A2', 'B0', 'B1', 'B2'])
})
