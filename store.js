// Storage layer.
// - Local: IndexedDB in this browser (also used as an offline cache when cloud is on).
// - Cloud: Supabase table `year_state` (one JSON row per person) + private bucket `media`.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const cloud = !!(SUPABASE_URL && SUPABASE_ANON_KEY);

/* ---------------- local IndexedDB (with in-memory fallback) ---------------- */
const DB_NAME = 'year-log';
let dbp;
const mem = { kv: new Map(), media: new Map() };
let useMem = false;
try { if (!self.indexedDB) useMem = true; } catch { useMem = true; }

function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('kv');
        req.result.createObjectStore('media');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      setTimeout(() => reject(new Error('indexedDB timeout')), 2000);
    });
  }
  return dbp;
}

async function tx(store, mode, fn) {
  if (!useMem) { try { await db(); } catch { useMem = true; } }
  if (useMem) {
    const m = mem[store];
    return fn({ get: (k) => ({ result: m.get(k) }), put: (v, k) => ({ result: m.set(k, v) }), delete: (k) => ({ result: m.delete(k) }) }).result;
  }
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const r = fn(t.objectStore(store));
    t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
    t.onerror = () => reject(t.error);
  });
}

const lget = (store, k) => tx(store, 'readonly', (s) => s.get(k));
const lput = (store, k, v) => tx(store, 'readwrite', (s) => s.put(v, k));
const ldel = (store, k) => tx(store, 'readwrite', (s) => s.delete(k));

async function lAllMedia() {
  if (!useMem) { try { await db(); } catch { useMem = true; } }
  if (useMem) return [...mem.media.entries()];
  const d = await db();
  return new Promise((resolve, reject) => {
    const out = [];
    const req = d.transaction('media').objectStore('media').openCursor();
    req.onsuccess = () => { const c = req.result; if (c) { out.push([c.key, c.value]); c.continue(); } else resolve(out); };
    req.onerror = () => reject(req.error);
  });
}

/* ---------------- Supabase ---------------- */
let sb = null;
let uid = null;
async function client() {
  if (!sb) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm');
    sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } });
  }
  return sb;
}

export async function currentUser() {
  if (!cloud) return null;
  const c = await client();
  const { data } = await c.auth.getSession();
  uid = data.session?.user?.id || null;
  return data.session?.user || null;
}

export async function signIn(email, password) {
  const c = await client();
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  uid = data.user.id;
  return data.user;
}

export async function signUp(email, password) {
  const c = await client();
  const { data, error } = await c.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw error;
  if (data.session) uid = data.user.id;
  return { needsConfirm: !data.session };
}

export async function signOut() {
  const c = await client();
  await c.auth.signOut();
  uid = null;
}

/* ---------------- state ---------------- */
let remoteStamp = null;   // updated_at of the version we last loaded or saved
let pending = false;      // a local change not yet saved to the cloud
let saveTimer;
let lastState;
const listeners = { status: () => {}, remote: () => {} };
export function on(evt, fn) { listeners[evt] = fn; }

export async function loadState() {
  const cached = await lget('kv', 'state');
  if (!cloud) return cached;
  try {
    const c = await client();
    const { data, error } = await c.from('year_state').select('data, updated_at').eq('user_id', uid).maybeSingle();
    if (error) throw error;
    if (data) {
      remoteStamp = data.updated_at;
      await lput('kv', 'state', data.data);
      return data.data;
    }
    return cached; // first sign-in: nothing in the cloud yet
  } catch (e) {
    listeners.status('offline');
    return cached;
  }
}

async function pushNow() {
  if (!cloud || !lastState || !uid) return;
  try {
    listeners.status('saving');
    const c = await client();
    const stamp = new Date().toISOString();
    const { error } = await c.from('year_state').upsert({ user_id: uid, data: lastState, updated_at: stamp });
    if (error) throw error;
    remoteStamp = stamp;
    pending = false;
    listeners.status('saved');
  } catch (e) {
    pending = true;
    listeners.status('offline');
  }
}

export function saveState(state) {
  lastState = state;
  lput('kv', 'state', state);
  if (!cloud) return;
  pending = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(pushNow, 700);
}

export async function saveStateNow(state) {
  lastState = state;
  await lput('kv', 'state', state);
  if (cloud) { clearTimeout(saveTimer); await pushNow(); }
}

// When the app comes back to the foreground, pick up changes made on another device.
async function checkRemote() {
  if (!cloud || !uid) return;
  if (pending) { await pushNow(); return; }
  try {
    const c = await client();
    const { data } = await c.from('year_state').select('data, updated_at').eq('user_id', uid).maybeSingle();
    if (data && data.updated_at !== remoteStamp && !pending) {
      remoteStamp = data.updated_at;
      await lput('kv', 'state', data.data);
      listeners.remote(data.data);
    }
  } catch { /* stay on local copy */ }
}
if (cloud) {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkRemote(); });
  window.addEventListener('online', () => pending && pushNow());
  window.addEventListener('pagehide', () => pending && pushNow());
}

/* ---------------- media ---------------- */
const urlCache = new Map();
const path = (id) => `${uid}/${id}`;

export async function putMedia(blob) {
  const id = 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  await lput('media', id, blob);
  if (cloud) {
    const c = await client();
    const { error } = await c.storage.from('media').upload(path(id), blob, { contentType: blob.type || 'application/octet-stream', upsert: true });
    if (error) { await ldel('media', id); throw error; }
  }
  return id;
}

export async function putMediaWithId(id, blob) {
  await lput('media', id, blob);
  if (cloud) {
    const c = await client();
    await c.storage.from('media').upload(path(id), blob, { contentType: blob.type || 'application/octet-stream', upsert: true });
  }
}

export async function getMediaBlob(id) {
  let blob = await lget('media', id);
  if (!blob && cloud) {
    const c = await client();
    const { data } = await c.storage.from('media').download(path(id));
    if (data) { blob = data; lput('media', id, blob); }
  }
  return blob || null;
}

export async function getMediaURL(id) {
  if (urlCache.has(id)) return urlCache.get(id);
  const blob = await getMediaBlob(id);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urlCache.set(id, url);
  return url;
}

export async function deleteMedia(id) {
  if (!id) return;
  if (urlCache.has(id)) URL.revokeObjectURL(urlCache.get(id));
  urlCache.delete(id);
  await ldel('media', id);
  if (cloud) { try { const c = await client(); await c.storage.from('media').remove([path(id)]); } catch { /* ignore */ } }
}

// ids: every media id the state refers to (so cloud-only files are included)
export async function allMedia(ids) {
  if (!cloud || !ids) return lAllMedia();
  const out = [];
  for (const id of ids) { const b = await getMediaBlob(id); if (b) out.push([id, b]); }
  return out;
}

export async function mediaUsage() {
  if (!cloud) return (await lAllMedia()).reduce((n, [, b]) => n + (b?.size || 0), 0);
  try {
    const c = await client();
    const { data } = await c.storage.from('media').list(uid, { limit: 1000 });
    return (data || []).reduce((n, f) => n + (f.metadata?.size || 0), 0);
  } catch { return 0; }
}
