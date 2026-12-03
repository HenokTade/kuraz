// The device list in Firestore (project FIREBASE_PROJECT), over Firebase's REST API like the app does
// (app/lib/data/devices.dart). Only ADMIN_EMAIL, signed in with its password, may read or change it
// (firebase/firestore.rules).
import { FIREBASE_API_KEY, FIREBASE_PROJECT } from './config.js';
import { store } from './store.js';

const DOCS = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT}/databases/(default)/documents`;

export class FirebaseError extends Error {}

function explain(status, body) {
  const raw = body?.error?.message ?? (typeof body?.error === 'string' ? body.error : '');
  const code = String(raw).split(/[ :]/)[0];
  switch (code) {
    case 'INVALID_LOGIN_CREDENTIALS':
    case 'INVALID_PASSWORD':
    case 'EMAIL_NOT_FOUND':
      return new FirebaseError('Wrong email or password.');
    case 'TOO_MANY_ATTEMPTS_TRY_LATER':
      return new FirebaseError('Too many tries. Wait a few minutes and try again.');
    case 'USER_DISABLED':
      return new FirebaseError('This account is disabled in Firebase.');
    case 'OPERATION_NOT_ALLOWED':
    case 'CONFIGURATION_NOT_FOUND':
      return new FirebaseError('Email/password sign-in is turned off in the Firebase console (Authentication → Sign-in method).');
  }
  if (status === 0) return new FirebaseError('Could not reach Firebase. Check the internet connection.');
  if (status === 401 || status === 403)
    return new FirebaseError('Firebase refused this. Only the admin account can see devices; sign in again.');
  return new FirebaseError(`Firebase answered "${raw || status}". Try again.`);
}

async function call(url, { method = 'GET', body, token, form = false } = {}) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json' } : {}),
      },
      body: body ? (form ? new URLSearchParams(body) : JSON.stringify(body)) : undefined,
    });
  } catch {
    throw explain(0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw explain(res.status, data);
  return data;
}

/** The admin's Firebase sign-in: keeps the long-lived refresh token and renews the hourly one itself. */
class Session {
  #idToken = null;
  #expires = 0;

  get email() {
    return store.get('fbEmail');
  }
  get active() {
    return !!store.get('fbRefresh');
  }

  #keep(d) {
    store.set('fbRefresh', d.refreshToken ?? d.refresh_token);
    if (d.email) store.set('fbEmail', d.email);
    this.#idToken = d.idToken ?? d.id_token;
    this.#expires = Date.now() + ((Number(d.expiresIn ?? d.expires_in) || 3600) - 120) * 1000;
  }

  async signIn(email, password) {
    const d = await call(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${FIREBASE_API_KEY}`, {
      method: 'POST',
      body: { email: email.trim(), password, returnSecureToken: true },
    });
    this.#keep(d);
  }

  signOut() {
    store.remove('fbRefresh');
    store.remove('fbEmail');
    this.#idToken = null;
  }

  async token() {
    if (this.#idToken && Date.now() < this.#expires) return this.#idToken;
    const refresh = store.get('fbRefresh');
    if (!refresh) throw new FirebaseError('Sign in to see devices.');
    try {
      const d = await call(`https://securetoken.googleapis.com/v1/token?key=${FIREBASE_API_KEY}`, {
        method: 'POST',
        form: true,
        body: { grant_type: 'refresh_token', refresh_token: refresh },
      });
      this.#keep(d);
    } catch (e) {
      this.signOut();
      throw new FirebaseError('Signed out. Sign in again to see devices.');
    }
    return this.#idToken;
  }
}

export const session = new Session();

const value = (v) =>
  v === null || v === undefined
    ? { nullValue: null }
    : typeof v === 'boolean'
      ? { booleanValue: v }
      : Number.isInteger(v)
        ? { integerValue: String(v) }
        : v instanceof Date
          ? { timestampValue: v.toISOString() }
          : { stringValue: String(v) };

/** One device, as the app reports it. */
export function fromDoc(doc) {
  const f = doc.fields || {};
  const s = (k) => f[k]?.stringValue ?? '';
  const i = (k) => (f[k]?.integerValue !== undefined ? Number(f[k].integerValue) : null);
  const t = (k) => (f[k]?.timestampValue ? new Date(f[k].timestampValue) : null);
  const id = doc.name.split('/').pop();
  return {
    id,
    code: deviceCode(id),
    name: s('name'),
    note: s('note'),
    blocked: f.blocked?.booleanValue === true,
    platform: s('platform'),
    model: s('model'),
    os: s('os'),
    appVersion: s('appVersion'),
    grade: i('grade'),
    opens: i('opens') ?? 0,
    firstSeen: t('firstSeen'),
    lastSeen: t('lastSeen'),
  };
}

/** The short code a blocked phone shows, so a student can tell the admin which device it is. */
export function deviceCode(id) {
  const c = id.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return c.length < 6 ? c : `${c.slice(0, 3)}-${c.slice(3, 6)}`;
}

export async function listDevices() {
  const out = [];
  let page = null;
  do {
    const q = new URLSearchParams({ pageSize: '300', orderBy: 'lastSeen desc' });
    if (page) q.set('pageToken', page);
    const r = await call(`${DOCS}/devices?${q}`, { token: await session.token() });
    for (const d of r.documents || []) out.push(fromDoc(d));
    page = r.nextPageToken || null;
  } while (page);
  return out;
}

/** Sets the fields only the admin may change: name, note, blocked. */
export async function saveDevice(id, { name, note, blocked }) {
  const fields = { name: name.trim(), note: note.trim(), blocked };
  const q = new URLSearchParams({ 'currentDocument.exists': 'true' });
  for (const k of Object.keys(fields)) q.append('updateMask.fieldPaths', k);
  await call(`${DOCS}/devices/${encodeURIComponent(id)}?${q}`, {
    method: 'PATCH',
    token: await session.token(),
    body: { fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, value(v)])) },
  });
}

/** Removes a device from the list (it adds itself again the next time the app opens). */
export async function removeDevice(id) {
  await call(`${DOCS}/devices/${encodeURIComponent(id)}`, { method: 'DELETE', token: await session.token() });
}
