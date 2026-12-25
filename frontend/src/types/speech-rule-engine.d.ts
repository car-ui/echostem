declare module 'speech-rule-engine' {
  export function setupEngine(options: Record<string, unknown>): Promise<void>;
  export function toSpeech(expr: string): string;
}
