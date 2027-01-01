export type LocalVoice = Pick<SpeechSynthesisVoice, 'voiceURI' | 'name' | 'lang' | 'default' | 'localService'> & {
  quality?: 'Standard' | 'Enhanced' | 'Premium'
}

export interface LocalSpeech {
  voices(): Promise<{ voices: LocalVoice[] }>
  speak(options: { voiceURI: string, rate: number, text: string }): Promise<void>
  cancel(): Promise<void>
}

export let androidSpeech: LocalSpeech | undefined
export function installSpeech(engine: LocalSpeech) {
  androidSpeech = engine
}
