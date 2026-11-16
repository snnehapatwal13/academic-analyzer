// Counts the user-facing text still written directly in the screens instead of coming from the catalogue (src/lib/i18n/en.ts).
//   npm run i18n:audit            per-file counts and a total
//   npm run i18n:audit -- --list  also prints every string found
// It is a heuristic (JSX text between tags, and the usual text attributes), meant to show progress, not to be exact.
import fs from 'node:fs';
import path from 'node:path';

const root = path.join(process.cwd(), 'src');
const list = process.argv.includes('--list');
const files = [];
(function walk(dir) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) walk(p);
    else if (/\.tsx$/.test(f.name) && !/\.test\.tsx$/.test(f.name) && !p.includes('test-utils')) files.push(p);
  }
})(root);

const TEXT_BETWEEN_TAGS = />\s*([A-Za-z‘-”?¿][^<>{}=;]*[A-Za-z.?!:…)])\s*</g;
const TEXT_ATTRS = /\b(?:aria-label|placeholder|title|alt|label|subtitle|hint|description)="([^"{}]*[A-Za-z][^"{}]*)"/g;
const IGNORE = /^(?:[a-z-]+|https?:.*|\/.*|[A-Z]{1,3}|\d+)$/;           // class names, urls, paths, short codes

let total = 0;
const rows = [];
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  const found = [];
  for (const re of [TEXT_BETWEEN_TAGS, TEXT_ATTRS]) {
    re.lastIndex = 0;
    for (let m; (m = re.exec(src)); ) {
      const text = m[1].replace(/\s+/g, ' ').trim();
      if (text && !IGNORE.test(text) && !/^[\s··&;|/-]+$/.test(text)) found.push(text);
    }
  }
  if (found.length) rows.push([path.relative(root, file), found]);
  total += found.length;
}
rows.sort((a, b) => b[1].length - a[1].length);
for (const [file, found] of rows) {
  console.log(String(found.length).padStart(4), file);
  if (list) for (const t of found) console.log('       ·', t.slice(0, 110));
}
console.log('\n%d inline strings in %d of %d files', total, rows.length, files.length);
