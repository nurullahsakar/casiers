// Couleur dominante d'une photo, calculée dans le téléphone (aucun service externe).
// Principe : on estime la couleur du fond à partir du bord de l'image, on garde
// les pixels qui s'en écartent (la pièce), et on vote pour une couleur nommée.
// C'est une aide : l'appli propose, la personne valide.

export function rgbToHsv(r, g, b) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : d / max, v: max / 255 };
}

export function classifyPixel(r, g, b) {
  const { h, s, v } = rgbToHsv(r, g, b);
  if (v < 0.2) return 'noir';
  if (s < 0.16 || (v < 0.35 && s < 0.3)) {
    if (v > 0.86) return 'blanc';
    if (v > 0.38) return 'gris';
    return 'noir';
  }
  if (h < 12 || h >= 340) return v < 0.42 ? 'marron' : 'rouge';
  if (h < 38) {
    if (v < 0.58) return 'marron';
    return s < 0.6 ? 'cuivre' : 'orange';
  }
  if (h < 52) return v < 0.86 ? 'laiton' : 'jaune'; // jaune assombri = laiton / doré
  if (h < 70) return 'jaune';
  if (h < 165) return 'vert';
  if (h < 255) return 'bleu';
  return 'violet';
}

/**
 * @param {Uint8ClampedArray|number[]} data RGBA
 * @returns {{id: string, share: number} | null}
 */
export function dominantColor(data, width, height) {
  if (!width || !height) return null;
  const border = Math.max(1, Math.round(Math.min(width, height) * 0.08));
  let br = 0, bg = 0, bb = 0, bn = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (x >= border && x < width - border && y >= border && y < height - border) continue;
      const i = (y * width + x) * 4;
      br += data[i]; bg += data[i + 1]; bb += data[i + 2]; bn++;
    }
  }
  br /= bn; bg /= bn; bb /= bn;

  const votes = {};
  let fg = 0;
  const tally = (onlyForeground) => {
    for (let y = border; y < height - border; y++) {
      for (let x = border; x < width - border; x++) {
        const i = (y * width + x) * 4;
        if (data[i + 3] < 128) continue;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (onlyForeground) {
          const dist = Math.hypot(r - br, g - bg, b - bb);
          if (dist < 48) continue;
        }
        const id = classifyPixel(r, g, b);
        votes[id] = (votes[id] || 0) + 1;
        fg++;
      }
    }
  };
  tally(true);
  const inner = (width - 2 * border) * (height - 2 * border);
  if (fg < inner * 0.03) {
    // Pièce trop proche du fond : on se rabat sur toute la zone centrale.
    for (const k of Object.keys(votes)) delete votes[k];
    fg = 0;
    tally(false);
  }
  if (!fg) return null;
  const [id, n] = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
  return { id, share: n / fg };
}
