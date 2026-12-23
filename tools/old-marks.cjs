/* 指紋の無い古いしおりを読み替えるための番号表 src/data/old-marks.js を作る（一度だけ使う道具）。
   実行: node tools/old-marks.cjs <版> …… その版（git のコミットや枝）の帖データから、段ごとの指紋の並びを書き出す。
   しおりに指紋を添え始める直前に公開していた版を渡す。 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const ref = process.argv[2];
if (!ref) { console.error('使い方: node tools/old-marks.cjs <版>'); process.exit(1); }
const sha = execFileSync('git', ['rev-parse', '--short', ref], { cwd: root, encoding: 'utf8' }).trim();
const show = (p) => execFileSync('git', ['show', ref + ':' + p], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
const w = { console }; w.window = w; vm.createContext(w);
vm.runInContext(show('src/js/core.js'), w);
[...show('index.html').matchAll(/<script src="(src\/data\/[^"?]+)/g)].map((m) => m[1]).forEach((p) => vm.runInContext(show(p), w));
vm.runInContext(fs.readFileSync(path.join(root, 'src/js/saves.js'), 'utf8'), w);
const G = w.GENJI, out = {};
G.chapterOrder.forEach((id) => { out[id] = {}; G.chapters[id].acts.forEach((a) => { out[id][a.id] = a.nodes.map(G.Saves.mark).join(' '); }); });
fs.writeFileSync(path.join(root, 'src/data/old-marks.js'),
  '/* しおりに指紋を添え始める前の版（' + sha + '）の、段ごとの節の指紋の並び。古いしおり「段id#番号」を、いまの節に読み替えるために使う（src/js/saves.js）。\n' +
  ' * tools/old-marks.cjs が作る。帖データを直しても、作り直さない（古い版の番号のままであることに意味がある）。 */\n' +
  '(function (root) {\n  var G = root.GENJI = root.GENJI || {};\n  G.oldMarks = ' + JSON.stringify(out, null, 1).replace(/\n\s*/g, '\n    ') + ';\n})(typeof window !== \'undefined\' ? window : globalThis);\n');
console.log('✔ src/data/old-marks.js（' + sha + '）');
