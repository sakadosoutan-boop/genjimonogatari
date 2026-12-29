// 実際の両帖を表紙から結末まで操作する。node tests/full-play.cjs pc|phone|small|edge|tablet [dist/index.html]
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const path = require('node:path'), fs = require('node:fs'), assert = require('node:assert/strict');
const profile = process.argv[2] || 'pc';
const [width,height,view] = {tablet:[1024,768,'3d'],edge:[1280,800,'3d'],pc:[1280,800,'3d'],phone:[390,844,'3d'],small:[320,568,'2d']}[profile];
const url = pathToFileURL(path.resolve(__dirname,'..',process.argv[3] || 'index.html')).href;
const out = path.resolve(__dirname,'../test-output/play',profile);
fs.mkdirSync(out,{recursive:true});
function step() {
  const E = GENJI.Engine, n = E._cur(), s = E._state(), mode = E._mode();
  const visible = sel => Array.from(document.querySelectorAll(sel)).find(b => b.getClientRects().length && !b.disabled);
  const button = () => {
    if (mode === 'card') return visible('.gj-card');
    if (mode === 'actend') return visible('.gj-actend [data-gj="next"]');
    if (mode === 'ask') {
      const i = Math.max(0,n.o.findIndex(o => o.ok));
      return visible('.gj-opt[data-i="'+i+'"]');
    }
    if (visible('.gj-narabe [data-g="sel"]')) {
      const items = Array.from(document.querySelectorAll('.gj-nb-main'));
      const wrong = items.findIndex((b,i) => b.dataset.id !== n.cfg.order[i]);
      if (wrong >= 0) return items[wrong].getAttribute('aria-pressed') === 'true' ?
        items.find(b => b.dataset.id === n.cfg.order[wrong]) : items[wrong];
    }
    if (visible('.gj-musubi')) {
      const l = visible('.gj-ms-item.L:not(.linked)');
      if (l) return l.classList.contains('sel') ? visible('.gj-ms-item.R[data-id="'+n.cfg.pairs[l.dataset.id]+'"]') : l;
    }
    return visible('.gj-panel .gj-next') || visible('[data-g="done"],[data-g="check"],[data-s2="step"],[data-s2="gap"]') ||
      visible('[data-a3="auto"]:not(.gj3-on)');
  };
  const b = mode === 'end' ? null : button();
  const r = {mode,node:s?.node,act:s?.act,q:s?.q,g:n?.g,stage:E.stageName()};
  if (!b) return r;
  let rect = b.getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > innerHeight || !b.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))) {
    b.scrollIntoView({block:'center',behavior:'instant'});
    rect = b.getBoundingClientRect();
  }
  for (const ratio of [0.5,0.75,0.25,0.9,0.1]) {
    const x = Math.floor(rect.x+rect.width/2), y = Math.floor(rect.y+rect.height*ratio);
    if (b.contains(document.elementFromPoint(x,y))) return {...r,x,y};
  }
  return {...r,blocked:b.outerHTML.slice(0,120)};
}
(async()=>{
 const browser = await chromium.launch({channel:profile==='edge'?'msedge':'chromium',headless:profile!=='edge',args:['--use-angle=d3d11','--enable-gpu','--ignore-gpu-blocklist']});
 try {
 for (const ch of ['kiritsubo','wakamurasaki']) {
  const mobile = width < 600 || profile === 'tablet', errors = [];
  const viewport = profile === 'tablet' && ch === 'wakamurasaki' ? {width:height,height:width} : {width,height};
  const p = await browser.newPage({viewport,hasTouch:mobile,isMobile:mobile});
  p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(({view,profile})=>localStorage.setItem('genji:v1',JSON.stringify({v:1,settings:{view,instant:true,classroom:profile!=='phone',ruby:true},ch:{}})),{view,profile});
  await p.goto(url);
  const tap = async selector => mobile ? p.tap(selector) : p.click(selector);
  await tap('.gj-chap[data-ch="'+ch+'"]');
  await tap('[data-gj="start"]');
  const shots = new Set(), acts = new Set(), games = new Set();
  let last='',since=0,clicks=0,r;
  try {
   for (let i=0;i<2500;i++) {
    r = await p.evaluate(step);
    if (r.mode==='end') break;
    if (r.act && !acts.has(r.act)) { acts.add(r.act); console.log(ch,r.act,r.stage,r.q); }
    if (r.mode==='game') games.add(r.node);
    const key=r.node+r.mode;
    if (key!==last) {since=Date.now();last=key;}
    if (Date.now()-since>65000 || errors.length) throw Error(JSON.stringify({r,errors}));
    if (r.mode==='ask' && !shots.has(r.act)) {
      shots.add(r.act);await p.waitForTimeout(600);await p.screenshot({path:path.join(out,r.act+'.jpg')}); continue;
    }
    if (r.x!=null) {
      if (mobile) await p.touchscreen.tap(r.x,r.y); else await p.mouse.click(r.x,r.y);
      clicks++;
    }
    await p.waitForTimeout(r.x==null || r.g==='kaimami' || r.g==='wataru' ? 180 : 45);
   }
   const result=await p.evaluate(ch=>{const c=JSON.parse(localStorage.getItem('genji:v1')).ch[ch];
     return {ending:Object.keys(c.endings),read:Object.keys(c.cleared),answers:document.querySelectorAll('.gj-picks li').length,passages:Object.keys(c.gen).length};},ch);
   console.log({profile,ch,clicks,games:games.size,result,errors});
   assert.equal(r.mode,'end');assert.equal(r.stage,view==='3d'?'3D':'絵巻（軽量）');
   assert.equal(acts.size,7);assert.equal(result.read.length,7);assert.equal(games.size,ch==='kiritsubo'?5:3);assert.ok(result.ending.includes(ch[0]+'-true'));
   assert.equal(result.passages,ch==='kiritsubo'?22:21);assert.deepEqual(errors,[]);
   await p.screenshot({path:path.join(out,ch+'-end.jpg')});
  } catch(e) {console.error(r,errors);await p.screenshot({path:path.join(out,ch+'-failed.jpg')});throw e;}
  await p.close();
 }
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
