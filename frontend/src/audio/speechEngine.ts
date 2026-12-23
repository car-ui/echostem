/**
 * EchoSTEM Bilingual Speech & Voice Input Engine
 * - Plays studio-grade neural Hindi/Indian English audio via backend edge-tts
 * - Routes spoken voice through Web Audio StereoPannerNode so voice matches spatial X position
 * - Gracefully falls back to browser Web Speech API when offline
 * - Provides Push-to-Talk Bilingual STT (en-IN / hi-IN)
 */

import { requestNeuralTTS } from '../api/client';
import type { LanguageCode } from '../types/stem';
import { spatialAudio } from './spatialAudioEngine';

class BilingualSpeechEngine {
  private currentAudio: HTMLAudioElement | null = null;
  private speechToken = 0;
  private urlCache = new Map<string, string>();
  public preferNeuralTTS = true;
  public enabled = true;
  public playbackRate = 1.0;

  private edgeRateString(): string {
    const pct = Math.round((this.playbackRate - 1.0) * 100);
    return `${pct >= 0 ? '+' : ''}${pct}%`;
  }

  public stop(): void {
    this.speechToken++;
    if (this.currentAudio) {
      this.currentAudio.pause();
      this.currentAudio.currentTime = 0;
      this.currentAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  public async speak(text: string, language: LanguageCode, normX = 0.5): Promise<void> {
    this.stop();
    if (!this.enabled) return;
    const token = ++this.speechToken;
    const cleaned = text.trim();
    if (!cleaned) return;

    if (this.preferNeuralTTS) {
      try {
        const edgeRate = this.edgeRateString();
        const cacheKey = `${language}|${edgeRate}|${cleaned}`;
        let audioUrl = this.urlCache.get(cacheKey);
        if (!audioUrl) {
          const resp = await requestNeuralTTS(cleaned, language, edgeRate);
          if (token !== this.speechToken) return;
          if (resp.audio_url) {
            audioUrl = resp.audio_url;
            if (this.urlCache.size >= 100) {
              const firstKey = this.urlCache.keys().next().value;
              if (firstKey) this.urlCache.delete(firstKey);
            }
            this.urlCache.set(cacheKey, audioUrl);
          }
        }
        if (audioUrl) {
          const played = await this.playSpatialAudioUrl(audioUrl, normX, token);
          if (played || token !== this.speechToken) return;
        }
      } catch {
        // Offline or neural TTS unavailable -> seamlessly use browser speechSynthesis
      }
    }

    if (token !== this.speechToken) return;
    await this.speakWithBrowserSynthesis(cleaned, language, token);
  }

  private async playSpatialAudioUrl(url: string, normX: number, token: number): Promise<boolean> {
    return new Promise((resolve) => {
      if (token !== this.speechToken) {
        resolve(false);
        return;
      }
      const audio = new Audio(url);
      audio.crossOrigin = 'anonymous';
      this.currentAudio = audio;

      try {
        const ctx = spatialAudio.ensureContext();
        const source = ctx.createMediaElementSource(audio);
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(spatialAudio.xToPan(normX), ctx.currentTime);
        source.connect(panner);
        panner.connect(ctx.destination);
      } catch {
        // Fallback to direct element playback if Web Audio routing blocked
      }

      audio.onended = () => resolve(true);
      audio.onerror = () => resolve(false);
      audio.play().catch(() => resolve(false));
    });
  }

  private speakWithBrowserSynthesis(text: string, language: LanguageCode, token: number): Promise<void> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return Promise.resolve();
    return new Promise((resolve) => {
      if (token !== this.speechToken) {
        resolve();
        return;
      }
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
      utter.rate = this.playbackRate;

      const voices = window.speechSynthesis.getVoices();
      const targetPrefix = language === 'hi' ? 'hi' : 'en-IN';
      const match =
        voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix.toLowerCase())) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(language));
      if (match) utter.voice = match;

      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      utter.onend = done;
      utter.onerror = done;
      // Safety fallback in case browser speechSynthesis stalls without firing onend
      window.setTimeout(done, Math.max(4000, text.length * 95));
      window.speechSynthesis.speak(utter);
    });
  }

  /**
   * Capture a spoken doubt via browser Web Speech API in Hindi (hi-IN) or Indian English (en-IN).
   */
  public listenOnce(
    language: LanguageCode,
    onResult: (transcript: string) => void,
    onError: (msg: string) => void,
    onEnd?: () => void
  ): () => void {
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance }).webkitSpeechRecognition;

    if (!SpeechRec) {
      onError(
        language === 'hi'
          ? 'इस ब्राउज़र में वॉइस इनपुट उपलब्ध नहीं है — कृपया प्रश्न टाइप करें।'
          : 'Voice input is not supported in this browser — please type your question below.'
      );
      onEnd?.();
      return () => {};
    }

    this.stop();
    const recognition = new SpeechRec();
    recognition.lang = language === 'hi' ? 'hi-IN' : 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        onResult(transcript);
      }
    };
    recognition.onerror = (event: { error?: string }) => {
      onError(`Voice capture error: ${event.error || 'microphone permission needed'}`);
    };
    recognition.onend = () => {
      onEnd?.();
    };

    try {
      recognition.start();
    } catch {
      onError('Could not start microphone.');
      onEnd?.();
    }

    return () => {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    };
  }
}

interface SpeechRecognitionEventLike {
  results?: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const speechEngine = new BilingualSpeechEngine();
