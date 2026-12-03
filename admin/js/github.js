// Talks to the GitHub repo behind the book list: catalog.json, the PDFs, app releases and change history.
// Writes use the admin's own token (fine-grained, "Contents: Read and write" on the books repo).
import { catalogText } from './catalog.js';

const API = 'https://api.github.com';

export class GitHubError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.status = status;
  }
}

/** Base64 of a File or Blob, without holding a second copy as a JS string while converting. */
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).slice(String(r.result).indexOf(',') + 1));
    r.onerror = () => reject(new GitHubError('Could not read the file from this computer.'));
    r.readAsDataURL(file);
  });
}

const utf8ToBase64 = (text) => {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const base64ToUtf8 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, '')), (c) => c.charCodeAt(0)));

export class BookRepo {
  /** [where] is parseCatalogUrl()'s result; [token] may be empty for read-only use of a public repo. */
  constructor(where, token) {
    Object.assign(this, where);
    this.token = token || '';
  }

  get name() {
    return `${this.owner}/${this.repo}`;
  }

  _headers(extra = {}) {
    return {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      ...extra,
    };
  }

  _explain(status, body) {
    const msg = body && typeof body.message === 'string' ? body.message : '';
    switch (status) {
      case 0:
        return new GitHubError('Could not reach GitHub. Check the internet connection and try again.');
      case 401:
        return new GitHubError('GitHub did not accept the token. It may be mistyped or expired.', 401);
      case 403:
        return new GitHubError(
          /rate limit/i.test(msg)
            ? 'GitHub is limiting requests for a while. Connect a token (it allows many more), or wait an hour.'
            : `This token is not allowed to do that on ${this.name}${msg ? ` (${msg})` : ''}.`,
          403,
        );
      case 404:
        return new GitHubError(`Not found on GitHub. Check that the token has access to ${this.name}.`, 404);
      case 409:
      case 422:
        return new GitHubError(
          /sha/i.test(msg) || status === 409
            ? 'The book list changed on GitHub while saving. Try again.'
            : `GitHub refused the change (${msg || status}).`,
          status,
        );
      default:
        return new GitHubError(`GitHub refused the change (${status}${msg ? `: ${msg}` : ''}).`, status);
    }
  }

  async _req(method, path, body, { raw = false } = {}) {
    let res;
    try {
      res = await fetch(path.startsWith('http') ? path : API + path, {
        method,
        headers: this._headers(body ? { 'Content-Type': 'application/json' } : {}),
        body: body ? JSON.stringify(body) : undefined,
        cache: 'no-store',
      });
    } catch {
      throw this._explain(0);
    }
    if (res.status === 204) return null;
    const data = raw ? await res.text() : await res.json().catch(() => null);
    if (!res.ok) throw this._explain(res.status, raw ? null : data);
    return data;
  }

  _contents(path) {
    return `/repos/${this.owner}/${this.repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
  }

  /** Who the token belongs to and whether it can change the repo. */
  async checkAccess() {
    const r = await this._req('GET', `/repos/${this.owner}/${this.repo}`);
    if (r.permissions && r.permissions.push !== true)
      throw new GitHubError(`This token can read ${this.name} but not change it. Give it "Contents: Read and write".`, 403);
    return r;
  }

  /** The live catalog straight from the repo (not the few-minutes-old copy phones download), with its version id. */
  async readCatalog(ref) {
    const r = await this._req('GET', `${this._contents(this.path)}?ref=${encodeURIComponent(ref || this.branch)}`);
    let json;
    try {
      json = JSON.parse(base64ToUtf8(r.content));
    } catch {
      throw new GitHubError('catalog.json on GitHub is not valid JSON.');
    }
    if (!json || !Array.isArray(json.books)) throw new GitHubError('catalog.json on GitHub has an unexpected format.');
    return { catalog: json, sha: r.sha };
  }

  /** Reads the catalog, lets [edit] change it, and saves it; retries once if someone else saved meanwhile. */
  async editCatalog(message, edit) {
    for (let attempt = 0; ; attempt++) {
      const { catalog, sha } = await this.readCatalog();
      edit(catalog);
      try {
        await this._req('PUT', this._contents(this.path), {
          message,
          content: utf8ToBase64(catalogText(catalog)),
          sha,
          branch: this.branch,
        });
        return catalog;
      } catch (e) {
        if (attempt === 0 && (e.status === 409 || e.status === 422)) continue;
        throw e;
      }
    }
  }

  /** Version id of a file, or null when it doesn't exist. */
  async sha(path) {
    try {
      // The file tree lists every file's id without downloading the file (a PDF can be 90 MB).
      const files = await this.tree(true);
      return files.get(path)?.sha ?? null;
    } catch (e) {
      if (e.status === 404) return null;
      throw e;
    }
  }

  /** Every file in the branch: path → { size, sha }. Cached briefly, since checks call it often. */
  async tree(fresh = false) {
    if (!fresh && this._tree && Date.now() - this._treeAt < 30000) return this._tree;
    const r = await this._req('GET', `/repos/${this.owner}/${this.repo}/git/trees/${encodeURIComponent(this.branch)}?recursive=1`);
    const m = new Map();
    for (const t of r.tree || []) if (t.type === 'blob') m.set(t.path, { size: t.size, sha: t.sha });
    this._tree = m;
    this._treeAt = Date.now();
    return m;
  }

  /** Uploads (or replaces) a file. [onProgress] gets 0–1 while it sends. */
  async putFile(path, file, message, { sha, onProgress } = {}) {
    const content = await fileToBase64(file);
    const body = JSON.stringify({ message, content, branch: this.branch, ...(sha ? { sha } : {}) });
    await new Promise((resolve, reject) => {
      // XMLHttpRequest, because fetch can't report upload progress.
      const x = new XMLHttpRequest();
      x.open('PUT', API + this._contents(path));
      for (const [k, v] of Object.entries(this._headers({ 'Content-Type': 'application/json' }))) x.setRequestHeader(k, v);
      x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
      x.onload = () => {
        let data = null;
        try {
          data = JSON.parse(x.responseText);
        } catch {}
        if (x.status >= 200 && x.status < 300) resolve(data);
        else reject(this._explain(x.status, data));
      };
      x.onerror = () => reject(this._explain(0));
      x.send(body);
    });
    this._tree = null;
  }

  async deleteFile(path, message) {
    const sha = await this.sha(path);
    if (!sha) return;
    await this._req('DELETE', this._contents(path), { message, sha, branch: this.branch });
    this._tree = null;
  }

  /** Public link to a file in the repo, as phones download it. */
  rawUrl(path) {
    return `https://raw.githubusercontent.com/${this.owner}/${this.repo}/${this.branch}/${path.split('/').map(encodeURIComponent).join('/')}`;
  }

  // ---- History of the book list ----

  /** Recent changes to catalog.json, newest first. */
  async catalogHistory(perPage = 30) {
    const list = await this._req(
      'GET',
      `/repos/${this.owner}/${this.repo}/commits?path=${encodeURIComponent(this.path)}&sha=${encodeURIComponent(this.branch)}&per_page=${perPage}`,
    );
    return list.map((c) => ({
      sha: c.sha,
      message: c.commit.message.split('\n')[0],
      date: new Date(c.commit.author?.date || c.commit.committer?.date),
      author: c.author?.login || c.commit.author?.name || '',
      url: c.html_url,
    }));
  }

  // ---- App releases (tags "app-v1.2.0" with APKs; the app offers the newest one) ----

  async releases() {
    const list = await this._req('GET', `/repos/${this.owner}/${this.repo}/releases?per_page=50`);
    return list.filter((r) => typeof r.tag_name === 'string' && r.tag_name.startsWith('app-v'));
  }

  updateRelease(id, fields) {
    return this._req('PATCH', `/repos/${this.owner}/${this.repo}/releases/${id}`, fields);
  }

  async deleteRelease(release) {
    await this._req('DELETE', `/repos/${this.owner}/${this.repo}/releases/${release.id}`);
    // Remove the tag too, so the version number can be published again.
    try {
      await this._req('DELETE', `/repos/${this.owner}/${this.repo}/git/refs/tags/${encodeURIComponent(release.tag_name)}`);
    } catch {}
  }
}
