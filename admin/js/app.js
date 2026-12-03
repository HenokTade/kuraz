// Kuraz admin website: books, devices, app releases and the history of the book list.
import { ADMIN_EMAIL, DEFAULT_CATALOG_URL, LANGUAGES, SUBJECTS } from './config.js';
import * as C from './catalog.js';
import { BookRepo } from './github.js';
import * as FB from './firebase.js';
import { inspectPdf } from './pdf.js';
import { store } from './store.js';
import { ago, confirmDialog, dialog, download, fmtDate, fmtDateTime, h, plural, progress, toast } from './ui.js';

const STUDENT_SITE = 'https://henoktade.github.io/kuraz/';

// ---------------------------------------------------------------- state

const S = {
  repo: null,
  login: null, // GitHub user the token belongs to
  catalog: null,
  problems: null, // last health check
  devices: null,
};

function where() {
  return C.parseCatalogUrl(store.get('catalogUrl') || DEFAULT_CATALOG_URL);
}
function repo() {
  if (!S.repo) {
    const w = where();
    if (!w) throw new Error('The catalog address in Settings is not a raw.githubusercontent.com link.');
    S.repo = new BookRepo(w, store.get('ghToken'));
  }
  return S.repo;
}
/** A new or removed token: same repo and book list, different permission to change them. */
function setToken(t) {
  store.set('ghToken', t);
  if (S.repo) S.repo.token = t || '';
}
function resetRepo() {
  S.repo = null;
  S.catalog = null;
  S.problems = null;
}
const canWrite = () => !!store.get('ghToken');

async function loadCatalog(fresh = false) {
  if (!S.catalog || fresh) S.catalog = (await repo().readCatalog()).catalog;
  return S.catalog;
}

/** Runs [fn] behind a progress dialog; shows its error. Returns true when it worked. */
async function busy(message, fn, done) {
  const p = progress(message);
  try {
    await fn(p);
    p.close();
    if (done) toast(done);
    return true;
  } catch (e) {
    p.close();
    toast(e.message || String(e), true);
    return false;
  }
}

/** Asks for a GitHub token when an action needs one. */
async function needGitHub() {
  if (canWrite()) return true;
  return (await connectGitHub()) === true;
}

// ---------------------------------------------------------------- router

const pages = { dashboard, books, devices, releases, history, settings };

let routeGen = 0;

async function route() {
  const gen = ++routeGen; // a slow page must not replace one the admin has since switched to
  const name = (location.hash.match(/^#\/(\w+)/) || [])[1] || 'dashboard';
  const page = pages[name] ? name : 'dashboard';
  document.querySelectorAll('.side a').forEach((a) => a.classList.toggle('on', a.dataset.page === page));
  const main = document.getElementById('main');
  main.replaceChildren(h('div.page', h('div.loading', h('span.spin'), ' Loading…')));
  try {
    const el = await pages[page]();
    if (gen === routeGen) main.replaceChildren(el);
  } catch (e) {
    if (gen !== routeGen) return;
    main.replaceChildren(
      h('div.page', h('div.card.stack', h('h2', 'Could not load this page'), h('p.error', e.message || String(e)),
        h('div.row', h('button', { onclick: route }, 'Try again'), h('a.btn.ghost', { href: '#/settings' }, 'Settings')))),
    );
  }
  renderWho();
}

function renderWho() {
  const who = document.getElementById('who');
  who.replaceChildren(
    h('div', h('span.dot' + (canWrite() ? '.on' : '')), ' GitHub: ', canWrite() ? S.login || 'connected' : 'not connected'),
    h('div', h('span.dot' + (FB.session.active ? '.on' : '')), ' Devices: ', FB.session.active ? 'signed in' : 'signed out'),
  );
}

const header = (title, sub, ...actions) => h('div.head', h('div', h('h1', title), sub ? h('p.muted', sub) : null), h('div.row', actions));

// ---------------------------------------------------------------- dashboard

async function dashboard() {
  const cat = await loadCatalog(true);
  const books = cat.books;
  const total = books.reduce((s, b) => s + (b.sizeBytes || 0), 0);
  const grades = C.grades(books);
  const el = h('div.page',
    header('Dashboard', 'Everything students see comes from here: the book list, app updates and which devices may use Kuraz.',
      h('a.btn.ghost', { href: STUDENT_SITE, target: '_blank', rel: 'noopener' }, 'Open student website ↗')),
  );
  const healthCard = h('div.card.stat', h('div.l', 'Health check'), h('div.n', '…'), h('p.muted.small', 'Checking books against the files in the repo…'));
  const devCard = h('div.card.stat', h('div.l', 'Devices'), h('div.n', '…'));
  const relCard = h('div.card.stat', h('div.l', 'App version'), h('div.n', '…'));
  el.append(
    h('div.grid',
      h('a.card.stat', { href: '#/books' }, h('div.l', 'Books'), h('div.n', books.length),
        h('p.muted.small', `${plural(grades.length, 'grade')} · ${C.mb(total)} of PDFs`)),
      healthCard, devCard, relCard),
  );
  const recent = h('div.card', h('h2', 'Recent changes to the book list'), h('div.loading', h('span.spin')));
  el.append(h('div', { style: 'margin-top:14px' }, recent));

  // These fill in as they arrive.
  repo().tree(true)
    .then((t) => {
      S.problems = C.check(cat, repo().dir, new Map([...t].map(([p, f]) => [p, f.size])));
      const errors = S.problems.filter((p) => p.level === 'error').length;
      healthCard.replaceChildren(h('div.l', 'Health check'),
        h('div.n', S.problems.length ? plural(S.problems.length, 'problem') : 'All good'),
        h('p.small', errors ? h('span.pill.bad', plural(errors, 'error')) : h('span.pill.ok', 'Every book downloads'), ' ',
          S.problems.length ? h('a', { href: '#/books' }, 'See them') : null));
    })
    .catch((e) => healthCard.replaceChildren(h('div.l', 'Health check'), h('p.error.small', e.message)));

  if (FB.session.active) {
    FB.listDevices()
      .then((list) => {
        S.devices = list;
        const week = list.filter((d) => d.lastSeen && Date.now() - d.lastSeen < 7 * 864e5).length;
        const blocked = list.filter((d) => d.blocked).length;
        devCard.replaceChildren(h('div.l', 'Devices'), h('div.n', list.length),
          h('p.muted.small', `${week} used this week · `, blocked ? h('span.pill.bad', `${blocked} blocked`) : '0 blocked', ' ', h('a', { href: '#/devices' }, 'Manage')));
      })
      .catch((e) => devCard.replaceChildren(h('div.l', 'Devices'), h('p.error.small', e.message)));
  } else {
    devCard.replaceChildren(h('div.l', 'Devices'), h('p.muted.small', 'Sign in to see who uses Kuraz.'), h('a.btn.small', { href: '#/devices', style: 'margin-top:8px' }, 'Sign in'));
  }

  repo().releases()
    .then((list) => {
      const live = list.filter((r) => !r.draft && !r.prerelease).sort((a, b) => cmpVer(b.tag_name.slice(5), a.tag_name.slice(5)));
      const downloads = list.reduce((s, r) => s + r.assets.reduce((t, a) => t + a.download_count, 0), 0);
      relCard.replaceChildren(h('div.l', 'App version offered to phones'), h('div.n', live[0] ? live[0].tag_name.slice(5) : '—'),
        h('p.muted.small', live[0] ? `Published ${fmtDate(new Date(live[0].published_at))} · ${downloads} downloads in all · ` : 'No release yet · ',
          h('a', { href: '#/releases' }, 'Releases')));
    })
    .catch((e) => relCard.replaceChildren(h('div.l', 'App version'), h('p.error.small', e.message)));

  repo().catalogHistory(5)
    .then((list) => recent.replaceChildren(h('h2', 'Recent changes to the book list'),
      list.length
        ? h('ul.plain', list.map((c) => h('li.row', h('span', c.message), h('span.spacer'), h('span.muted.small', `${c.author} · ${ago(c.date)}`))))
        : h('p.muted', 'No changes yet.'),
      h('a.small', { href: '#/history' }, 'All changes')))
    .catch((e) => recent.replaceChildren(h('h2', 'Recent changes'), h('p.error.small', e.message)));
  return el;
}

// ---------------------------------------------------------------- books

let bookFilter = { q: '', grade: '' };

async function books() {
  const cat = await loadCatalog();
  const dir = repo().dir;
  const el = h('div.page');
  const draw = () => {
    const q = bookFilter.q.trim().toLowerCase();
    const shown = cat.books.filter(
      (b) =>
        (!bookFilter.grade || String(b.grade) === bookFilter.grade) &&
        (!q || [b.id, C.bookTitle(b), C.bookTitleAm(b), `grade ${b.grade}`].some((s) => String(s).toLowerCase().includes(q))),
    );
    const grades = C.grades(shown);
    list.replaceChildren(
      ...(grades.length ? grades.map(([g, bs]) => gradeCard(g, bs, dir)) : [h('div.empty', cat.books.length ? 'No books match.' : 'No books yet. Add a grade to start.')]),
    );
  };
  const search = h('input', { type: 'search', placeholder: 'Search books', value: bookFilter.q, 'aria-label': 'Search books',
    oninput: (e) => ((bookFilter.q = e.target.value), draw()) });
  const gradeSel = h('select', { 'aria-label': 'Grade', onchange: (e) => ((bookFilter.grade = e.target.value), draw()) },
    h('option', { value: '' }, 'All grades'),
    C.grades(cat.books).map(([g]) => h('option', { value: String(g), selected: String(g) === bookFilter.grade }, `Grade ${g}`)));
  const list = h('div');
  const health = h('div');
  el.append(
    header('Books', `${plural(cat.books.length, 'book')} in ${plural(C.grades(cat.books).length, 'grade')}. Changes reach phones when their book list refreshes (GitHub may take up to 5 minutes).`,
      h('button.amber', { onclick: addGrade }, '+ Add grade'),
      h('button.ghost', { onclick: () => runCheck(health) }, 'Check books'),
      h('button.ghost', { onclick: () => download(`catalog-${new Date().toISOString().slice(0, 10)}.json`, C.catalogText(cat)) }, 'Download backup'),
      h('button.ghost', { onclick: async () => (await loadCatalog(true), route()) }, 'Refresh')),
    health,
    h('div.row', { style: 'margin-bottom:14px' }, search, gradeSel),
    list,
  );
  if (S.problems) showProblems(health, S.problems);
  draw();
  return el;
}

function gradeCard(g, bs, dir) {
  const size = bs.reduce((s, b) => s + (b.sizeBytes || 0), 0);
  return h('div.card', { style: 'margin-bottom:14px' },
    h('div.row', { style: 'margin-bottom:8px' },
      h('h2', `Grade ${g}`), h('span.muted.small', `${plural(bs.length, 'book')} · ${C.mb(size)}`), h('span.spacer'),
      h('button.small', { onclick: () => bookForm({ grade: g }) }, '+ Add book'),
      h('button.small.danger', { onclick: () => deleteGrade(g) }, 'Delete grade')),
    h('div.scroll', h('table.table',
      h('thead', h('tr', h('th', 'Book'), h('th', 'Subject'), h('th', 'Language'), h('th.num', 'Pages'), h('th.num', 'Size'), h('th', 'Updated'), h('th.acts', ''))),
      h('tbody', bs.map((b) => {
        const s = C.subjectOf(b.subject);
        const path = C.pdfPath(b, dir);
        return h('tr',
          h('td', h('div.title', h('span.cover.am', { style: `background:${s.color}` }, s.glyph),
            h('div', h('b', C.bookTitle(b)), h('span.am.muted.small', C.bookTitleAm(b)), h('div.muted.small', b.id)))),
          h('td', SUBJECTS[b.subject] ? s.name : h('span.pill', 'Other')),
          h('td', LANGUAGES[b.language] || b.language || '—'),
          h('td.num', b.pages || '—'),
          h('td.num', b.sizeBytes ? C.mb(b.sizeBytes) : '—'),
          h('td', b.rev ? h('span.pill.warn', `New PDF ×${b.rev}`) : h('span.muted.small', 'Original')),
          h('td.acts',
            path ? h('a.btn.ghost.small', { href: repo().rawUrl(path), target: '_blank', rel: 'noopener', title: 'Open the PDF' }, 'Open') : null, ' ',
            h('button.ghost.small', { onclick: () => bookForm({ book: b }) }, 'Edit'), ' ',
            h('button.ghost.small', { onclick: () => bookForm({ book: b, newPdf: true }) }, 'New PDF'), ' ',
            h('button.danger.small', { onclick: () => deleteBook(b) }, 'Delete')));
      })))));
}

async function runCheck(box) {
  box.replaceChildren(h('div.card', h('span.spin'), ' Checking every book against the files in the repo…'));
  try {
    const cat = await loadCatalog(true);
    const t = await repo().tree(true);
    S.problems = C.check(cat, repo().dir, new Map([...t].map(([p, f]) => [p, f.size])));
    showProblems(box, S.problems);
  } catch (e) {
    box.replaceChildren(h('div.card', h('p.error', e.message)));
  }
}

function showProblems(box, problems) {
  if (!problems.length) {
    box.replaceChildren(h('div.card', { style: 'margin-bottom:14px' }, h('span.pill.ok', 'All good'), ' Every book has its PDF and complete details.'));
    return;
  }
  const byId = new Map(S.catalog.books.map((b) => [b.id, b]));
  box.replaceChildren(h('div.card', { style: 'margin-bottom:14px' },
    h('h2', { style: 'margin-bottom:8px' }, plural(problems.length, 'problem'), ' found'),
    h('ul.plain', problems.map((p) => {
      const b = p.id ? byId.get(p.id) : null;
      let fix = null;
      if (b && /not in the repo|no PDF link/.test(p.message)) fix = h('button.small', { onclick: () => bookForm({ book: b, newPdf: true }) }, 'Upload PDF');
      else if (b && /size in the list/.test(p.message)) fix = h('button.small.ghost', { onclick: () => fixSize(b, p.path) }, 'Use the file’s size');
      else if (b && /page count/.test(p.message)) fix = h('button.small.ghost', { onclick: () => bookForm({ book: b }) }, 'Edit');
      else if (!b && p.path && /no book uses it/.test(p.message))
        fix = h('span', h('button.small.ghost', { onclick: () => bookFromFile(p.path) }, 'Add as a book'), ' ',
          h('button.small.danger', { onclick: () => deleteOrphan(p.path) }, 'Delete file'));
      return h('li.row', h('span.pill' + (p.level === 'error' ? '.bad' : '.warn'), p.level), h('span', { style: 'flex:1;min-width:240px' }, p.message), fix);
    }))));
}

/** Add or edit a book. { grade } for a new one, { book } to edit, { book, newPdf } to upload a new PDF for it. */
async function bookForm({ grade, book, newPdf = false, path: existingPath }) {
  if (!(await needGitHub())) return;
  const editing = !!book;
  const r = await dialog((close) => {
    let file = null;
    let pages = book?.pages || 0;
    const subj = h('select', { name: 'subject' },
      Object.entries(SUBJECTS).map(([k, s]) => h('option', { value: k, selected: k === (book?.subject ?? 'gez') }, `${s.name} · ${s.am}`)),
      h('option', { value: 'gen', selected: book && !SUBJECTS[book.subject] }, 'Other subject (give it titles)'));
    const gradeIn = h('input', { type: 'number', min: 1, max: 99, required: true, value: String(book?.grade ?? grade ?? 1) });
    const title = h('input', { value: book?.title || '', placeholder: '' });
    const titleAm = h('input.am', { value: book?.titleAm || '' });
    const lang = h('select', Object.entries(LANGUAGES).map(([k, v]) => h('option', { value: k, selected: k === (book?.language ?? 'am') }, v)));
    const pagesIn = h('input', { type: 'number', min: 0, value: String(pages || '') });
    const err = h('p.error.small');
    const hints = () => {
      const s = C.subjectOf(subj.value);
      const other = subj.value === 'gen';
      title.placeholder = other ? 'Required' : s.name;
      titleAm.placeholder = other ? 'Required' : s.am;
      title.required = titleAm.required = other;
    };
    subj.addEventListener('change', hints);
    hints();
    const fileInput = h('input', { type: 'file', accept: 'application/pdf,.pdf', hidden: true });
    const drop = h('div.drop', { tabindex: 0, role: 'button' }, editing && !newPdf ? 'Optional: drop a new PDF here to replace the current one' : 'Drop the PDF here, or click to choose');
    const pick = async (f) => {
      err.textContent = '';
      drop.replaceChildren(h('span.spin'), ` Reading ${f.name}…`);
      try {
        const info = await inspectPdf(f);
        file = f;
        if (info.pages) pagesIn.value = String(info.pages);
        drop.classList.add('has');
        drop.replaceChildren(h('b', f.name), h('div.muted.small', `${C.mb(f.size)}${info.pages ? ` · ${plural(info.pages, 'page')}` : ' · page count unknown, enter it below'}`));
      } catch (e) {
        file = null;
        drop.classList.remove('has');
        drop.replaceChildren('Drop the PDF here, or click to choose');
        err.textContent = e.message;
      }
    };
    fileInput.addEventListener('change', () => fileInput.files[0] && pick(fileInput.files[0]));
    drop.addEventListener('click', () => fileInput.click());
    drop.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), fileInput.click()));
    drop.addEventListener('dragover', (e) => (e.preventDefault(), drop.classList.add('over')));
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', (e) => {
      e.preventDefault();
      drop.classList.remove('over');
      const f = e.dataTransfer.files[0];
      if (f) pick(f);
    });
    const submit = (e) => {
      e.preventDefault();
      const g = Number(gradeIn.value);
      if (!(g >= 1)) return (err.textContent = 'Enter a grade number.');
      if (subj.value === 'gen' && (!title.value.trim() || !titleAm.value.trim())) return (err.textContent = 'Give the book an English and an Amharic title.');
      if ((!editing || newPdf) && !file) return (err.textContent = 'Choose the PDF.');
      close({ grade: g, subject: subj.value, title: title.value.trim(), titleAm: titleAm.value.trim(), language: lang.value, pages: Number(pagesIn.value) || 0, file });
    };
    const field = (label, input, extra) => h('label.f', h('span', label), input, extra);
    return h('form', { onsubmit: submit },
      h('h2', newPdf ? `New PDF for ${C.bookTitle(book)}, Grade ${book.grade}` : editing ? `Edit ${C.bookTitle(book)}` : 'Add a book'),
      h('div.stack',
        newPdf ? h('p.note', 'Phones that saved the old PDF are offered the new one. Notes and bookmarks stay.') : null,
        newPdf ? null : h('div.grid', { style: 'grid-template-columns:110px 1fr' }, field('Grade', gradeIn), field('Subject', subj)),
        newPdf ? null : h('div.grid', { style: 'grid-template-columns:1fr 1fr' }, field('English title', title), field('Amharic title', titleAm)),
        newPdf ? null : field('Language of the pages (for Scan text)', lang),
        drop, fileInput,
        field('Pages', pagesIn),
        err),
      h('div.row.end', { style: 'margin-top:18px' },
        h('button.ghost', { type: 'button', onclick: () => close() }, 'Cancel'),
        h('button.amber', { type: 'submit' }, newPdf ? 'Upload new PDF' : editing ? 'Save' : 'Upload for everyone')));
  });
  if (!r) return;
  if (!editing) await addBook(r, existingPath);
  else await saveBook(book, r, newPdf);
  route();
}

async function addBook(f, existingPath) {
  const R = repo();
  const meta = C.subjectOf(f.subject);
  const label = `Grade ${f.grade} ${f.title || meta.name}`;
  await busy('Uploading PDF…', async (p) => {
    let rel;
    if (existingPath) {
      rel = existingPath.slice(R.dir.length); // a PDF already in the repo
    } else {
      const taken = new Set((await R.tree(true)).keys());
      rel = C.newPdfPath(R.dir, f.grade, C.safeFileBase(f.titleAm || meta.am), taken);
      await R.putFile(R.dir + rel, f.file, `Add ${label}`, { onProgress: (x) => p.set(`Uploading PDF… ${Math.round(x * 100)}%`, x) });
    }
    p.set('Updating the book list…');
    S.catalog = await R.editCatalog(`Add ${label} to catalog`, (cat) => {
      const entry = {
        id: C.newId(cat.books, f.grade, f.subject),
        grade: f.grade,
        subject: f.subject,
        ...(f.title ? { title: f.title } : {}),
        ...(f.titleAm ? { titleAm: f.titleAm } : {}),
        language: f.language,
        pdfUrl: C.relUrl(rel),
        pages: f.pages,
        sizeBytes: f.file ? f.file.size : f.size,
      };
      C.insertByGrade(cat.books, entry);
    });
    S.problems = null;
  }, `Added to Grade ${f.grade}. Students see it when their book list refreshes.`);
}

async function saveBook(book, f, newPdf) {
  const R = repo();
  const label = `Grade ${book.grade} ${C.bookTitle(book)}`;
  await busy(f.file ? 'Uploading PDF…' : 'Saving…', async (p) => {
    let path = null;
    if (f.file) {
      path = C.pdfPath(book, R.dir) ?? R.dir + `grade ${book.grade}/${C.safeFileBase(C.bookTitleAm(book))}.pdf`;
      const sha = (await R.tree(true)).get(path)?.sha;
      await R.putFile(path, f.file, `Replace PDF of ${label}`, { sha, onProgress: (x) => p.set(`Uploading PDF… ${Math.round(x * 100)}%`, x) });
      p.set('Updating the book list…');
    }
    S.catalog = await R.editCatalog(f.file ? `New PDF for ${label}` : `Edit ${label}`, (cat) => {
      const i = cat.books.findIndex((b) => b.id === book.id);
      if (i < 0) throw new Error('This book was removed meanwhile.');
      const e = cat.books[i];
      if (!newPdf) {
        e.subject = f.subject;
        f.title ? (e.title = f.title) : delete e.title;
        f.titleAm ? (e.titleAm = f.titleAm) : delete e.titleAm;
        e.language = f.language;
      }
      if (f.pages) e.pages = f.pages;
      if (f.file) {
        // A new link (?v=) makes phones and GitHub's cache fetch the new file; phones that saved the old one see "Update".
        e.rev = (e.rev || 0) + 1;
        e.pdfUrl = C.relUrl(path.slice(R.dir.length), e.rev);
        e.sizeBytes = f.file.size;
      }
      if (!newPdf && f.grade !== e.grade) {
        e.grade = f.grade;
        cat.books.splice(i, 1);
        C.insertByGrade(cat.books, e);
      }
    });
    S.problems = null;
  }, f.file ? 'New PDF uploaded. Phones that saved the old one are offered the new version.' : 'Saved.');
}

async function deleteBook(b) {
  if (!(await needGitHub())) return;
  const label = `Grade ${b.grade} ${C.bookTitle(b)}`;
  if (!(await confirmDialog(`Delete ${label}?`, 'It is removed from the book list for everyone and its PDF is deleted from GitHub. Phones that already saved it keep their copy. You can restore the list entry from History, but not the PDF.'))) return;
  const R = repo();
  await busy('Updating the book list…', async (p) => {
    S.catalog = await R.editCatalog(`Remove ${label}`, (cat) => (cat.books = cat.books.filter((x) => x.id !== b.id)));
    const path = C.pdfPath(b, R.dir);
    if (path && !S.catalog.books.some((x) => C.pdfPath(x, R.dir) === path)) {
      p.set('Deleting the PDF…');
      await R.deleteFile(path, `Delete PDF of ${label}`);
    }
    S.problems = null;
  }, `${label} deleted.`);
  route();
}

async function deleteGrade(g) {
  if (!(await needGitHub())) return;
  const bs = (await loadCatalog()).books.filter((b) => b.grade === g);
  if (!(await confirmDialog(`Delete Grade ${g}?`, `All ${plural(bs.length, 'book')} of Grade ${g} are removed for everyone and their PDFs are deleted from GitHub.`, 'Delete grade', { type: `Grade ${g}` }))) return;
  const R = repo();
  await busy('Updating the book list…', async (p) => {
    S.catalog = await R.editCatalog(`Remove Grade ${g}`, (cat) => (cat.books = cat.books.filter((b) => b.grade !== g)));
    const paths = [...new Set(bs.map((b) => C.pdfPath(b, R.dir)).filter(Boolean))].filter((path) => !S.catalog.books.some((x) => C.pdfPath(x, R.dir) === path));
    for (let i = 0; i < paths.length; i++) {
      p.set(`Deleting PDFs… ${i + 1} of ${paths.length}`, (i + 1) / paths.length);
      await R.deleteFile(paths[i], `Delete PDF of Grade ${g}`);
    }
    S.problems = null;
  }, `Grade ${g} deleted.`);
  route();
}

async function addGrade() {
  if (!(await needGitHub())) return;
  const used = new Set((await loadCatalog()).books.map((b) => b.grade));
  let next = 1;
  while (used.has(next)) next++;
  const g = await dialog((close) => {
    const n = h('input', { type: 'number', min: 1, max: 99, value: String(next), autofocus: true, required: true });
    return h('form', { onsubmit: (e) => (e.preventDefault(), close(Number(n.value))) },
      h('h2', 'Add a grade'),
      h('p.muted', { style: 'margin-bottom:12px' }, 'A grade appears for students once it has a book, so you add its first book next.'),
      h('label.f', h('span', 'Grade number'), n),
      h('div.row.end', { style: 'margin-top:18px' }, h('button.ghost', { type: 'button', onclick: () => close() }, 'Cancel'), h('button.amber', { type: 'submit' }, 'Next')));
  });
  if (!(g >= 1)) return;
  if (used.has(g)) toast(`Grade ${g} already exists. Adding a book to it.`);
  bookForm({ grade: g });
}

async function fixSize(b, path) {
  if (!(await needGitHub())) return;
  const size = (await repo().tree(true)).get(path)?.size;
  if (!size) return;
  await busy('Saving…', async () => {
    S.catalog = await repo().editCatalog(`Fix size of Grade ${b.grade} ${C.bookTitle(b)}`, (cat) => {
      const e = cat.books.find((x) => x.id === b.id);
      if (e) e.sizeBytes = size;
    });
  }, 'Size corrected.');
  S.problems = null;
  route();
}

async function deleteOrphan(path) {
  if (!(await needGitHub())) return;
  if (!(await confirmDialog('Delete this file?', `"${path}" is in the repo but no book uses it. It is deleted from GitHub.`))) return;
  await busy('Deleting…', () => repo().deleteFile(path, `Delete unused ${path}`), 'File deleted.');
  S.problems = null;
  route();
}

/** Adds a catalog entry for a PDF that is already in the repo. */
async function bookFromFile(path) {
  if (!(await needGitHub())) return;
  const m = path.match(/grade (\d+)\//i);
  const size = (await repo().tree(true)).get(path)?.size || 0;
  const f = await dialog((close) => {
    const g = h('input', { type: 'number', min: 1, value: m ? m[1] : '1' });
    const subj = h('select', Object.entries(SUBJECTS).map(([k, s]) => h('option', { value: k }, `${s.name} · ${s.am}`)), h('option', { value: 'gen' }, 'Other subject'));
    const t = h('input');
    const ta = h('input.am', { value: path.split('/').pop().replace(/\.pdf$/i, '') });
    const pg = h('input', { type: 'number', min: 0 });
    const lang = h('select', Object.entries(LANGUAGES).map(([k, v]) => h('option', { value: k }, v)));
    return h('form', { onsubmit: (e) => (e.preventDefault(), close({ grade: Number(g.value), subject: subj.value, title: t.value.trim(), titleAm: ta.value.trim(), language: lang.value, pages: Number(pg.value) || 0 })) },
      h('h2', 'Add as a book'), h('p.muted.small', { style: 'margin-bottom:12px' }, path),
      h('div.stack', h('label.f', h('span', 'Grade'), g), h('label.f', h('span', 'Subject'), subj), h('label.f', h('span', 'English title (optional)'), t),
        h('label.f', h('span', 'Amharic title'), ta), h('label.f', h('span', 'Language'), lang), h('label.f', h('span', 'Pages'), pg)),
      h('div.row.end', { style: 'margin-top:18px' }, h('button.ghost', { type: 'button', onclick: () => close() }, 'Cancel'), h('button.amber', { type: 'submit' }, 'Add')));
  });
  if (!f) return;
  await addBook({ ...f, file: null, size }, path);
  route();
}

// ---------------------------------------------------------------- devices

let devFilter = { q: '', show: 'all', platform: '' };

async function devices() {
  if (!FB.session.active) return signInPage();
  const list = (S.devices = await FB.listDevices());
  const el = h('div.page');
  const week = list.filter((d) => d.lastSeen && Date.now() - d.lastSeen < 7 * 864e5).length;
  const today = list.filter((d) => d.lastSeen && Date.now() - d.lastSeen < 864e5).length;
  const blocked = list.filter((d) => d.blocked).length;
  const count = (key) => Object.entries(list.reduce((m, d) => ((m[d[key] || '—'] = (m[d[key] || '—'] || 0) + 1), m), {})).sort((a, b) => b[1] - a[1]);
  const tbody = h('tbody');
  const draw = () => {
    const q = devFilter.q.trim().toLowerCase();
    const shown = list.filter((d) =>
      (devFilter.show !== 'blocked' || d.blocked) &&
      (devFilter.show !== 'week' || (d.lastSeen && Date.now() - d.lastSeen < 7 * 864e5)) &&
      (!devFilter.platform || d.platform === devFilter.platform) &&
      (!q || [d.name, d.note, d.model, d.code, d.os, d.appVersion, d.id].some((s) => String(s).toLowerCase().includes(q))));
    tbody.replaceChildren(...(shown.length ? shown.map(deviceRow) : [h('tr', h('td', { colspan: 7 }, h('div.empty', 'No devices match.')))]));
  };
  el.append(
    header('Devices', 'Every phone and browser that opened Kuraz. A blocked device shows a "blocked" screen with its code instead of the books.',
      h('button.ghost', { onclick: () => download(`kuraz-devices-${new Date().toISOString().slice(0, 10)}.csv`, devicesCsv(list), 'text/csv') }, 'Export CSV'),
      h('button.ghost', { onclick: route }, 'Refresh')),
    h('div.grid', { style: 'margin-bottom:14px' },
      h('div.card.stat', h('div.l', 'Devices'), h('div.n', list.length), h('p.muted.small', `${today} today · ${week} this week`)),
      h('div.card.stat', h('div.l', 'Blocked'), h('div.n', blocked)),
      h('div.card.stat', h('div.l', 'By platform'), h('p.small', count('platform').map(([k, n]) => `${k} ${n}`).join(' · '))),
      h('div.card.stat', h('div.l', 'App versions'), h('p.small', count('appVersion').slice(0, 5).map(([k, n]) => `${k} (${n})`).join(' · ')))),
    h('div.row', { style: 'margin-bottom:14px' },
      h('input', { type: 'search', placeholder: 'Search name, model, code…', value: devFilter.q, 'aria-label': 'Search devices', oninput: (e) => ((devFilter.q = e.target.value), draw()) }),
      h('select', { 'aria-label': 'Show', onchange: (e) => ((devFilter.show = e.target.value), draw()) },
        [['all', 'All devices'], ['week', 'Used this week'], ['blocked', 'Blocked']].map(([v, l]) => h('option', { value: v, selected: devFilter.show === v }, l))),
      h('select', { 'aria-label': 'Platform', onchange: (e) => ((devFilter.platform = e.target.value), draw()) },
        h('option', { value: '' }, 'All platforms'), count('platform').map(([k]) => h('option', { value: k, selected: devFilter.platform === k }, k)))),
    h('div.card', { style: 'padding:6px 8px' }, h('div.scroll', h('table.table',
      h('thead', h('tr', h('th', 'Device'), h('th', 'Code'), h('th', 'System'), h('th', 'App'), h('th.num', 'Grade'), h('th', 'Last used'), h('th.acts', ''))),
      tbody))),
  );
  draw();
  return el;
}

function deviceRow(d) {
  return h('tr' + (d.blocked ? '.blocked' : ''),
    h('td', h('div', h('span.dot' + (d.blocked ? '.blocked' : d.lastSeen && Date.now() - d.lastSeen < 7 * 864e5 ? '.on' : '')), ' ', h('b', d.name || d.model || 'Unknown device')),
      h('div.muted.small', [d.name ? d.model : null, d.note].filter(Boolean).join(' · '))),
    h('td', h('code', d.code)),
    h('td', h('div', d.platform || '—'), h('div.muted.small', d.os)),
    h('td', d.appVersion || '—'),
    h('td.num', d.grade ?? '—'),
    h('td', { title: fmtDateTime(d.lastSeen) }, ago(d.lastSeen), h('div.muted.small', `${plural(d.opens, 'open')} · since ${fmtDate(d.firstSeen)}`)),
    h('td.acts',
      h('button.ghost.small', { onclick: () => editDevice(d) }, 'Edit'), ' ',
      d.blocked
        ? h('button.small', { onclick: () => setBlocked(d, false) }, 'Unblock')
        : h('button.danger.small', { onclick: () => setBlocked(d, true) }, 'Block')));
}

async function setBlocked(d, blocked) {
  if (blocked && !(await confirmDialog(`Block ${d.name || d.model || d.code}?`, 'It shows a "blocked" screen instead of the books the next time it opens Kuraz (or right away if it is open and online).', 'Block'))) return;
  await busy(blocked ? 'Blocking…' : 'Unblocking…', () => FB.saveDevice(d.id, { name: d.name, note: d.note, blocked }), blocked ? 'Device blocked.' : 'Device unblocked.');
  route();
}

async function editDevice(d) {
  const r = await dialog((close) => {
    const name = h('input', { value: d.name, placeholder: d.model, autofocus: true });
    const note = h('textarea', { placeholder: 'e.g. whose phone, which class' }, d.note);
    const blocked = h('input', { type: 'checkbox', checked: d.blocked });
    return h('form', { onsubmit: (e) => (e.preventDefault(), close({ name: name.value, note: note.value, blocked: blocked.checked })) },
      h('h2', d.name || d.model || 'Device'),
      h('div.stack',
        h('p.muted.small', `${d.platform} · ${d.os} · app ${d.appVersion || '?'} · code ${d.code}`),
        h('label.f', h('span', 'Name'), name),
        h('label.f', h('span', 'Note'), note),
        h('label.check', blocked, 'Blocked (shows the blocked screen instead of the books)')),
      h('div.row', { style: 'margin-top:18px' },
        h('button.link', { type: 'button', onclick: () => close('remove') }, 'Remove from list'),
        h('span.spacer'),
        h('button.ghost', { type: 'button', onclick: () => close() }, 'Cancel'),
        h('button.amber', { type: 'submit' }, 'Save')));
  });
  if (!r) return;
  if (r === 'remove') {
    if (!(await confirmDialog('Remove this device from the list?', 'It adds itself again the next time it opens Kuraz. To keep it out, block it instead.', 'Remove'))) return;
    await busy('Removing…', () => FB.removeDevice(d.id), 'Removed.');
  } else {
    await busy('Saving…', () => FB.saveDevice(d.id, r), 'Saved.');
  }
  route();
}

function devicesCsv(list) {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const cols = ['code', 'name', 'note', 'blocked', 'platform', 'model', 'os', 'appVersion', 'grade', 'opens', 'firstSeen', 'lastSeen', 'id'];
  return [cols.join(','), ...list.map((d) => cols.map((c) => cell(d[c] instanceof Date ? d[c].toISOString() : d[c])).join(','))].join('\r\n');
}

function signInPage() {
  return h('div.page', header('Devices', 'Sign in with the admin account to see and block devices.'),
    h('div.card', { style: 'max-width:460px' }, signInForm(() => route())));
}

function signInForm(onDone) {
  const email = h('input', { type: 'email', value: FB.session.email || ADMIN_EMAIL, required: true, autocomplete: 'username' });
  const pw = h('input', { type: 'password', required: true, autocomplete: 'current-password', autofocus: true });
  const err = h('p.error.small');
  const go = h('button.amber', { type: 'submit' }, 'Sign in');
  return h('form.stack', {
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      go.disabled = true;
      try {
        await FB.session.signIn(email.value, pw.value);
        pw.value = '';
        renderWho();
        toast('Signed in.');
        onDone();
      } catch (x) {
        err.textContent = x.message;
      } finally {
        go.disabled = false;
      }
    },
  },
    h('h2', 'Admin sign-in'),
    h('p.muted.small', 'The same email and password as Settings → Devices in the app. Only this account can see the device list.'),
    h('label.f', h('span', 'Email'), email), h('label.f', h('span', 'Password'), pw), rememberBox(), err, h('div.row.end', go));
}

// ---------------------------------------------------------------- releases

function cmpVer(a, b) {
  const p = (v) => v.split(/[.+-]/).slice(0, 3).map((x) => parseInt(x, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

async function releases() {
  const list = (await repo().releases()).sort((a, b) => cmpVer(b.tag_name.slice(5), a.tag_name.slice(5)));
  const offered = list.find((r) => !r.draft && !r.prerelease);
  const el = h('div.page',
    header('App releases', ['Android phones are offered the newest live release (in the app’s Settings). To publish a new version, run ',
      h('code', '.\\release.ps1 -Version 1.2.0 -Notes "…"'), ' in the project folder; it builds, signs and uploads the APKs.'],
      h('a.btn.ghost', { href: `https://github.com/${repo().name}/releases`, target: '_blank', rel: 'noopener' }, 'Open on GitHub ↗')));
  if (!list.length) el.append(h('div.empty', 'No app releases yet.'));
  for (const r of list) {
    const version = r.tag_name.slice(5);
    const downloads = r.assets.reduce((s, a) => s + a.download_count, 0);
    const status = r.draft ? h('span.pill', 'Draft') : r.prerelease ? h('span.pill.warn', 'Paused') : r === offered ? h('span.pill.ok', 'Offered to phones') : h('span.pill', 'Older');
    el.append(h('div.card',
      h('div.row', h('h2', `Version ${version}`), status, h('span.spacer'), h('span.muted.small', `${fmtDate(new Date(r.published_at || r.created_at))} · ${plural(downloads, 'download')}`)),
      h('p', { style: 'white-space:pre-wrap;margin:10px 0' }, r.body?.trim() || h('span.muted', 'No notes.')),
      r.assets.length
        ? h('details', h('summary', plural(r.assets.length, 'file')), h('table.table', h('tbody', r.assets.map((a) =>
            h('tr', h('td', h('a', { href: a.browser_download_url }, a.name)), h('td.num', C.mb(a.size)), h('td.num', plural(a.download_count, 'download')))))))
        : null,
      h('div.row', { style: 'margin-top:10px' },
        h('button.ghost.small', { onclick: () => editNotes(r) }, 'Edit notes'),
        r.draft ? null : h('button.ghost.small', { onclick: () => pauseRelease(r, !r.prerelease) }, r.prerelease ? 'Resume (offer to phones)' : 'Pause (stop offering)'),
        h('button.danger.small', { onclick: () => deleteRelease(r) }, 'Delete'))));
  }
  return el;
}

async function editNotes(r) {
  if (!(await needGitHub())) return;
  const body = await dialog((close) => {
    const t = h('textarea', { autofocus: true, style: 'min-height:200px' }, r.body || '');
    return h('form', { onsubmit: (e) => (e.preventDefault(), close(t.value)) },
      h('h2', `What’s new in ${r.tag_name.slice(5)}`), h('p.muted.small', { style: 'margin-bottom:10px' }, 'Students see this before they update.'), t,
      h('div.row.end', { style: 'margin-top:18px' }, h('button.ghost', { type: 'button', onclick: () => close() }, 'Cancel'), h('button.amber', { type: 'submit' }, 'Save')));
  });
  if (body === undefined) return;
  await busy('Saving…', () => repo().updateRelease(r.id, { body }), 'Notes saved.');
  route();
}

async function pauseRelease(r, pause) {
  if (!(await needGitHub())) return;
  if (pause && !(await confirmDialog(`Pause version ${r.tag_name.slice(5)}?`, 'Phones stop being offered it (they are offered the newest live version before it instead). Phones that already installed it keep it.', 'Pause', { danger: false }))) return;
  await busy(pause ? 'Pausing…' : 'Resuming…', () => repo().updateRelease(r.id, { prerelease: pause }), pause ? 'Paused.' : 'Phones are offered it again.');
  route();
}

async function deleteRelease(r) {
  if (!(await needGitHub())) return;
  const v = r.tag_name.slice(5);
  if (!(await confirmDialog(`Delete version ${v}?`, 'The release and its APKs are deleted from GitHub. Phones that installed it keep it. Pausing is usually enough.', 'Delete', { type: v }))) return;
  await busy('Deleting…', () => repo().deleteRelease(r), `Version ${v} deleted.`);
  route();
}

// ---------------------------------------------------------------- history

async function history() {
  const list = await repo().catalogHistory(40);
  const el = h('div.page', header('History', 'Every change to the book list. You can see what changed and put an older list back.'));
  if (!list.length) return (el.append(h('div.empty', 'No changes yet.')), el);
  el.append(h('div.card', h('ul.plain', list.map((c, i) => {
    const more = h('div');
    return h('li',
      h('div.row', h('b', c.message), h('span.spacer'), h('span.muted.small', `${c.author} · ${fmtDateTime(c.date)}`)),
      h('div.row', { style: 'margin-top:6px' },
        h('button.ghost.small', { onclick: (e) => showChange(e.target, more, c, list[i + 1]) }, 'What changed'),
        i > 0 ? h('button.ghost.small', { onclick: () => restore(c) }, 'Restore this version') : h('span.pill.ok', 'Current'),
        h('a.small', { href: c.url, target: '_blank', rel: 'noopener' }, 'On GitHub ↗')),
      more);
  }))));
  return el;
}

async function showChange(btn, box, c, before) {
  btn.disabled = true;
  box.replaceChildren(h('p.muted.small', h('span.spin'), ' Comparing…'));
  try {
    const after = (await repo().readCatalog(c.sha)).catalog.books;
    const prev = before ? (await repo().readCatalog(before.sha)).catalog.books : [];
    const d = C.diff(prev, after);
    const line = (label, list) => list.length ? h('p.small', h('b', `${label}: `), list.map((b) => `Grade ${b.grade} ${C.bookTitle(b)}`).join(', ')) : null;
    box.replaceChildren(h('div', { style: 'margin-top:8px' },
      line('Added', d.added), line('Removed', d.removed), line('Changed', d.changed),
      !d.added.length && !d.removed.length && !d.changed.length ? h('p.muted.small', 'No book changed (only formatting or other fields).') : null,
      h('p.muted.small', `${plural(after.length, 'book')} after this change.`)));
  } catch (e) {
    box.replaceChildren(h('p.error.small', e.message));
  }
}

async function restore(c) {
  if (!(await needGitHub())) return;
  const old = (await repo().readCatalog(c.sha)).catalog;
  const now = await loadCatalog(true);
  const d = C.diff(now.books, old.books);
  const ok = await confirmDialog(`Restore the book list from ${fmtDateTime(c.date)}?`,
    h('div.stack', h('p', `This brings back ${plural(old.books.length, 'book')} as they were then (${d.added.length} come back, ${d.removed.length} are taken out, ${d.changed.length} change).`),
      h('p.note', 'Only the list is restored. PDFs deleted since then are not; run "Check books" afterwards.')),
    'Restore', { danger: false });
  if (!ok) return;
  await busy('Restoring…', async () => {
    S.catalog = await repo().editCatalog(`Restore book list from ${c.date.toISOString().slice(0, 10)} (${c.sha.slice(0, 7)})`, (cat) => {
      for (const k of Object.keys(cat)) delete cat[k];
      Object.assign(cat, old);
    });
    S.problems = null;
  }, 'Book list restored.');
  route();
}

// ---------------------------------------------------------------- settings / connecting

function rememberBox() {
  return h('label.check.small', h('input', { type: 'checkbox', checked: store.remember, onchange: (e) => ((store.remember = e.target.checked), renderWho()) }),
    'Remember on this computer (otherwise you are signed out when you close the tab)');
}

/** Dialog to paste a GitHub token; resolves true when connected. */
function connectGitHub() {
  return dialog((close) => h('div.body', githubForm(() => close(true)), h('div.row.end', { style: 'margin-top:8px' }, h('button.link', { onclick: () => close(false) }, 'Cancel'))));
}

function githubForm(onDone) {
  const w = where();
  const name = w ? `${w.owner}/${w.repo}` : 'the books repo';
  const token = h('input', { type: 'password', placeholder: 'github_pat_…', autocomplete: 'off', required: true, autofocus: true });
  const err = h('p.error.small');
  const go = h('button.amber', { type: 'submit' }, 'Connect');
  return h('form.stack', {
    onsubmit: async (e) => {
      e.preventDefault();
      err.textContent = '';
      go.disabled = true;
      go.textContent = 'Checking…';
      try {
        const test = new BookRepo(w, token.value.trim());
        await test.checkAccess();
        setToken(token.value.trim());
        S.login = await whoAmI();
        renderWho();
        toast('Connected to GitHub.');
        onDone();
      } catch (x) {
        err.textContent = x.message;
      } finally {
        go.disabled = false;
        go.textContent = 'Connect';
      }
    },
  },
    h('h2', 'Connect to GitHub'),
    h('p.small.muted', `Books and app releases live in ${name}. To change them, paste a token that can edit it:`),
    h('ol.small.muted', { style: 'margin:0;padding-left:20px' },
      h('li', 'github.com → Settings → Developer settings → Fine-grained tokens → Generate new token.'),
      h('li', `Repository access: only ${name}.`),
      h('li', 'Permissions: Contents → Read and write.')),
    h('label.f', h('span', 'Token'), token), rememberBox(), err, h('div.row.end', go));
}

async function whoAmI() {
  try {
    const r = await fetch('https://api.github.com/user', { headers: { Authorization: `Bearer ${store.get('ghToken')}` } });
    return r.ok ? (await r.json()).login : null;
  } catch {
    return null;
  }
}

async function settings() {
  const url = h('input', { value: store.get('catalogUrl') || DEFAULT_CATALOG_URL, style: 'width:100%' });
  const gh = h('div.card.stack');
  const fb = h('div.card.stack');
  const drawGh = () => gh.replaceChildren(...(canWrite()
    ? [h('h2', 'GitHub'), h('p', h('span.pill.ok', 'Connected'), ' ', S.login ? `as ${S.login}` : '', ` · ${repo().name} (${repo().branch})`),
        h('div.row', h('button.ghost', { onclick: () => (setToken(null), (S.login = null), drawGh(), renderWho(), toast('Token removed from this browser.')) }, 'Disconnect'))]
    : [githubForm(() => (drawGh(), renderWho()))]));
  const drawFb = () => fb.replaceChildren(...(FB.session.active
    ? [h('h2', 'Devices (Firebase)'), h('p', h('span.pill.ok', 'Signed in'), ` as ${FB.session.email}`),
        h('div.row', h('button.ghost', { onclick: () => (FB.session.signOut(), (S.devices = null), drawFb(), renderWho()) }, 'Sign out'))]
    : [signInForm(() => (drawFb(), renderWho()))]));
  drawGh();
  drawFb();
  return h('div.page',
    header('Settings'),
    h('div.grid', { style: 'grid-template-columns:repeat(auto-fit,minmax(320px,1fr));align-items:start' }, gh, fb),
    h('div.card.stack', { style: 'margin-top:14px' },
      h('h2', 'Book list address'),
      h('p.small.muted', 'The catalog.json phones read (Settings → Catalog address in the app). The repo and branch to manage come from it.'),
      url,
      h('div.row', h('button', {
        onclick: () => {
          if (!C.parseCatalogUrl(url.value.trim())) return toast('Use a raw.githubusercontent.com/OWNER/REPO/BRANCH/…json link.', true);
          store.set('catalogUrl', url.value.trim() === DEFAULT_CATALOG_URL ? '' : url.value.trim());
          resetRepo();
          toast('Saved.');
        },
      }, 'Save'), h('button.ghost', { onclick: () => ((url.value = DEFAULT_CATALOG_URL), store.remove('catalogUrl'), resetRepo()) }, 'Use default'))),
    h('div.card.stack',
      h('h2', 'Links'),
      h('ul.plain',
        h('li', h('a', { href: STUDENT_SITE, target: '_blank', rel: 'noopener' }, 'Student website'), h('span.muted.small', ' — what students see')),
        h('li', h('a', { href: `https://github.com/${where()?.owner}/${where()?.repo}`, target: '_blank', rel: 'noopener' }, 'Books repo on GitHub')),
        h('li', h('a', { href: 'https://console.firebase.google.com/project/kuraz-f3ac3/firestore', target: '_blank', rel: 'noopener' }, 'Firebase console')))),
    h('div.card.stack',
      h('h2', 'This browser'),
      rememberBox(),
      h('div', h('button.danger', { onclick: () => { setToken(null); FB.session.signOut(); resetRepo(); S.login = null; S.devices = null; route(); toast('Signed out everywhere in this browser.'); } }, 'Sign out of everything'))),
  );
}

// ---------------------------------------------------------------- start

window.addEventListener('hashchange', route);
(async () => {
  if (canWrite()) S.login = await whoAmI();
  route();
})();
