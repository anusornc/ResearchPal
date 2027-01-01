import AVFAudio
import WebKit

// Only the reader's local, top-level frame may use this bridge. No audio or
// document is written to disk. Progress uses UTF-16 ranges, never the spoken text.
@MainActor
final class MacSpeech: NSObject, AVSpeechSynthesizerDelegate {
    private lazy var engine: AVSpeechSynthesizer = {
        let engine = AVSpeechSynthesizer()
        engine.delegate = self
        return engine
    }()
    private struct Playback {
        let id: Int
        let utterance: AVSpeechUtterance
        let reply: ReaderReply
    }
    private var playing: Playback?
    private weak var reader: WKWebView?
    private var voices: [String: AVSpeechSynthesisVoice] = [:]

    private func installedVoices() -> [[String: Any]] {
        // Exclude novelty, personal, legacy robotic and third-party speech providers.
        let installed = AVSpeechSynthesisVoice.speechVoices().filter {
            $0.identifier.hasPrefix("com.apple.voice.") && $0.voiceTraits.rawValue == 0
        }.sorted {
            if $0.quality != $1.quality { return $0.quality.rawValue > $1.quality.rawValue }
            return $0.name.localizedStandardCompare($1.name) == .orderedAscending
        }
        let defaults = ["en-US", "th-TH"].compactMap { AVSpeechSynthesisVoice(language: $0)?.identifier }
        voices.removeAll()
        return installed.map { voice in
            voices[voice.identifier] = voice
            return ["voiceURI": voice.identifier, "name": voice.name, "lang": voice.language,
                    "quality": voice.quality == .premium ? "Premium" : voice.quality == .enhanced ? "Enhanced" : "Standard",
                    "default": defaults.contains(voice.identifier), "localService": true]
        }
    }

    func handle(_ body: Any, in webView: WKWebView, reply: @escaping ReaderReply) {
        guard let message = body as? [String: Any], let action = message["action"] as? String else {
            reply(nil, "Invalid speech command")
            return
        }
        if action == "voices" {
            reply(["voices": installedVoices()], nil)
            return
        }
        guard let id = message["id"] as? Int, id > 0 else { reply(nil, "Missing playback ID"); return }
        if action == "speak" {
            guard let text = message["text"] as? String, (1...600).contains(text.utf16.count),
                  let rate = message["rate"] as? Double, (0.5...2.0).contains(rate),
                  let key = message["voiceURI"] as? String, let voice = voices[key] else {
                reply(nil, "Invalid speech request")
                return
            }
            stop()
            reader = webView
            let utterance = AVSpeechUtterance(string: text)
            utterance.voice = voice
            // The system rate is a bounded scale, not a speed multiplier.
            utterance.rate = AVSpeechUtteranceDefaultSpeechRate + 0.2 * Float(log2(rate))
            #if SMOKE
            utterance.volume = 0
            #endif
            playing = Playback(id: id, utterance: utterance, reply: reply)
            engine.speak(utterance)
            return
        }
        guard id == playing?.id else { reply(nil, nil); return }
        switch action {
        case "pause": engine.pauseSpeaking(at: .immediate)
        case "resume": engine.continueSpeaking()
        case "cancel": stop()
        default: reply(nil, "Invalid speech command"); return
        }
        reply(nil, nil)
    }

    func stop() {
        guard let previous = playing else { return }
        playing = nil
        engine.stopSpeaking(at: .immediate)
        previous.reply(nil, nil)
    }

    private func finish(_ token: ObjectIdentifier, cancelled: Bool) {
        guard let current = playing, ObjectIdentifier(current.utterance) == token else { return }
        playing = nil
        current.reply(nil, cancelled ? "Speech interrupted" : nil)
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) {
        let token = ObjectIdentifier(utterance)
        Task { @MainActor in self.finish(token, cancelled: false) }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didCancel utterance: AVSpeechUtterance) {
        let token = ObjectIdentifier(utterance)
        Task { @MainActor in self.finish(token, cancelled: true) }
    }

    nonisolated func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, willSpeakRangeOfSpeechString range: NSRange,
                                      utterance: AVSpeechUtterance) {
        let token = ObjectIdentifier(utterance)
        Task { @MainActor in
            guard let current = self.playing, ObjectIdentifier(current.utterance) == token else { return }
            self.reader?.callAsyncJavaScript("""
                window.dispatchEvent(new CustomEvent('researchpal-speech-boundary', { detail: { id, offset, length } }))
                """, arguments: ["id": current.id, "offset": range.location, "length": range.length], in: nil, in: .page,
                completionHandler: nil)
        }
    }
}
