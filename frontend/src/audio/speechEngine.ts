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

const SUPER_MAP: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
};

/**
 * Convert mathematical notation into natural spoken English or Hindi so TTS
 * never swallows minus/plus signs or reads "superscript two" instead of "squared".
 * Leaves normal hyphenated prose words (e.g. "low-vision", "self-voicing") intact.
 */
export function normalizeMathForSpeech(raw: string, language: LanguageCode): string {
  const hi = language === 'hi';
  let s = raw;

  // 1) Unicode superscripts: x², b², x³, x⁴, etc.
  s = s.replace(/([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (match) => {
    const exp = [...match].map((ch) => SUPER_MAP[ch] ?? ch).join('');
    if (exp === '2') return hi ? ' वर्ग ' : ' squared ';
    if (exp === '3') return hi ? ' घन ' : ' cubed ';
    return hi ? ` की घात ${exp} ` : ` to the power of ${exp} `;
  });

  // 2) Caret exponents: x^2, x^3, x^4, x^n, x^(n+1)
  s = s.replace(/\^\(([^)]+)\)/g, (_m, exp: string) =>
    hi ? ` की घात ${exp} ` : ` to the power of ${exp} `
  );
  s = s.replace(/\^([0-9]+|[a-zA-Z])/g, (_m, exp: string) => {
    if (exp === '2') return hi ? ' वर्ग ' : ' squared ';
    if (exp === '3') return hi ? ' घन ' : ' cubed ';
    return hi ? ` की घात ${exp} ` : ` to the power of ${exp} `;
  });

  // 3) Math symbols that TTS engines often drop or garble
  s = s
    .replace(/±/g, hi ? ' प्लस या माइनस ' : ' plus or minus ')
    .replace(/−/g, hi ? ' माइनस ' : ' minus ')
    .replace(/≈/g, hi ? ' लगभग बराबर ' : ' approximately equals ')
    .replace(/≤/g, hi ? ' से कम या बराबर ' : ' less than or equal to ')
    .replace(/≥/g, hi ? ' से अधिक या बराबर ' : ' greater than or equal to ')
    .replace(/≠/g, hi ? ' बराबर नहीं ' : ' not equal to ')
    .replace(/×/g, hi ? ' गुणा ' : ' times ')
    .replace(/÷/g, hi ? ' भाग ' : ' divided by ')
    .replace(/√/g, hi ? ' वर्गमूल ' : ' square root of ')
    .replace(/Ω/g, hi ? ' ओम ' : ' ohms ')
    .replace(/∞/g, hi ? ' अनंत ' : ' infinity ')
    .replace(/=/g, hi ? ' बराबर ' : ' equals ')
    .replace(/\+/g, hi ? ' प्लस ' : ' plus ');

  // 4) ASCII minus ONLY in math contexts (spaced " - ", negative numbers "-4", or term subtraction "2x-4")
  // Preserve English hyphenated words like "low-vision", "self-voicing", "V-I", "X-Y".
  s = s.replace(/(\s)-(\s)/g, hi ? '$1माइनस$2' : '$1minus$2');
  s = s.replace(/(^|[\s(=,])-(\d)/g, hi ? '$1माइनस $2' : '$1minus $2');
  s = s.replace(/(\d|[a-zA-Z])-(\d)/g, (m, a: string, b: string) =>
    // Avoid breaking "Fig-1" style labels while catching "2x-4", "x-3", "5-2"
    a.length === 1 && (/\d/.test(a) || /[xyzabcn]/i.test(a))
      ? `${a}${hi ? ' माइनस ' : ' minus '}${b}`
      : m
  );
  s = s.replace(/(\d)-(\d*[a-zA-Z]\b)/g, hi ? '$1 माइनस $2' : '$1 minus $2');
  s = s.replace(/\b([xyzabcn])-(\d*[xyzabcn]\b)/gi, hi ? '$1 माइनस $2' : '$1 minus $2');

  return s.replace(/\s{2,}/g, ' ').trim();
}

const VOICE_CACHE_NAME = 'echostem-voice-v1';

async function getOfflineVoiceBlobUrl(cacheKey: string): Promise<string | null> {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    const cache = await window.caches.open(VOICE_CACHE_NAME);
    const reqUrl = `/__offline_voice__/${encodeURIComponent(cacheKey)}`;
    const match = await cache.match(reqUrl);
    if (!match) return null;
    const blob = await match.blob();
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

export async function cacheOfflineVoiceClipWithSize(text: string, language: LanguageCode, audioUrl: string, packId?: string): Promise<{ ok: boolean; bytes: number }> {
  if (typeof window === 'undefined' || !('caches' in window)) return { ok: false, bytes: 0 };
  try {
    const cleaned = normalizeMathForSpeech(text.trim(), language);
    if (!cleaned) return { ok: false, bytes: 0 };
    const res = await fetch(audioUrl);
    if (!res.ok) return { ok: false, bytes: 0 };
    let bytes = 0;
    try {
      bytes = (await res.clone().blob()).size;
    } catch {
      bytes = 0;
    }
    const cache = await window.caches.open(VOICE_CACHE_NAME);
    const clipKey = `${language}|${cleaned}`;
    const reqUrl = `/__offline_voice__/${encodeURIComponent(clipKey)}`;
    await cache.put(reqUrl, res);
    if (packId) {
      try {
        const raw = localStorage.getItem('echostem.voiceOwners');
        const owners: Record<string, string[]> = raw ? JSON.parse(raw) : {};
        const set = new Set(owners[clipKey] || []);
        set.add(packId);
        owners[clipKey] = [...set];
        localStorage.setItem('echostem.voiceOwners', JSON.stringify(owners));
      } catch {
        // ignore storage quota errors
      }
    }
    return { ok: true, bytes };
  } catch {
    return { ok: false, bytes: 0 };
  }
}

export async function cacheOfflineVoiceClip(text: string, language: LanguageCode, audioUrl: string, packId?: string): Promise<boolean> {
  const { ok } = await cacheOfflineVoiceClipWithSize(text, language, audioUrl, packId);
  return ok;
}

export async function deleteOfflineVoiceClipsForPack(packId: string): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  let removed = 0;
  try {
    const raw = localStorage.getItem('echostem.voiceOwners');
    const owners: Record<string, string[]> = raw ? JSON.parse(raw) : {};
    const cache = await window.caches.open(VOICE_CACHE_NAME);
    for (const [clipKey, pids] of Object.entries(owners)) {
      if (!pids.includes(packId)) continue;
      const next = pids.filter((id) => id !== packId);
      if (next.length === 0) {
        await cache.delete(`/__offline_voice__/${encodeURIComponent(clipKey)}`);
        delete owners[clipKey];
        removed++;
      } else {
        owners[clipKey] = next;
      }
    }
    localStorage.setItem('echostem.voiceOwners', JSON.stringify(owners));
  } catch {
    // ignore
  }
  return removed;
}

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
    const cleaned = normalizeMathForSpeech(text.trim(), language);
    if (!cleaned) return;

    if (this.preferNeuralTTS) {
      // 1) First check offline saved voice clip keyed by normalized text (#41)
      const offlineKey = `${language}|${cleaned}`;
      const offlineBlobUrl = await getOfflineVoiceBlobUrl(offlineKey);
      if (offlineBlobUrl) {
        try {
          const played = await this.playSpatialAudioUrl(offlineBlobUrl, normX, token);
          URL.revokeObjectURL(offlineBlobUrl);
          if (played || token !== this.speechToken) return;
        } catch {
          URL.revokeObjectURL(offlineBlobUrl);
        }
      }
      // 2) Otherwise fetch neural TTS from backend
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
      audio.playbackRate = this.playbackRate;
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
