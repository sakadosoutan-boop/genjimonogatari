/* 公開するひとそろい（_site）の index.html に、版の印を付ける。公開直後の再読み込みで、新しい index.html に古い JS・CSS が混ざらないように。
   src/… を指す src・href と、stage3d-hd.js があとから読む人物データ（data-assets）に、それぞれのファイルの中身から作った ?v= を添える。
   中身が同じなら印も同じなので、変わっていないファイル（3.5MB の人物データなど）は端末に残っている分がそのまま使われる。
   実行: node tools/stamp.mjs _site （GitHub Actions の pages.yml が使う。手元の index.html と dist は変えない） */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const dir = process.argv[2];
if (!dir) { console.error('使い方: node tools/stamp.mjs <公開するフォルダ>'); process.exit(1); }
const mark = (p) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, p))).digest('hex').slice(0, 10);
const file = path.join(dir, 'index.html');
let n = 0;
let html = fs.readFileSync(file, 'utf8').replace(/\b(src|href)="(src\/[^"?#]+)"/g, (_, k, p) => { n++; return `${k}="${p}?v=${mark(p)}"`; });
if (!n) { console.error('✖ 版の印を付ける所が見つかりません（index.html の src・href）'); process.exit(1); }
const HD = 'src/js/stage3d-hd.js?', at = html.indexOf(HD);
if (at >= 0) {
  const from = html.lastIndexOf('<script', at) + '<script'.length;
  html = html.slice(0, from) + ` data-assets="${mark('src/js/stage3d-hd-assets.js')}"` + html.slice(from);
}
fs.writeFileSync(file, html);
console.log(`✔ 版の印を ${n} か所と人物データに付けました`);
