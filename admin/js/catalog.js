// The book list (catalog.json) rules, the same ones the app follows (app/lib/data/admin.dart, models.dart).
// No browser or network code here, so it can be tested on its own (admin/test/catalog.test.mjs).
import { SUBJECTS, OTHER_SUBJECT } from './config.js';

export const subjectOf = (code) => SUBJECTS[code] ?? OTHER_SUBJECT;
export const bookTitle = (e) => e.title || subjectOf(e.subject).name;
export const bookTitleAm = (e) => e.titleAm || subjectOf(e.subject).am;

/** OWNER/REPO/BRANCH and the catalog's path inside the repo, from a raw.githubusercontent.com address. */
export function parseCatalogUrl(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return null;
  }
  const s = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (u.host !== 'raw.githubusercontent.com' || s.length < 4) return null;
  const path = s.slice(3).join('/');
  const i = path.lastIndexOf('/');
  return { owner: s[0], repo: s[1], branch: s[2], path, dir: i < 0 ? '' : path.slice(0, i + 1) };
}

/** Repo path of an entry's PDF, or null when it is hosted somewhere else (an absolute link). */
export function pdfPath(entry, dir) {
  const raw = entry.pdfUrl;
  if (typeof raw !== 'string' || !raw) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return null;
  const path = raw.split('?')[0].split('#')[0];
  return dir + path.split('/').map((p) => decodeURIComponent(p)).join('/');
}

/** The catalog's link to a repo file: each part encoded, plus ?v=REV after a re-upload so no one gets a cached copy. */
export const relUrl = (relPath, rev = 0) =>
  relPath.split('/').map(encodeURIComponent).join('/') + (rev > 0 ? `?v=${rev}` : '');

/** File name part from a title, without characters that break paths or links. */
export const safeFileBase = (name) => name.replace(/[\\/:*?"<>|#%]/g, ' ').replace(/\s+/g, ' ').trim() || 'book';

/** g{grade}-{subject}, numbered when taken (as the app does). */
export function newId(books, grade, subject) {
  const ids = new Set(books.map((b) => b.id));
  let id = `g${grade}-${subject}`;
  for (let n = 2; ids.has(id); n++) id = `g${grade}-${subject}-${n}`;
  return id;
}

/** Repo path for a new book's PDF: grade N/<Amharic title>.pdf, numbered when the name is taken. */
export function newPdfPath(dir, grade, base, taken) {
  let rel = `grade ${grade}/${base}.pdf`;
  for (let n = 2; taken.has(dir + rel); n++) rel = `grade ${grade}/${base} ${n}.pdf`;
  return rel;
}

/** Puts an entry after the last book of its grade (or of a lower grade), keeping the list grouped by grade. */
export function insertByGrade(books, entry) {
  let at = -1;
  books.forEach((b, i) => {
    if ((b.grade ?? 0) <= entry.grade) at = i;
  });
  books.splice(at + 1, 0, entry);
  return books;
}

export function grades(books) {
  const m = new Map();
  for (const b of books) {
    if (!m.has(b.grade)) m.set(b.grade, []);
    m.get(b.grade).push(b);
  }
  return [...m.entries()].sort((a, b) => a[0] - b[0]);
}

/**
 * Problems with the book list. With [files] (repo path → size, from the repo's file tree) it also finds
 * books whose PDF is missing and PDFs no book uses.
 * Each problem: { level: 'error' | 'warning', id?, path?, message }.
 */
export function check(catalog, dir, files = null) {
  const out = [];
  const books = Array.isArray(catalog?.books) ? catalog.books : null;
  if (!books) return [{ level: 'error', message: 'catalog.json has no "books" list, so the app shows no books.' }];
  const seen = new Set();
  const used = new Set();
  for (const b of books) {
    const name = b && b.id ? `${b.id} (${bookTitle(b)}, Grade ${b.grade})` : 'A book';
    if (!b || typeof b.id !== 'string' || !b.id) {
      out.push({ level: 'error', message: 'A book has no id; the app skips it.' });
      continue;
    }
    if (seen.has(b.id)) out.push({ level: 'error', id: b.id, message: `${name}: the id is used twice; the app shows only one.` });
    seen.add(b.id);
    if (typeof b.grade !== 'number') out.push({ level: 'error', id: b.id, message: `${name}: no grade number; the app skips it.` });
    if (b.subject && !SUBJECTS[b.subject] && b.subject !== 'gen')
      out.push({ level: 'warning', id: b.id, message: `${name}: unknown subject "${b.subject}" (shown as a plain book).` });
    if (b.subject === 'gen' && (!b.title || !b.titleAm))
      out.push({ level: 'warning', id: b.id, message: `${name}: "Other subject" books need an English and an Amharic title.` });
    if (!b.pdfUrl) {
      out.push({ level: 'error', id: b.id, message: `${name}: no PDF link, so it can't be downloaded.` });
      continue;
    }
    if (!(b.pages > 0)) out.push({ level: 'warning', id: b.id, message: `${name}: page count missing.` });
    if (!(b.sizeBytes > 0)) out.push({ level: 'warning', id: b.id, message: `${name}: file size missing (phones can't show it before downloading).` });
    const path = pdfPath(b, dir);
    if (path && files) {
      used.add(path);
      if (!files.has(path)) out.push({ level: 'error', id: b.id, path, message: `${name}: the PDF "${path}" is not in the repo; downloads fail.` });
      else if (b.sizeBytes > 0 && files.get(path) !== b.sizeBytes)
        out.push({ level: 'warning', id: b.id, path, message: `${name}: the size in the list (${mb(b.sizeBytes)}) differs from the file (${mb(files.get(path))}).` });
    }
  }
  if (files) {
    for (const [path, size] of files) {
      if (path.toLowerCase().endsWith('.pdf') && path.startsWith(dir) && !used.has(path))
        out.push({ level: 'warning', path, message: `"${path}" (${mb(size)}) is in the repo but no book uses it.` });
    }
  }
  return out;
}

/** What changed between two book lists: { added, removed, changed } as arrays of books. */
export function diff(before, after) {
  const a = new Map((before ?? []).map((b) => [b.id, b]));
  const z = new Map((after ?? []).map((b) => [b.id, b]));
  const added = [...z.values()].filter((b) => !a.has(b.id));
  const removed = [...a.values()].filter((b) => !z.has(b.id));
  const changed = [...z.values()].filter((b) => a.has(b.id) && JSON.stringify(a.get(b.id)) !== JSON.stringify(b));
  return { added, removed, changed };
}

export const mb = (bytes) => `${((bytes || 0) / 1048576).toFixed(1)} MB`;

/** catalog.json text as the app and prepare_books.py write it (2-space indent, trailing newline). */
export const catalogText = (catalog) => JSON.stringify(catalog, null, 2) + '\n';
