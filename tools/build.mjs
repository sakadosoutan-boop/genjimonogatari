/* CSS / JS をすべてインライン化して、一枚で開ける dist/index.html を作る。
   オフラインでも、配布用の USB からでもそのまま開ける。 実行: node tools/build.mjs （--check で最新かどうかだけ調べる） */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p.split(/[?#]/)[0]), 'utf8');
let html = read('index.html');
const wantsHD = html.includes('src/js/stage3d-hd.js');
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, href) => '<style>\n' + read(href) + '\n</style>');
// </script> が中に現れても壊れないようにする
html = html.replace(/<script src="([^"]+)"><\/script>/g, (_, s) => '<script>\n' + read(s).replace(/<\/script/gi, '<\\/script') + '\n</script>');
// 3D の高精細な人物のデータ（頭部・手の網目、約 4MB）は、すぐには実行しない形で末尾に埋め込む。
// stage3d-hd.js が表紙を出したあとに、この中身を実行して使う（読み込み中も表紙はすぐ出る）。
const HD = 'src/js/stage3d-hd-assets.js';
if (wantsHD && fs.existsSync(path.join(root, HD))) {
  const at = html.lastIndexOf('</body>');
  html = html.slice(0, at) + '<script type="text/plain" id="gj3-hd-data">\n' + read(HD).replace(/<\/script/gi, '<\\/script') + '\n</script>\n' + html.slice(at);
}
// 表紙の絵（寝殿造の庭、WebP 約 200KB）も、すぐには実行しない形で埋め込む（Base64）。
// ui.js が表紙を描くとき、この中身を data URI にして使う（無ければ src/img/cover.webp、それも無ければ料紙の地）。
const COVER = 'src/img/cover.webp';
if (fs.existsSync(path.join(root, COVER))) {
  const at = html.lastIndexOf('</body>');
  html = html.slice(0, at) + '<script type="text/plain" id="gj-cover-data">\n' + fs.readFileSync(path.join(root, COVER)).toString('base64') + '\n</script>\n' + html.slice(at);
}
// 表紙 BGM のデータ（MP3 を Base64 化したテキスト、約 3MB）も、すぐには実行しない形で末尾に埋め込む。
// bgm.js が表紙で音を入れるときにだけ読み込む（読み込み中も表紙はすぐ出る）。
const BGM = 'src/audio/title-bgm.b64';
if (fs.existsSync(path.join(root, BGM))) {
  const at = html.lastIndexOf('</body>');
  html = html.slice(0, at) + '<script type="text/plain" id="gj-bgm-data">\n' + read(BGM).trim() + '\n</script>\n' + html.slice(at);
}
const out = path.join(root, 'dist/index.html');
const kb = Math.round(Buffer.byteLength(html) / 1024);
if (process.argv.includes('--check')) {
  const cur = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : '';
  if (cur !== html) { console.error('✖ dist/index.html が古いままです。npm run build を実行してください。'); process.exit(1); }
  console.log('✔ dist/index.html は最新（' + kb + ' KB）');
} else {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log('✔ dist/index.html  (' + kb + ' KB)');
}
