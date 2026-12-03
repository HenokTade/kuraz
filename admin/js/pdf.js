// Checks a PDF the admin picked and counts its pages before uploading.
import { MAX_PDF_BYTES } from './config.js';

const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs';
const WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs';
let pdfjs = null;

/** Returns { pages } (pages 0 when it can't tell), or throws an Error with a message for the admin. */
export async function inspectPdf(file) {
  if (!file) throw new Error('Choose a PDF.');
  if (file.size > MAX_PDF_BYTES)
    throw new Error(`This PDF is ${(file.size / 1048576).toFixed(0)} MB. GitHub accepts up to 95 MB per file; make it smaller first.`);
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...head.slice(0, 4)) !== '%PDF') throw new Error(`"${file.name}" is not a PDF.`);
  const data = await file.arrayBuffer();
  try {
    pdfjs ??= await import(PDFJS);
    pdfjs.GlobalWorkerOptions.workerSrc = WORKER;
    const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
    const pages = doc.numPages;
    await doc.destroy();
    return { pages };
  } catch {
    // pdf.js could not be loaded (offline?) or could not read the file: count page objects instead.
    const text = new TextDecoder('latin1').decode(data);
    const count = (text.match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
    return { pages: count };
  }
}
