// Kuraz admin website: fixed settings. Keep these in step with app/lib/config.dart.

/** Where the app reads its book list; the books repo and branch are taken from this address. */
export const DEFAULT_CATALOG_URL = 'https://raw.githubusercontent.com/HenokTade/Kuraz-books/main/catalog.json';

/** Firebase project that keeps the device list (see firebase/firestore.rules). */
export const FIREBASE_PROJECT = 'kuraz-f3ac3';
export const FIREBASE_API_KEY = 'AIzaSyCg_YV2pnCdMkzy-9p8cI8RoJZ1ttuRtmY';

/** The only account the Firestore rules let read and change devices. */
export const ADMIN_EMAIL = 'henoktademe17@gmail.com';

/** GitHub refuses files over 100 MB through the API it offers browsers. */
export const MAX_PDF_BYTES = 95 * 1024 * 1024;

/** Subjects the app knows (app/lib/data/subjects.dart): names, Amharic names, cover letter and color. */
export const SUBJECTS = {
  gez: { name: 'Ge’ez Language', am: 'ልሳነ ግዕዝ', glyph: 'ግ', color: '#A84A25' },
  fai: { name: 'Foundations of Faith', am: 'መሠረተ ሃይማኖት', glyph: 'ሃ', color: '#2D5B8A' },
  lit: { name: 'Church Order', am: 'ሥርዓተ ቤተ ክርስቲያን', glyph: 'ሥ', color: '#5E4790' },
  bib: { name: 'Bible Study', am: 'ቅዱሳት መጻሕፍት ጥናት', glyph: 'መ', color: '#2F6B4C' },
  eth: { name: 'Christian Ethics', am: 'ክርስቲያናዊ ሥነ ምግባር', glyph: 'ክ', color: '#1E6A73' },
  his: { name: 'Church History', am: 'የቤተ ክርስቲያን ታሪክ', glyph: 'ታ', color: '#8C3B2E' },
  mgt: { name: 'Management', am: 'ሥራ አመራር', glyph: 'አ', color: '#7A5E14' },
  sal: { name: 'Doctrine of Salvation', am: 'ነገረ ድኅነት', glyph: 'ድ', color: '#7B4B6E' },
};
/** A book outside the standard subjects; it needs its own titles. */
export const OTHER_SUBJECT = { name: 'Book', am: 'መጽሐፍ', glyph: 'መ', color: '#4A5A53' };

export const LANGUAGES = { am: 'Amharic / Ge’ez', ti: 'Tigrinya', en: 'English' };
