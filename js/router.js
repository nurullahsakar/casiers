// Routeur par ancre (#/chemin?param=valeur) : marche hors-ligne et sur tout hébergement statique.

const routes = [];
const stack = [];
let current = null;
let onRender = () => {};

export function route(pattern, view) {
  const keys = [];
  const re = new RegExp(
    '^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$'
  );
  routes.push({ re, keys, view, pattern });
}

export function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  return { path: path || '/', query: Object.fromEntries(new URLSearchParams(qs)) };
}

export function match(path) {
  for (const r of routes) {
    const m = path.match(r.re);
    if (m) {
      const params = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      return { ...r, params };
    }
  }
  return null;
}

export function canGoBack() {
  return stack.length > 1;
}

export function goBack(fallback = '#/') {
  if (canGoBack()) history.back();
  else location.hash = fallback;
}

export function navigate(hash, { replace = false } = {}) {
  if (replace) {
    history.replaceState(null, '', hash);
    stack[stack.length - 1] = location.hash;
    render();
  } else location.hash = hash;
}

export function setQuery(patch) {
  const { path, query } = parseHash();
  const q = { ...query, ...patch };
  for (const k of Object.keys(q)) if (q[k] === '' || q[k] == null) delete q[k];
  const qs = new URLSearchParams(q).toString();
  history.replaceState(null, '', `#${path}${qs ? '?' + qs : ''}`);
  if (stack.length) stack[stack.length - 1] = location.hash;
}

export async function render({ keepScroll = false } = {}) {
  const { path, query } = parseHash();
  const found = match(path) || match('/');
  const token = Symbol();
  current = token;
  const y = window.scrollY;
  const node = await found.view(found.params, query);
  if (current !== token) return; // une navigation plus récente a eu lieu
  onRender({ node, path, pattern: found.pattern, keepScroll, y });
}

export function start(renderer) {
  onRender = renderer;
  stack.push(location.hash);
  window.addEventListener('hashchange', () => {
    // Pile maison : sait si « Retour » peut revenir dans l'appli ou doit aller à l'accueil.
    if (stack.length > 1 && stack[stack.length - 2] === location.hash) stack.pop();
    else stack.push(location.hash);
    render();
  });
  render();
}

export const rerender = () => render({ keepScroll: true });
