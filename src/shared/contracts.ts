import { z } from 'zod'

export const providers = {
  openai: { name: 'OpenAI', model: 'gpt-5.4-mini', keys: 'https://platform.openai.com/api-keys' },
  anthropic: { name: 'Anthropic', model: 'claude-haiku-5-5', keys: 'https://console.anthropic.com/settings/keys' },
  gemini: { name: 'Google Gemini', model: 'gemini-3.1-flash-lite', keys: 'https://aistudio.google.com/apikey' },
  openrouter: { name: 'OpenRouter', model: 'openai/gpt-5-mini', keys: 'https://openrouter.ai/settings/keys' },
  thaillm: { name: 'ThaiLLM', model: 'pathumma-thaillm-qwen3-8b-think-3.0.0', keys: 'https://playground.thaillm.or.th/' },
  agnes: { name: 'Agnes AI', model: 'agnes-3.0-flash', keys: 'https://platform.agnes-ai.com/' },
} as const

export type Provider = keyof typeof providers
export const providerIds = Object.keys(providers) as Provider[]
export const languages = ['English', 'Thai', 'Same as passage', 'Chinese', 'French', 'German', 'Japanese', 'Korean', 'Portuguese', 'Spanish'] as const
export const maxPassage = 6000
export const maxQuestion = 800
export const modelId = z.string().trim().min(1).max(160).regex(/^[\w.-]+(?:[/:][\w.+-]+)*$/)
export const validKey = z.string().trim().min(1).max(1024).regex(/^[!-~]+$/)
export const requestSchema = z.strictObject({
  provider: z.enum(providerIds),
  model: modelId,
  language: z.enum(languages),
  passage: z.string().trim().min(1).max(maxPassage),
  question: z.string().trim().min(1).max(maxQuestion).optional(),
})
export type ExplainRequest = z.infer<typeof requestSchema>
export type Preferences = Pick<ExplainRequest, 'provider' | 'model' | 'language'> & { auto: boolean }
export type Settings = Preferences & { key: string }

// The client keeps the PDF bytes and positions. The model can refer only to
// numbered sentences in this request, never supply replacement source text.
export const maxSkimChars = 8400
export const maxSkimSentences = 100
export const maxSkimHighlights = 6
export const skimRequestSchema = requestSchema.omit({ passage: true, question: true }).extend({
  sentences: z.array(z.strictObject({
    page: z.number().int().positive(),
    text: z.string().trim().min(1).max(900),
  })).min(1).max(maxSkimSentences).refine(rows => rows.reduce((n, row) => n + row.text.length, 0) <= maxSkimChars),
})
export type SkimRequest = z.infer<typeof skimRequestSchema>
export const skimCategories = ['goal', 'method', 'result'] as const
export type SkimCategory = typeof skimCategories[number]
export function skimResultSchema(count: number) {
  return z.strictObject({
    highlights: z.array(z.strictObject({
      id: z.number().int().min(1).max(count),
      category: z.enum(skimCategories),
      explanation: z.string().trim().min(1).max(1200),
    })).max(maxSkimHighlights).refine(items => new Set(items.map(i => i.id)).size === items.length),
  })
}
