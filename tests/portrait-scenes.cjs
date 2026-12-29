// 寄りを実際の舞台と配役で確認。STAGE_SHOTS=1 なら確認画像も残す。
const assert = require('node:assert/strict');
const path = require('node:path');
const scenes = [
  ['genji', 'sato', 'night', 'genji:naka:lie koremitsu:shimo:sit'],
  ['genji', 'soubou', 'dusk', 'genji:kaki:peek koremitsu:kakiL:peek amagimi:kami:pray'],
  ['myobu', 'seiryoden', 'night', 'mikado:kami:sit myobu:shimo:stand'],
  ['koui', 'kiritsubo', 'day', 'koui:naka:sit nyobo:shimoL:sit'],
  ['fujitsubo', 'seiryoden', 'day', 'mikado:kami:sit fujitsubo:misu:fan wakamiya:naka:sit:warawa'],
  ['murasaki', 'soubou', 'dusk', 'genji:kaki:peek koremitsu:kakiL:peek amagimi:kami:pray otona:nakaL:sit shonagon:nakaR:sit warawabe:sunoko:stand murasaki:to:run'],
  ['murasaki', 'soubou', 'dusk', 'genji:kaki:peek koremitsu:kakiL:peek amagimi:kami:sit otona:nakaL:sit shonagon:nakaR:sit murasaki:kamiR:stand warawabe:sunoko:stand'],
  ['mikado', 'seiryoden', 'dusk', 'mikado:kami:hold wakamiya:kami koui:naka:sit'],
  ['koui', 'seiryoden', 'night', 'koui:naka:lie mikado:naka:sit nyobo:shimoR:weep']
];
module.exports = async function portraitScenes(page) {
  for (const [id, stage, light, list] of scenes) {
    const cast = list.split(' ').map(item => {
      const [id, at, pose, age] = item.split(':');
      return {id, at, pose, age};
    });
    const name = [page.viewportSize().width, stage, id, cast.find(o => o.id === id).pose].join('-');
    const report = await page.evaluate(({id, scene}) => {
      const st = GENJI.Stage3D, s = st._state;
      st.setScene(scene);
      if (s.focusFig || s.focusOff) throw new Error('場面をまたいだ追尾 ' + id);
      const f = s.figs[id][0];
      st.focus(id, true);
      if (s.cam.t.distanceTo(s.goal.t) > 1e-5 || Math.abs(s.cam.az - s.goal.az) > 1e-5)
        throw new Error('前の節の構図が残った ' + id);
      st._settle();
      const cam = s.camera;
      const point = f.headWorld(new THREE.Vector3());
      const size = f.root.scale.x;
      const ray = new THREE.Raycaster();
      ray.camera = cam;
      const obstacles = [s.set.g];
      for (const key of s.order) {
        if (key !== id) for (const actor of s.figs[key]) obstacles.push(actor.root);
      }
      // 顔の左右と中央。透明な霞や影を除いて、他人や調度が前を塞いでいないか。
      const checks = [-.04, 0, .04].map(x => {
        const target = new THREE.Vector3(x * size, .015 * size, 0).applyQuaternion(cam.quaternion).add(point);
        const direction = target.clone().sub(cam.position);
        ray.far = direction.length() - .085 * size;
        ray.set(cam.position, direction.normalize());
        const hits = ray.intersectObjects(obstacles, true).filter(({object}) => {
          if (!object.isMesh || object.material.transparent) return false;
          for (let o = object; o; o = o.parent) if (!o.visible) return false;
          return true;
        });
        target.project(cam);
        return {x: target.x, y: target.y, hits: hits.length};
      });
      const sway = f.head.sway;
      const first = sway && sway[0][1];
      if (sway) st._settle(8);
      return {checks, moving: !!sway && first !== sway[0][1], panel:s.panel};
    }, {id, scene:{stage, light, season: light === 'night' ? 'summer' : 'spring', cast}});
    if (process.env.STAGE_SHOTS) {
      await page.screenshot({path:path.resolve(__dirname, '../test-output/portraits', name+'.png')});
    }
    assert.ok(report.checks.every(p => Math.abs(p.x) < 1 && p.y < 1 && p.y > 2 * report.panel - 1 && p.hits === 0), name + JSON.stringify(report));
    if (id === 'murasaki') assert.ok(report.moving, name + ' 若紫の毛先の揺れ');
  }
};
