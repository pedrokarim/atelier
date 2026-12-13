const boot = window.ATELIER_BOOT || {};
const pending = new Map();
const listeners = new Map();
const modules = new Map();
const widgets = new Map();
const failures = [];
// Modules désactivés dans Réglages : connus pour la liste, absents ailleurs.
const disabledIds = new Set(boot.disabled || []);
const dormantModules = new Map();
let nextRequest = 1;

/* --- Dialogue avec l'hôte --------------------------------------------- */

function request(target, method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = nextRequest++;
    pending.set(id, { resolve, reject });
    window.chrome.webview.postMessage(
      JSON.stringify({ kind: "request", id, target, method, params }));
  });
}

function resolve(id, ok, value) {
  const entry = pending.get(id);
  if (!entry) return;
  pending.delete(id);
  if (ok) entry.resolve(value);
  else entry.reject(new Error(value));
}

function on(event, handler) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(handler);
  return () => listeners.get(event).delete(handler);
}

function emit(event, payload) {
  for (const handler of listeners.get(event) || []) {
    try { handler(payload); } catch (error) { console.error(error); }
  }
}
