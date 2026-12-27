import { z } from 'zod'

export const providers = {
  openai: { name: 'OpenAI', model: 'gpt-5.4-mini', keys: 'https://platform.openai.com/api-keys' },
  anthropic: { name: 'Anthropic', model: 'claude-haiku-5-5', keys: 'https://console.anthropic.com/settings/keys' },
  gemini: { name: 'Google Gemini', model: 'gemini-3.1-flash-lite', keys: 'https://aistudio.google.com/apikey' },
  openrouter: { name: 'OpenRouter', model: 'openai/gpt-5-mini', keys: 'https://openrouter.ai/settings/keys' },
  thaillm: { name: 'ThaiLLM', model: 'pathumma-thaillm-qwen3-8b-think-3.0.0', keys: 'https://playground.thaillm.or.th/' },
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
