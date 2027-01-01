import { useEffect, useMemo, useRef, useState } from 'react'
import { providers, skimCategories, skimResultSchema, type Settings, type SkimCategory } from '../shared/contracts.ts'
import type { OcrPages } from '../ocr/model.ts'
import { collectSentences, skimBatches, type SkimHighlight, type SkimSentence } from './aiGuide.ts'
import { aiRequest } from './aiRequest.ts'
import type { Paper } from './pdf.ts'
import { pageLines } from './readingLines.ts'

export interface SkimPlan {
  from: number
  to: number
  skipped: number[]
  chars: number
  batches: SkimSentence[][]
}

export async function prepareSkim(paper: Paper, ocr: OcrPages, from: number, to: number,
  signal: AbortSignal, progress: (page: number) => void): Promise<SkimPlan> {
  const skipped: number[] = []
  const sentences: SkimSentence[] = []
  for (let page = from; page <= to; page++) {
    signal.throwIfAborted()
    progress(page)
    const lines = await pageLines(paper.pdf, page, ocr.get(page))
    signal.throwIfAborted()
    const found = collectSentences(lines)
    if (!found.length) skipped.push(page)
    for (const sentence of found) sentences.push(sentence)
  }
  return { from, to, skipped, chars: sentences.reduce((sum, line) => sum + line.text.length, 0), batches: skimBatches(sentences) }
}

type Run = {
  plan: SkimPlan
  completed: number
  items: SkimHighlight[]
  status: 'running' | 'stopped' | 'complete' | 'failed'
  error?: string
}

export type SkimControls = ReturnType<typeof useSkimming>
export function useSkimming(settings: Settings, jump: (item: SkimHighlight) => void, ocr: OcrPages) {
  const [run, setRun] = useState<Run>()
  const [activeId, setActiveId] = useState<string>()
  const [enabled, setEnabled] = useState<readonly SkimCategory[]>(skimCategories)
  const [density, setDensity] = useState(4)
  const [opacity, setOpacity] = useState(52)
  const [visible, setVisible] = useState(true)
  const pending = useRef<AbortController | undefined>(undefined)
  useEffect(() => {
    setRun(undefined)
    return () => { pending.current?.abort(); pending.current = undefined }
  }, [settings.key, settings.provider, settings.model, settings.language, ocr])

  const items = useMemo(() => run?.items.filter(item => item.rank < density && enabled.includes(item.category)) ?? [],
    [run?.items, density, enabled])
  const current = items.find(item => item.id === activeId) ?? items[0]
  const index = current ? items.indexOf(current) : -1

  function choose(item: SkimHighlight, scroll = true) {
    setActiveId(item.id)
    if (scroll) jump(item)
  }

  // Keep the PDF and panel together on the first result and when a filter
  // hides the selected source. New batches must not move an existing selection.
  useEffect(() => {
    if (current && current.id !== activeId) choose(current)
    if (!current && activeId) setActiveId(undefined)
  }, [current, activeId])

  function stop() {
    pending.current?.abort()
    pending.current = undefined
    setRun(prev => prev?.status === 'running' ? { ...prev, status: 'stopped' } : prev)
  }

  async function process(plan: SkimPlan, completed: number, previous: SkimHighlight[]) {
    const { key, model, provider, language } = settings
    if (!key) return
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    let items = previous
    setRun({ plan, completed, items, status: 'running' })
    try {
      while (completed < plan.batches.length) {
        const batch = plan.batches[completed]!
        const sentences = batch.map(({ text, page }) => ({ text, page }))
        const res = await aiRequest({ provider, model, language, sentences }, key, controller.signal)
        const data = await res.json()
        if (controller.signal.aborted) return
        if (!res.ok) {
          setRun({ plan, completed, items, status: 'failed', error: data.error || 'The model could not process this text.' })
          return
        }
        const result = skimResultSchema(batch.length).parse(data)
        const highlights = result.highlights.map(({ id, category, explanation }, rank) => ({
          ...batch[id - 1]!, id: 'skim-' + completed + '-' + id, category, explanation,
          source: providers[provider].name + ' · ' + model, rank, position: id,
        })).sort((a, b) => a.position - b.position)
        items = [...items, ...highlights]
        completed++
        setRun({ plan, completed, items, status: completed === plan.batches.length ? 'complete' : 'running' })
      }
    } catch {
      if (!controller.signal.aborted) setRun({ plan, completed, items, status: 'failed', error: 'Could not read the AI response. Check your connection and model.' })
    } finally {
      if (pending.current === controller) pending.current = undefined
    }
  }

  function start(plan: SkimPlan) {
    setEnabled(skimCategories)
    setVisible(true)
    setActiveId(undefined)
    void process(plan, 0, [])
  }

  return {
    run, current, items, index, choose, start, stop, visible, setVisible, density, setDensity, opacity, setOpacity,
    step(direction: 1 | -1) {
      const item = items[index + direction]
      if (item) choose(item)
    },
    resume() { if (run && !pending.current) void process(run.plan, run.completed, run.items) },
    enabled, toggle(category: SkimCategory) {
      setEnabled(prev => prev.includes(category) ? prev.filter(c => c !== category) : [...prev, category])
    },
  }
}
