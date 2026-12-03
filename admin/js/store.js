// Where sign-ins are kept: this browser tab only (default, forgotten when the tab closes), or this
// computer (localStorage) when the admin ticks "Remember on this computer".
const P = 'kurazAdmin.';
const SECRET = new Set(['ghToken', 'fbRefresh', 'fbEmail']);

export const store = {
  get remember() {
    return localStorage.getItem(P + 'remember') === '1';
  },
  set remember(on) {
    // Move the sign-ins to the chosen place.
    const from = on ? sessionStorage : localStorage;
    const to = on ? localStorage : sessionStorage;
    for (const k of SECRET) {
      const v = from.getItem(P + k);
      if (v !== null) to.setItem(P + k, v);
      from.removeItem(P + k);
    }
    on ? localStorage.setItem(P + 'remember', '1') : localStorage.removeItem(P + 'remember');
  },
  _where(key) {
    return SECRET.has(key) && !this.remember ? sessionStorage : localStorage;
  },
  get(key) {
    return this._where(key).getItem(P + key);
  },
  set(key, value) {
    value === null || value === undefined || value === '' ? this.remove(key) : this._where(key).setItem(P + key, value);
  },
  remove(key) {
    localStorage.removeItem(P + key);
    sessionStorage.removeItem(P + key);
  },
};
