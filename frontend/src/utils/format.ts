/** Convert the LaTeX subset used in the packs into readable linear notation. */
const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };

function readGroup(s: string, i: number): [string, number] | null {
  if (s[i] !== '{') return null;
  let depth = 0;
  for (let j = i; j < s.length; j++) {
    if (s[j] === '{') depth++;
    else if (s[j] === '}') {
      depth--;
      if (depth === 0) return [s.slice(i + 1, j), j + 1];
    }
  }
  return null;
}

function transform(s: string): string {
  let out = '';
  let i = 0;
  while (i < s.length) {
    if (s.startsWith('\\frac', i)) {
      const a = readGroup(s, i + 5);
      const b = a && readGroup(s, a[1]);
      if (a && b) {
        const num = transform(a[0]);
        const den = transform(b[0]);
        out += `${/^[\w.]+$/.test(num) ? num : `(${num})`}/${/^[\w.]+$/.test(den) ? den : `(${den})`}`;
        i = b[1];
        continue;
      }
    }
    if (s.startsWith('\\sqrt', i)) {
      const a = readGroup(s, i + 5);
      if (a) {
        out += `√(${transform(a[0])})`;
        i = a[1];
        continue;
      }
    }
    out += s[i];
    i++;
  }
  return out;
}

export function prettyLatex(latex: string): string {
  let s = transform(latex);
  s = s.replace(/\\pm/g, '±').replace(/\\times/g, '×').replace(/\\cdot/g, '·');
  s = s.replace(/\^\{?(\d+)\}?/g, (_m, d: string) => [...d].map((c) => SUP[c] ?? c).join(''));
  s = s.replace(/_\{([^{}]*)\}/g, '$1').replace(/_(\w)/g, '$1');
  s = s.replace(/\s*\*\s*/g, '').replace(/[{}\\]/g, '').replace(/\s+/g, ' ').trim();
  return s.replace(/(^|[\s(=])-(?=\w)/g, '$1−');
}

/** Short label for crowded SVG: text before the first "(" or ":" or "—". */
export function shortLabel(label: string, max = 22): string {
  const head = label.split(/\s[(—:]|:\s|\(/)[0].trim() || label;
  return head.length > max ? head.slice(0, max - 1) + '…' : head;
}

/** Hindi chrome for catalogue strings such as "NCERT Class 10" / "Chapter 11". */
export function localizeCatalogue(text: string, lang: 'en' | 'hi'): string {
  if (lang !== 'hi') return text;
  return text.replace('Class', 'कक्षा').replace('Chapter', 'अध्याय');
}
