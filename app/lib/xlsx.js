'use strict';
// Lector mínimo de ficheros .xlsx / .xlsm sin dependencias (ZIP + XML).
const zlib = require('node:zlib');

function readZip(buf) {
  // Localiza "End of central directory"
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('El fichero no es un Excel válido (ZIP no reconocido)');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = {};
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10);
    const csize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    entries[name] = { method, csize, local };
    p += 46 + nameLen + extraLen + commLen;
  }
  return {
    names: Object.keys(entries),
    read(name) {
      const e = entries[name];
      if (!e) return null;
      const lnl = buf.readUInt16LE(e.local + 26);
      const lel = buf.readUInt16LE(e.local + 28);
      const start = e.local + 30 + lnl + lel;
      const data = buf.subarray(start, start + e.csize);
      const out = e.method === 0 ? data : zlib.inflateRawSync(data);
      return out.toString('utf8');
    },
  };
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function unescapeXml(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, e) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENT[e];
  }).replace(/_x000D_/g, '');
}
function attr(tag, name) {
  const m = tag.match(new RegExp('\\s' + name + '="([^"]*)"'));
  return m ? unescapeXml(m[1]) : null;
}
function richText(xml) {
  // Concatena todos los <t> (soporta rich text)
  let out = '';
  const re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g;
  let m;
  while ((m = re.exec(xml))) out += m[1] ? unescapeXml(m[1]) : '';
  return out;
}

function colToIndex(ref) {
  let n = 0;
  for (let i = 0; i < ref.length; i++) {
    const c = ref.charCodeAt(i);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

const BUILTIN_DATE = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);
function isDateFormat(code) {
  if (!code) return false;
  const c = code.replace(/\[[^\]]*\]/g, '').replace(/"[^"]*"/g, '').replace(/\\./g, '');
  return /[dmy]/i.test(c) && !/^[#0.,%\s]*$/.test(c);
}
function serialToISO(v) {
  const ms = Math.round((v - 25569) * 86400000);
  const d = new Date(ms);
  if (isNaN(d)) return String(v);
  return d.toISOString().slice(0, 10);
}

function openWorkbook(buf) {
  const zip = readZip(buf);
  const wb = zip.read('xl/workbook.xml');
  if (!wb) throw new Error('No se encuentra xl/workbook.xml');
  const rels = zip.read('xl/_rels/workbook.xml.rels') || '';
  const relMap = {};
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    relMap[attr(m[0], 'Id')] = attr(m[0], 'Target');
  }
  const sheets = [];
  for (const m of wb.matchAll(/<sheet\b[^>]*\/?>/g)) {
    const name = attr(m[0], 'name');
    const rid = attr(m[0], 'r:id');
    let target = relMap[rid] || '';
    target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
    sheets.push({ name, path: target });
  }
  // shared strings
  const sst = [];
  const ssXml = zip.read('xl/sharedStrings.xml');
  if (ssXml) for (const m of ssXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) sst.push(richText(m[1]));
  // estilos -> fechas
  const dateStyles = new Set();
  const stXml = zip.read('xl/styles.xml');
  if (stXml) {
    const fmts = {};
    for (const m of stXml.matchAll(/<numFmt\b[^>]*\/?>/g)) fmts[attr(m[0], 'numFmtId')] = attr(m[0], 'formatCode');
    const cx = stXml.match(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/);
    if (cx) {
      let i = 0;
      for (const m of cx[1].matchAll(/<xf\b[^>]*?(?:\/>|>)/g)) {
        const id = parseInt(attr(m[0], 'numFmtId') || '0', 10);
        if (BUILTIN_DATE.has(id) || (id >= 164 && isDateFormat(fmts[id]))) dateStyles.add(i);
        i++;
      }
    }
  }

  function readSheet(name) {
    const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    const sh = sheets.find((s) => s.name === name) || sheets.find((s) => norm(s.name) === norm(name));
    if (!sh) return null;
    const xml = zip.read(sh.path);
    if (!xml) return null;
    const rows = [];
    const rowRe = /<row\b([^>]*)>([\s\S]*?)<\/row>|<row\b([^>]*)\/>/g;
    let rm;
    while ((rm = rowRe.exec(xml))) {
      const rAttr = rm[1] || rm[3] || '';
      const rIdx = parseInt((rAttr.match(/\sr="(\d+)"/) || [])[1] || rows.length + 1, 10) - 1;
      const row = [];
      const body = rm[2] || '';
      const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let cm, col = 0;
      while ((cm = cellRe.exec(body))) {
        const a = cm[1];
        const ref = (a.match(/\sr="([A-Z]+)\d+"/) || [])[1];
        if (ref) col = colToIndex(ref);
        const t = (a.match(/\st="([^"]+)"/) || [])[1];
        const s = parseInt((a.match(/\ss="(\d+)"/) || [])[1] || '-1', 10);
        const inner = cm[2] || '';
        const vm = inner.match(/<v>([\s\S]*?)<\/v>/);
        let val = null;
        if (t === 's') val = vm ? sst[parseInt(vm[1], 10)] : null;
        else if (t === 'inlineStr') val = richText(inner);
        else if (t === 'str' || t === 'e') val = vm ? unescapeXml(vm[1]) : null;
        else if (t === 'b') val = vm ? vm[1] === '1' : null;
        else if (vm) {
          const num = parseFloat(vm[1]);
          val = dateStyles.has(s) && !isNaN(num) ? serialToISO(num) : num;
        }
        row[col] = val;
        col++;
      }
      rows[rIdx] = row;
    }
    for (let i = 0; i < rows.length; i++) if (!rows[i]) rows[i] = [];
    return rows;
  }

  return { sheetNames: sheets.map((s) => s.name), readSheet };
}

module.exports = { openWorkbook };
