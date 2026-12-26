import type { LanguageCode } from '../types/stem';

export interface MathA11yResult {
  nemeth: string;
  clearspeak: string;
}

interface SreLike {
  setupEngine(options: Record<string, unknown>): Promise<void>;
  toSpeech(expr: string): string;
}

// Serialize SRE calls because speech-rule-engine maintains one global locale state
let queue: Promise<unknown> = Promise.resolve();
let srePromise: Promise<SreLike | null> | null = null;
const mathmapCache = new Map<string, string>();

// Load mathmaps locally from /sre-mathmaps/ (cached in memory + SW runtime cache)
// so Nemeth Braille and ClearSpeak work offline with zero CDN requests.
function localMathmapLoader(locale: string): Promise<string> {
  const cached = mathmapCache.get(locale);
  if (cached) return Promise.resolve(cached);
  return fetch(`/sre-mathmaps/${locale}.json`).then((res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status} loading mathmap ${locale}`);
    return res.text().then((txt) => {
      mathmapCache.set(locale, txt);
      return txt;
    });
  });
}

async function loadSre(): Promise<SreLike | null> {
  if (!srePromise) {
    srePromise = import('speech-rule-engine')
      .then((mod) => {
        const candidate = (mod as unknown as { default?: SreLike } & SreLike);
        const engine = typeof candidate.setupEngine === 'function' ? candidate : candidate.default;
        return engine && typeof engine.toSpeech === 'function' ? engine : null;
      })
      .catch(() => null);
  }
  return srePromise;
}

/**
 * Lazily generate Nemeth Braille and ClearSpeak speech (EN / HI) directly
 * from a rendered MathML string using MathJax's speech-rule-engine.
 * Keeping SRE dynamically imported preserves the fast initial bundle size.
 */
export function generateMathA11y(
  mathml: string,
  language: LanguageCode
): Promise<MathA11yResult | null> {
  const task = queue.then(async (): Promise<MathA11yResult | null> => {
    const sre = await loadSre();
    if (!sre || !mathml.trim()) return null;
    try {
      await sre.setupEngine({
        domain: 'clearspeak',
        locale: language === 'hi' ? 'hi' : 'en',
        modality: 'speech',
        mode: 'http',
        custom: localMathmapLoader,
      });
      const clearspeak = sre.toSpeech(mathml).trim();

      await sre.setupEngine({
        domain: 'default',
        locale: 'nemeth',
        modality: 'braille',
        mode: 'http',
        custom: localMathmapLoader,
      });
      const nemeth = sre.toSpeech(mathml).trim();

      return clearspeak || nemeth ? { nemeth, clearspeak } : null;
    } catch (err) {
      console.warn('SRE mathA11y unavailable:', err);
      return null;
    }
  });
  queue = task.catch(() => {});
  return task;
}
