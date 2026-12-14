// Outils texte purs : normalisation sans accents, découpage des références,
// extraction de nombres (dimensions mesurées au pied à coulisse, etc.).

export function normalize(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

/** Référence compactée : on ignore espaces, tirets, points, barres. "6204-2RS" → "62042rs" */
export function compactRef(value) {
  return normalize(value).replace(/[\s\-_.\/\\]+/g, '');
}

export function tokens(value) {
  return normalize(value).split(/[^a-z0-9]+/).filter(Boolean);
}

/**
 * Le champ références est libre : une par ligne, ou séparées par virgule / point-virgule.
 * Une virgule entre deux chiffres est décimale (« Fil 1,2 », « 0,65 ») : elle ne sépare pas.
 */
export function splitRefs(text) {
  return String(text ?? '')
    .replace(/(\d),(?=\d)/g, '$1\uE000')
    .split(/[\n,;]+/)
    .map((s) => s.replace(/\uE000/g, ',').trim())
    .filter(Boolean);
}

/** "Ø52 x 20,5 mm" → [52, 20.5] */
export function numbersIn(value) {
  const s = String(value ?? '').replace(/(\d),(\d)/g, '$1.$2');
  return (s.match(/\d+(?:\.\d+)?/g) || []).map(Number);
}

/** Distance d'édition bornée (renvoie max+1 si dépassée) — pour les références usées ou mal lues. */
export function editDistance(a, b, max = 2) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

export function plural(n, one, many) {
  return `${n} ${Math.abs(n) > 1 ? many : one}`;
}
