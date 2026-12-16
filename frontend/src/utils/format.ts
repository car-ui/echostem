/** Convert the LaTeX subset used in NCERT STEM packs into readable plain notation. */
const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };

function convertFracs(s: string): string {
  const re = /\\frac\{([^{}]*)\}\{([^{}]*)\}/;
  let prev = '';
  while (prev !== s) {
    prev = s;
    s = s.replace(re, (_m, a, b) => `(${a})/(${b})`);
  }
  return s;
}

export function prettyLatex(latex: string): string {
  let s = convertFracs(latex);
  s = s.replace(/\\sqrt\{([^{}]*)\}/g, '√($1)');
  s = s.replace(/\\pm/g, '±').replace(/\\times/g, '×').replace(/\\cdot/g, '·');
  s = s.replace(/\^\{?(\d)\}?/g, (_m, d) => SUP[d] ?? `^${d}`);
  s = s.replace(/_\{([^{}]*)\}/g, '$1').replace(/_(\w)/g, '$1');
  s = s.replace(/[{}\\]/g, '').replace(/\s+/g, ' ').trim();
  return s;
}

/** Short label for crowded SVG: text before the first "(" or ":" or "—". */
export function shortLabel(label: string, max = 16): string {
  const head = label.split(/\s[(—:]|:\s|\(/)[0].trim() || label;
  return head.length > max ? head.slice(0, max - 1) + '…' : head;
}
