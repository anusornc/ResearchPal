// Only the macOS host installs this handler. Send state and file types, never
// document contents, paths, settings or credentials.
type State = 'ready' | 'paper' | 'empty' | 'pdf' | 'json'
interface Host {
  webkit?: { messageHandlers?: { reader?: { postMessage(value: State): void } } }
}

export function notifyDesktop(state: State) {
  if (typeof window !== 'undefined') (window as Host).webkit?.messageHandlers?.reader?.postMessage(state)
}

export function desktopCommands(commands: Partial<Record<'find' | 'library' | 'settings' | 'open', () => void>>) {
  const listeners = Object.entries(commands).map(([name, action]) => {
    const event = 'researchpal-' + name
    const run = () => {
      if (name === 'open' || !document.querySelector('dialog[open]')) action()
    }
    window.addEventListener(event, run)
    return () => window.removeEventListener(event, run)
  })
  return () => listeners.forEach(remove => remove())
}
