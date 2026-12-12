// Photos : réduction dans le téléphone avant stockage (≈150 Ko par photo),
// vignette pour les listes, couleur dominante pour aider l'identification.

import { repo } from './repo.js';
import { dominantColor } from './core/color.js';
import { h, icon } from './ui.js';

const FULL = 1280;
const THUMB = 320;

async function decode(file) {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      /* on retombe sur <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function draw(source, max) {
  const w = source.width;
  const hgt = source.height;
  const scale = Math.min(1, max / Math.max(w, hgt));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(hgt * scale);
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const toBlob = (canvas, q) => new Promise((res) => canvas.toBlob(res, 'image/jpeg', q));

/** @returns {{full: Blob, thumb: Blob, color: {id, share}|null}} */
export async function processImage(file) {
  const source = await decode(file);
  const full = await toBlob(draw(source, FULL), 0.82);
  const thumbCanvas = draw(source, THUMB);
  const thumb = await toBlob(thumbCanvas, 0.75);
  const small = draw(thumbCanvas, 64);
  const { data, width, height } = small.getContext('2d').getImageData(0, 0, small.width, small.height);
  source.close?.();
  return { full, thumb, color: dominantColor(data, width, height) };
}

/* ---------- Affichage avec cache d'URL ---------- */
const urlCache = new Map();

export async function photoURL(id, kind = 'thumb') {
  const key = `${id}:${kind}`;
  if (urlCache.has(key)) return urlCache.get(key);
  const rec = await repo.getPhoto(id);
  if (!rec) return null;
  const url = URL.createObjectURL(rec[kind] || rec.full);
  urlCache.set(key, url);
  return url;
}

export function forgetPhoto(id) {
  for (const kind of ['thumb', 'full']) {
    const key = `${id}:${kind}`;
    if (urlCache.has(key)) URL.revokeObjectURL(urlCache.get(key));
    urlCache.delete(key);
  }
}

/** Vignette : photo si disponible, sinon un pictogramme. */
export function thumb(photoId, { size = 'md', alt = '', kind = 'thumb' } = {}) {
  const box = h('div', { class: ['thumb', `thumb-${size}`] });
  if (!photoId) {
    box.classList.add('thumb-empty');
    box.append(icon('box'));
    return box;
  }
  const img = h('img', { alt, loading: 'lazy', decoding: 'async' });
  box.append(img);
  photoURL(photoId, kind).then((url) => {
    if (url) img.src = url;
    else {
      box.classList.add('thumb-empty');
      box.replaceChildren(icon('box'));
    }
  });
  return box;
}

/** Visionneuse plein écran (pincer pour zoomer : géré par le navigateur). */
export async function openViewer(photoIds, start = 0) {
  let i = start;
  const img = h('img', { class: 'viewer-img', alt: '' });
  const counter = h('span', { class: 'viewer-count' });
  const dialog = h('dialog', { class: 'viewer' });
  const show = async () => {
    img.src = (await photoURL(photoIds[i], 'full')) || '';
    counter.textContent = photoIds.length > 1 ? `${i + 1} / ${photoIds.length}` : '';
  };
  const nav = (d) => {
    i = (i + d + photoIds.length) % photoIds.length;
    show();
  };
  dialog.append(
    img,
    h('div', { class: 'viewer-bar' },
      photoIds.length > 1 ? h('button', { class: 'icon-btn on-dark', type: 'button', 'aria-label': 'Photo précédente', onclick: () => nav(-1) }, icon('back')) : null,
      counter,
      photoIds.length > 1 ? h('button', { class: 'icon-btn on-dark', type: 'button', 'aria-label': 'Photo suivante', onclick: () => nav(1) }, icon('chevron')) : null,
      h('button', { class: 'icon-btn on-dark', type: 'button', 'aria-label': 'Fermer', onclick: () => dialog.close() }, icon('close'))
    )
  );
  let x0 = null;
  img.addEventListener('touchstart', (e) => (x0 = e.touches[0].clientX), { passive: true });
  img.addEventListener('touchend', (e) => {
    if (x0 == null || photoIds.length < 2) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 50) nav(dx < 0 ? 1 : -1);
    x0 = null;
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  await show();
}
