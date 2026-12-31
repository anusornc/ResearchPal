package com.anusornc.researchpal;

import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

@CapacitorPlugin(name = "LocalSpeech")
public class LocalSpeechPlugin extends Plugin {
    private TextToSpeech engine;
    private final List<PluginCall> waiting = new ArrayList<>();
    private PluginCall active;
    private boolean ready;

    @PluginMethod
    public synchronized void voices(PluginCall call) {
        if (ready) {
            listVoices(call);
            return;
        }
        waiting.add(call);
        if (engine == null) engine = new TextToSpeech(getContext(), this::initialized);
    }

    private synchronized void initialized(int status) {
        if (engine == null) return;
        ready = status == TextToSpeech.SUCCESS;
        if (ready) {
            engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override public void onStart(String id) {}
                @Override public void onDone(String id) { finish(id, true); }
                @Override public void onError(String id) { finish(id, false); }
            });
        } else {
            engine.shutdown();
            engine = null;
        }
        for (PluginCall call : waiting) {
            if (ready) listVoices(call);
            else call.reject("Speech unavailable");
        }
        waiting.clear();
    }

    private boolean local(Voice voice) {
        return !voice.isNetworkConnectionRequired()
            && !voice.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED);
    }

    private void listVoices(PluginCall call) {
        JSArray result = new JSArray();
        Set<Voice> voices = engine.getVoices();
        if (voices != null) for (Voice voice : voices) {
            if (!local(voice)) continue;
            JSObject value = new JSObject();
            value.put("voiceURI", voice.getName());
            value.put("name", voice.getName());
            value.put("lang", voice.getLocale().toLanguageTag());
            value.put("default", voice.equals(engine.getDefaultVoice()));
            value.put("localService", true);
            result.put(value);
        }
        JSObject response = new JSObject();
        response.put("voices", result);
        call.resolve(response);
    }

    @PluginMethod
    public synchronized void speak(PluginCall call) {
        String text = call.getString("text", "");
        Set<Voice> voices = ready ? engine.getVoices() : null;
        if (voices != null && !text.isEmpty() && text.length() <= TextToSpeech.getMaxSpeechInputLength()) {
            for (Voice voice : voices) {
                if (!voice.getName().equals(call.getString("voiceURI")) || !local(voice)) continue;
                cancelActive();
                if (engine.setVoice(voice) != TextToSpeech.SUCCESS || !voice.equals(engine.getVoice())) break;
                engine.setSpeechRate(call.getFloat("rate", 1f));
                active = call;
                if (engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, call.getCallbackId()) != TextToSpeech.SUCCESS) {
                    finish(call.getCallbackId(), false);
                }
                return;
            }
        }
        call.reject("Local voice unavailable");
    }

    private synchronized void finish(String id, boolean success) {
        if (active == null || !active.getCallbackId().equals(id)) return;
        if (success) active.resolve();
        else active.reject("Speech stopped");
        active = null;
    }

    private void cancelActive() {
        if (active == null) return;
        finish(active.getCallbackId(), false);
        engine.stop();
    }

    @PluginMethod
    public synchronized void cancel(PluginCall call) {
        cancelActive();
        call.resolve();
    }

    @Override protected synchronized void handleOnDestroy() {
        cancelActive();
        if (engine != null) engine.shutdown();
        engine = null;
        ready = false;
        waiting.clear();
    }
}
