// Fastest Nested JSON Flattener to Dotted CSV
// JSON.parse + null-prototype maps; cells are CSV-escaped once, at collection
// time, so the output phase is just array joins written out in pieces.
import { readFileSync, readdirSync, openSync, writeSync, closeSync } from 'node:fs';

const NEEDS_QUOTE = /[,"\n\r]/;

function esc(s) {
  if (!NEEDS_QUOTE.test(s)) return s;
  return '"' + s.replaceAll('"', '""') + '"';
}

// JSON.stringify output holds no raw LF/CR, so only '"' and ',' can force
// quoting; check '"' first since string elements make it the common case.
function escJson(s) {
  if (s.indexOf('"') >= 0) return '"' + s.replaceAll('"', '""') + '"';
  if (s.indexOf(',') >= 0) return '"' + s + '"';
  return s;
}

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

let inputName = null;
try {
  for (const name of readdirSync(inDir)) {
    if (name.endsWith('.in')) { inputName = name; break; }
  }
} catch { /* no input dir: fall back to stdin */ }

const text = inputName
  ? readFileSync(inDir + '/' + inputName, 'utf8')
  : readFileSync(0, 'utf8');

const rows = JSON.parse(text);

// Column set in a null-prototype object so __proto__/constructor are plain keys.
const seen = Object.create(null);
const flatRows = new Array(rows.length);

function walk(obj, prefix, cells) {
  for (const k in obj) {
    const v = obj[k];
    const name = prefix === '' ? k : prefix + '.' + k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      walk(v, name, cells);
    } else {
      seen[name] = 1;
      let cell;
      if (v === null) cell = '';
      else if (typeof v === 'string') cell = esc(v);
      else if (typeof v === 'object') cell = escJson(JSON.stringify(v)); // array
      else cell = String(v); // number / boolean, same text as JSON.stringify
      cells.push(name, cell);
    }
  }
}

for (let r = 0; r < rows.length; r++) {
  const cells = [];
  walk(rows[r], '', cells);
  flatRows[r] = cells;
}

const columns = Object.keys(seen).sort(); // JS default: UTF-16 code units
const index = Object.create(null);
for (let i = 0; i < columns.length; i++) index[columns[i]] = i;

const ncols = columns.length;
const fd = inputName ? openSync(outDir + '/' + inputName.slice(0, -3) + '.out', 'w') : 1;
let buf = columns.map(esc).join(',') + '\n';
for (let r = 0; r < rows.length; r++) {
  const out = new Array(ncols).fill('');
  const cells = flatRows[r];
  for (let i = 0; i < cells.length; i += 2) out[index[cells[i]]] = cells[i + 1];
  buf += out.join(',') + '\n';
  if (buf.length > 65536) { writeSync(fd, buf); buf = ''; }
}
if (buf) writeSync(fd, buf);
if (inputName) closeSync(fd);
