// Muse の初見プレイで見つかった入力・原文送りを実際のクリックで再現する。
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
(async () => {
  const browser = await (process.env.WEBKIT ? webkit : chromium).launch();
  try {
    for (const [width, height] of [[1920,959],[540,1170],[390,844]]) {
      const touch = width < 600, errors = [];
      const p = await browser.newPage({viewport:{width,height}, hasTouch:touch, isMobile:touch});
      p.on('pageerror', e => errors.push(e.message));
      await p.addInitScript(() => localStorage.setItem('genji:v1', JSON.stringify({v:1,settings:{view:'2d',instant:true,classroom:true,bgm:false,sound:false},ch:{}})));
      await p.goto(pathToFileURL(path.resolve(__dirname,'..',process.argv[2] || 'index.html')).href);
      await p.locator('[data-gj=settings]:visible').first().click();
      for (const key of ['sound','bgm']) {
        await p.locator('.gj-switch[data-k='+key+']').click();
        const chip = p.locator('.gj-sndchip[data-gj='+key+']');
        assert.equal(await chip.getAttribute('aria-checked'),'true');
        assert.equal(await chip.locator('em').textContent(),'入');
        await p.locator('.gj-switch[data-k='+key+']').click();
        assert.equal(await chip.locator('em').textContent(),'切');
      }
      await p.keyboard.press('Escape');
      await p.evaluate(() => {
        const E = GENJI.Engine, ix = E._index('kiritsubo');
        E.start('kiritsubo');
        GENJI.UI.card(null);
        E._go(ix.keys[ix.keys.findIndex(k => ix.map[k].n.t === 'ask') - 1]);
      });
      await p.waitForTimeout(400);
      const rect = await p.locator('.gj-panel .gj-next').boundingBox();
      const tap = (x,y) => touch ? p.touchscreen.tap(x,y) : p.mouse.click(x,y);
      for (let i=0;i<6;i++) await tap(rect.x+rect.width/2,rect.y+rect.height/2);
      const result = await p.evaluate(() => {
        const E=GENJI.Engine, s=E._state();
        return [E._mode(),s.q,!!s.phase,!!s.hinted[s.node],document.querySelectorAll('.gj-opt.ng').length];
      });
      assert.deepEqual(result,['ask',0,false,false,0], width+'px 連打 '+result);
      await p.waitForTimeout(510);
      await p.locator('.gj-opt').first().click();
      assert.ok(await p.evaluate(() => !!GENJI.Engine._state().phase));
      const count = await p.evaluate(() => {
        const G = GENJI, ui = G.UI;
        let count=0;
        for (const ch of ['kiritsubo','wakamurasaki']) for (const g of G.chapters[ch].genbun) {
          ui.gen(G.chapters[ch],g);
          const b=document.querySelector('.gj-panel-body'), next=document.querySelector('.gj-panel .gj-next');
          let pages=0;
          while (ui.more()) {
            if (++pages>80) throw Error('原文を送れない '+g.id);
            ui.page();
          }
          const r=next.getBoundingClientRect();
          if (ui.more() || !next.textContent.includes('原文帳に綴じて次へ') || r.bottom>innerHeight+1 || !next.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))) throw Error('最終頁 '+g.id);
          const last=[...b.querySelectorAll('.gj-gen-bunpo button')].pop();
          if(last && last.getBoundingClientRect().bottom>b.getBoundingClientRect().bottom+1) throw Error('図鑑の下端 '+g.id);
          count++;
        }
        ui.toast('確認用',100);
        return count;
      });
      await p.waitForTimeout(400);
      assert.equal(await p.locator('.gj-toast').textContent(),'');
      assert.deepEqual(errors,[]);
      console.log(width+'×'+height+' 連打・設定・通知・原文'+count+'編 OK');
      await p.close();
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode=1; });
