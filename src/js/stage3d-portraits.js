/* 絵巻の肖像。単位は mm。顔面を横断面から起こし、目鼻・唇を同じ曲面に彫る。 */
(function (root) {
  'use strict';
  var T = root.THREE, G = root.GENJI;
  if (!T || !G) return;
  var PI = Math.PI, cache = {};
  // 頬の半幅、顎先の高さ、目の高さ、片目の半幅、開き、目尻、眉の弧、鼻の高さ、口幅、髪際
  var roles = {
    youngGenji: [67,-64,11,15.2,5.8,1.4,3,11,17,64],
    sozu:       [74,-76,13,14.7,4.1,-1.0,3,16,23,80],
    infant:     [73,-51,1,12,5,0,1.8,5,12,65],
    kata1:      [72,-65,12,14,5.7,-1.3,2.8,10,18,67],
    kata2:      [65,-77,17,14.6,4.3,2.5,5.3,15,19,74],
    warawabe1:  [66,-59,9,13.4,5.5,-1.1,3,9,15,63],
    koui:       [68, -69, 13, 14.5, 6.35, -1.3, 3.6, 12, 18, 70],
    fujitsubo:  [67, -71, 15, 15.4, 5.65, .55, 4.2, 12.6, 18.5, 73],
    kokiden:    [70, -71, 15, 15.3, 4.6, 3.5, 5.4, 14, 20, 74],
    haha:       [70, -73, 14, 13.7, 4.5,-1.6, 3.6, 14, 20, 71],
    myobu:      [67, -74, 14, 14.2, 5.1, 1.8, 4.4, 14, 19, 72],
    nyobo:      [72, -67, 13, 13.8, 5.2,-0.8, 3.1, 12, 19, 67],
    shonagon:   [72, -70, 15, 14.5, 4.9, 0.4, 3.1, 14, 21, 70],
    otona:      [68, -74, 14, 13.9, 4.7, 2.2, 4.1, 13, 19, 70],
    amagimi:    [69, -72, 14, 14.2, 4.4,-1.2, 3.5, 14, 20, 68],
    murasaki:   [67, -63,  9, 14.9, 6.3, -.35, 3.7, 10.6, 17, 66],
    inuki:      [71, -56,  7, 13.9, 6.0, 2.2, 3.1,  9, 16, 62],
    warawabe:   [70, -57,  7, 14.2, 6.1, 0.2, 3.7, 10, 16, 62],
    ichinomiya: [69, -60,  9, 14.4, 5.5, 1.8, 2.7, 10, 17, 63],
    wakamiya:   [72, -55,  3, 13.0, 6.9,-0.5, 2.1,  7, 14, 60],
    kata:       [69, -70, 14, 14.5, 5.4, 1.6, 4.0, 13, 18, 70]
  };
  function clamp(v) { return Math.max(0, Math.min(1, v)); }
  function fade(a, b, v) { var t = clamp((v-a)/(b-a)); return t*t*(3-2*t); }
  function gauss(x, y) { return Math.exp(-x*x-y*y); }
  // 顎下から頬に至る三つの断面の半幅、目の間隔、眉の高さと太さ、分け目、鬢の長さ。
  var contours = {
    youngGenji: [28,42,53,29,15,1.24,4,-37],
    sozu:       [35,49,62,30,16,1.8,  0,0],
    koui:       [25,38,50,28,18,.95,-2,-124],
    fujitsubo:  [26,39,51,29,19,1.02,3,-148],
    kokiden:    [32,45,56,28,15,1.48,0,-91],
    haha:       [30,43,55,30,19,1.1,-6,-102],
    myobu:      [28,41,52,27,17,1.2, 7,-125],
    nyobo:      [31,46,59,31,16,.9,-10,-86],
    shonagon:   [34,48,61,29,15,1.35,8,-117],
    otona:      [28,42,56,31,18,1.16,-9,-100],
    amagimi:    [30,44,54,28,21,.92,0,-74],
    murasaki:   [26,39,52,28.5,17,.9,7,-98],
    inuki:      [32,46,58,30,15,1.23,-6,-73],
    warawabe:   [29,44,56,31,18,.9,1,-82],
    warawabe1:  [26,40,51,27,15,1.05,8,-60],
    ichinomiya: [30,43,55,28,16,1.23,0,-39],
    wakamiya:   [34,49,62,31,15,1.05,-14,-33],
    infant:     [36,53,65,31,16,.55,3,-15],
    kata:       [30,42,54,30,18,1,4,-119],
    kata1:      [33,47,58,28,15,1.3,-8,-87],
    kata2:      [24,38,51,28,20,.9,9,-145]
  };
  // 上・下瞼の曲率と頂点の偏り、虹彩半径、折れ込み、眼窩の深さ、
  // 鼻根幅、小鼻の間隔、鼻先の高さ、口角、唇の厚み、耳の半高、頬骨の位置。
  var features = {
    youngGenji: [.78,.65,-.16,.18,6.61,2.3,3.5,7.9,6.1,-14,-1.9,4.4,18,34],
    sozu:       [.58,.91,-.13,.23,5.8,4.6,5.5,11,8.1,-18,-1.1,4,23,38],
    infant:     [.47,.48,.1,-.08,7.2,1.3,1.2,6.8,4.4,-10,-.3,5,12,29],
    wakamiya:   [.54,.58,.09,-.18,7.35,1.5,2,7.3,5.1,-11,-1.7,4.7,15,31],
    murasaki:   [.65,.81,-.10,.23,6.56,2.9,3.55,7.25,5.3,-12,-1.6,4.9,17,33],
    inuki:      [.59,.79,.24,-.12,6.42,2.2,2.6,8,5.8,-12,-2.8,4.3,16,34],
    warawabe:   [.63,.57,-.22,.05,6.9,1.9,2.8,7.3,5.4,-14,-.9,5,17,33],
    warawabe1:  [.88,.68,.28,.15,6.3,2.7,2.9,7,5.6,-13,-1.9,4.5,16,31],
    ichinomiya: [.82,.73,.14,-.2,6.35,1.7,3.6,8.3,6.2,-15,-.7,4.1,18,34],
    koui:       [.62,.8,-.14,.25,6.55,3.1,3.9,7.2,5.4,-12,-1.8,5.6,19,33],
    fujitsubo:  [.69,.74,-.03,.2,6.6,2.9,4.2,7.35,5.65,-15,-1.5,5.4,20,34],
    kokiden:    [1.1,.71,-.31,.33,6,2,4.8,8.5,6.4,-17,-.4,5.8,21,37],
    haha:       [.61,1.05,.27,-.13,6.15,4.1,4.7,10.1,7.8,-18,-.8,4.8,21,34],
    myobu:      [.86,.65,-.32,.27,6.1,3.5,4.4,8.1,6.4,-18,-2.2,5,19,34],
    nyobo:      [.52,.83,-.06,-.23,6.5,2.4,3.3,9.5,7.2,-14,-2.5,5.2,20,32],
    shonagon:   [.67,.97,-.26,.13,6.21,3.8,4.5,9,7.4,-16,-1.7,4.4,22,36],
    otona:      [.94,.72,.3,-.18,5.94,2.9,4.6,8.7,6.7,-17,-1,5.2,20,36],
    amagimi:    [.57,1.15,-.18,.28,6,4.5,5,9.6,7.2,-19,-1.6,4.2,22,35],
    kata:       [.73,.84,.19,.07,6.38,2.3,3.7,8.5,6.3,-15,-1.4,5.3,19,35],
    kata1:      [.56,.67,-.28,.11,6.45,3,3.4,9.3,6.8,-14,-2.3,5.7,18,32],
    kata2:      [1.02,.68,.12,-.27,5.9,3.6,4.3,7.8,6,-18,-.6,4.7,21,36]
  };
  // 『鴻門の会』の portrait_form と EYE_FORMS の考え方を、襟まで続く断面に適用。
  // 6つの幅補正は額・こめかみ・頬骨・下頬・下顎角・顎先の順（片側 mm）。
  // 他の値は頬骨の張り、頬の窪み、顎先の投影、鼻根、鼻先、小鼻、上瞼と下瞼の開き、
  // まぶたのかぶり、目の下の厚み、左右差。小鼻は肌の陰影にも同じ位置を使う。
  function planes(widths,crest,hollow,chin,root,tip,ala,upper,lower,hood,bag,asym) {
    return {widths:widths,crest:crest,hollow:hollow,chin:chin,root:root,tip:tip,
      ala:ala,upper:upper,lower:lower,hood:hood,bag:bag,asym:asym};
  }
  var forms={
    youngGenji: planes([1,1,0,1,0,-1],1,.2,.9,.5,-.3,-.15,.98,.82,.5,.45,.18),
    koui:       planes([1,0,1,3,1,-2],.8,-1.5,-.6,-.5,-.7,-.4,1.02,.83,.35,.5,-.35),
    fujitsubo:  planes([0,-1,0,0,-1,-3],1.75,.35,1.1,.75,.1,-.1,.96,.88,.54,.36,.36),
    kokiden:    planes([0,-1,2,-1,3,3],3.4,2.6,2,2,1.4,.9,.82,.69,1.25,.4,-.7),
    haha:       planes([0,-1,-1,3,4,2],1.1,-1.5,.4,.2,1.5,1.35,.75,.99,1.6,1.65,.75),
    shonagon:   planes([0,1,0,2,3,4],.8,-1.9,1.6,-.6,.2,1.6,.84,.79,1.25,1.1,-.65),
    amagimi:    planes([0,-2,1,-3,-3,-1],2.7,3.3,-1,1.1,2,.6,.66,.92,1.95,2.1,-.85),
    sozu:       planes([0,-2,0,1,1,3],2.3,1.7,2,.8,2.3,2,.72,.93,2,2.2,.8),
    myobu:      planes([0,1,1,-1,-2,0],2.1,2,.5,1.6,.4,-.4,.89,.74,.9,.8,.6),
    nyobo:      planes([0,1,-1,2,0,1],.6,-2.1,-.7,-.5,-1,.65,1.1,.85,.45,.7,-.36),
    otona:      planes([0,0,-1,0,2,-1],1.6,1,1.8,1,1,.35,.78,.85,1.1,.8,.42),
    kata:       planes([0,0,0,-1,0,-2],1.5,.75,.8,.65,0,0,.85,.82,.6,.4,.2),
    kata1:      planes([1,1,1,2,1,2],1,-1.3,.4,-.75,-.8,.85,1.08,.72,.55,.35,.35),
    kata2:      planes([0,-1,0,-3,-2,-2],2.3,2.1,1,1.8,1.5,-.6,.75,.83,1.2,.8,-.5),
    infant:     planes([0,0,0,2,2,0],0,-2,-1,-.6,-.8,-.3,.95,.96,.25,.3,0),
    wakamiya:   planes([1,0,-1,2,1,0],.2,-2.2,-1,-.85,-.45,.45,.97,.97,.3,.45,.12),
    ichinomiya: planes([0,1,-1,0,3,3],1.25,.5,1.6,1.15,.25,.8,.84,.68,.95,.45,-.34),
    murasaki:   planes([1,0,1,1,-1,-2],1.15,-.85,.25,.05,-.32,-.32,1.03,.83,.42,.5,-.23),
    inuki:      planes([1,0,-1,1,1,1],.65,-1.45,-.6,-.8,-.4,.6,.93,.91,.6,.3,.37),
    warawabe:   planes([0,1,1,0,-1,-2],.8,-.5,0,.3,-.2,.22,1.1,.66,.5,.36,.17),
    warawabe1:  planes([0,0,0,1,1,3],.4,-1,.5,-.25,.6,.7,.77,.96,.7,.55,-.32)
  };
  // 目頭から目尻へ。顔の彫りと瞬きのテクスチャを同じ断面から求める。
  function lid(p,t,lower) {
    var f=p.f, a=lower?1:0;
    return .45*(1-t)+(lower?p.form.lower:-p.form.upper)*p.eh*Math.pow(Math.max(0,1-t*t),f[a])*(1+t*f[a+2]);
  }
  function profile(look) {
    var name=look.person || 'infant', v=look.variant || 0;
    var id=(v && roles[name+v]) ? name+v : name;
    var r=roles[id] || roles.kata, c=contours[id] || contours.kata;
    var kid=r[1]>=-64, infant=id==='infant', baby=id==='wakamiya'||infant;
    var bones=anatomy[id]||anatomy.kata, form=forms[id]||forms.kata;
    var face=(features[id]||features.kata).slice();
    face[8]+=form.ala;
    return {id:id,bones:bones,form:form,f:face,w:r[0],chin:r[1],ey:r[2],ex:c[3],ew:r[3],eh:r[4],tilt:r[5],arch:r[6],
      nose:r[7],lip:r[8],hair:r[9],kid:kid,baby:baby,infant:infant,monk:id==='sozu',
      old:look.role==='ama'||look.role==='matron'||id==='sozu',contour:c,part:c[6],cut:c[7],
      my:bones[10],ny:face[9]};
  }
  // 役ごとの下顎角、下顎幅、頬の幅と高さ、こめかみ幅、
  // オトガイ・口元・頬上部の前後位置、頬の厚み、首幅、口の高さ。
  // 正面と側面のランドマークを別々に指定する。単位は mm。
  var anatomy = {
    youngGenji: [-37,49,65, -7,64,60,67,69, 4,27,-30],
    sozu:       [-54,65,74, -6,70,64,66,68, 3,38,-41],
    infant:     [-36,58,70, -9,71,53,64,71, 7,25,-28],
    wakamiya:   [-38,59,71, -9,70,55,66,71, 6,26,-26],
    ichinomiya: [-42,56,67, -5,66,63,68,68, 3,29,-32],
    murasaki:   [-37,49,64, -3,65,59,66,71, 5,25,-30],
    inuki:      [-38,55,70,-10,69,58,68,69, 6,27,-27],
    warawabe:   [-33,48,67,-11,68,60,65,72, 5,26,-29],
    warawabe1:  [-41,50,63, -3,64,57,67,68, 3,26,-31],
    koui:       [-39,50,64, -4,66,60,67,71, 4,28,-34],
    fujitsubo:  [-41,48,64,  0,64,63,68,70, 3,29,-36],
    kokiden:    [-49,57,70,  4,65,65,66,71, 2,32,-36],
    haha:       [-47,55,68,-10,66,60,65,68, 4,32,-39],
    myobu:      [-42,48,66,  2,62,61,69,71, 3,28,-36],
    nyobo:      [-46,59,71,-12,69,59,67,70, 6,33,-32],
    shonagon:   [-53,62,71, -7,66,63,68,69, 4,34,-37],
    otona:      [-47,51,65,  1,64,65,66,68, 2,30,-40],
    amagimi:    [-50,52,67,  3,62,60,63,67, 1,29,-39],
    kata:       [-41,50,67, -5,65,63,68,70, 4,30,-33],
    kata1:      [-43,57,71, -8,69,58,66,69, 5,31,-31],
    kata2:      [-49,49,64,  4,61,64,67,71, 2,28,-41]
  };

  // 襟から頭頂へ、輪ごとに前・横・後ろの高さを分けて補間する。
  // 顎下の折返しにも頂点を共有するため、首に接合線ができない。
  function sections(p) {
    var d=p.bones, n=d[9], h=p.chin, w=p.w, j=d[0], a=d[1], z=d[5];
    var base=p.kid?-108:-125, jaw=p.baby?5:8;
    var cheek=Math.max(j+22,d[3]), mid=(j+cheek)*.5;
    // 正中の高さ、側面の高さ、後頭部の高さ、半幅、前端、側面の奥行、後端
    var rings=[
      [base,base,base,n+9,n+2,-10,-n-18],
      [base+15,base+15,base+15,n+3,n,-9,-n-13],
      [h-16,j-34,j-32,n,n-2,-9,-n-14],
      [h-7,j-22,j-19,n+2,n+2,-8,-n-20],
      [h-2,j-13,j-10,n+(a-n)*.38,z-18,-7,-66],
      [h,j-6,j-2,n+(a-n)*.73,z-7,-6,-76],
      [h+4,j,j+5,a,z-1,-6,-81],
      [h+jaw+4,j+(mid-j)*.5,j+12,a+(d[2]-a)*.37,z,-7,-85],
      [p.my,mid,j+19,a+(d[2]-a)*.65,d[6],-8,-89],
      [p.ny,(mid+cheek)*.5,-11,a+(d[2]-a)*.86,(d[6]+d[7])*.5,-9,-92],
      [0,cheek,3,d[2]-.7,d[7],-10,-94],
      [19,20,20,(d[2]+d[4])*.5,d[7],-12,-95],
      [40,40,40,d[4],72,-12,-96],
      [66,66,66,w-5,68,-11,-90],[85,85,85,w-12,56,-11,-77],
      [101,101,101,w-26,39,-11,-61],[112,112,112,24,17,-12,-41],[117,117,117,0,-12,-12,-12]
    ];
    // 幅は輪を補間する前に入れ、下顎角から首へ、額から頭頂へなめらかに戻す。
    var w0=p.form.widths;
    var offsets=[0,0,0,0,w0[5]*.4,w0[5],w0[4],(w0[4]+w0[3])*.5,w0[3],
      (w0[3]+w0[2])*.5,w0[2],(w0[2]+w0[1])*.5,w0[1],w0[0]];
    offsets.forEach(function(dx,k){rings[k][3]+=dx;});
    return rings;
  }
  function interpolate(rows,t) {
    var i=Math.min(rows.length-2,Math.floor(t)), f=t-i;
    var a=rows[Math.max(0,i-1)],b=rows[i],c=rows[i+1],d=rows[Math.min(rows.length-1,i+2)];
    // 三次 B スプライン。輪の間で幅や高さを行き過ぎず、首筋に段を残さない。
    if(i===0)a=b.map(function(v,h){return 2*v-c[h];});
    if(i===rows.length-2)d=c.map(function(v,h){return 2*v-b[h];});
    var q=1-f;
    return b.map(function(value,k) {
      return (q*q*q*a[k]+(4-6*f*f+3*f*f*f)*value+(4-6*q*q+3*q*q*q)*c[k]+f*f*f*d[k])/6;
    });
  }
  function sculpt(p,x,y) {
    var ax=Math.abs(x), dx=ax-p.ex, dy=y-p.ey, ny=y-p.ny, my=y-p.my;
    var f=p.f, b=f[7], wing=ax-f[8], m=p.form;
    var bridge=gauss(x/b,(ny-13)/(p.ey-p.ny)*1.45)*p.nose*(p.baby?.42:p.old?.68:.59);
    bridge+=m.root*gauss(x/7,(dy-2)/18);
    var tipHeight=p.old?8.2:p.kid?5.4:6.4;
    var tip=p.nose*(.55*gauss(x/(b*.89),ny/tipHeight)+.24*gauss(wing/(b*.51),(ny+2)/3.6))
      -.62*gauss(wing/2.6,(ny+3)/1.8);
    tip+=m.tip*gauss(x/8.8,(ny-.6)/6.2)+.6*m.ala*gauss(wing/4.6,(ny+1)/4);
    tip-=.75*gauss((wing-3.8)/2.3,ny/4.8);
    // 若紫の小鼻は低く丸く。藤壺に似た鼻筋を残し、下端の強い段差を避ける。
    if(p.id==='murasaki'){
      tip=p.nose*(.47*gauss(x/(b*.95),ny/7.2)+.14*gauss(wing/(b*.56),(ny+1.6)/4.7))
        -.36*gauss(wing/2.4,(ny+2.8)/1.95);
    }
    var cheek=p.bones[8]*gauss((ax-f[13])/20,(y-p.bones[3])/17);
    // 頬骨直下の凹面と口の横の柔らかな膨らみを分離。幼児ではここに丸みを残す。
    cheek+=m.crest*.83*gauss((ax-43)/17,(y-p.bones[3])/19)
      -m.hollow*.72*gauss((ax-39)/19,(y-p.my*.78)/19)
      +Math.sign(x)*m.asym*gauss((ax-32)/18,(y+8)/33);
    var orbit=-f[6]*gauss(dx/21,dy/13)+3.2*gauss(dx/12,dy/7)+1.9*gauss(dx/19,(dy-12)/7);
    orbit+=m.hood*gauss(dx/16,(dy-8)/4.7)+m.bag*gauss(dx/15,(dy+8)/4.3)
      -.34*m.bag*gauss((dx-1)/17,(dy+12)/3.8);
    var t=dx/p.ew, d=-dy+t*p.tilt*.5;
    if(Math.abs(t)<1) {
      var upper=d-lid(p,t,false), lower=d-lid(p,t,true);
      orbit+=(1-t*t)*(.88*gauss(0,(upper+1)/1.85)-(.42+.21*m.hood)*gauss(0,(upper+f[5]+1)/1.65)+.66*gauss(0,(lower-1.5)/2));
    }
    var lips=gauss(x/p.lip,my/9)*(2.6+1.3*gauss(x/p.lip,(my-1.8)/2.2)+1.55*gauss(x/p.lip,(my+2.6)/2.2))
      -.46*gauss(x/2.4,(my-7)/4)-.56*gauss(x/12,(my+7)/3);
    lips+=m.chin*gauss(x/17,(y-p.chin-10)/9)-.8*gauss(x/14,(my+8)/3.1);
    return bridge+tip+cheek+orbit+lips+(p.kid?.8:1.3)*gauss(x/(p.contour[0]*.64),(y-p.chin-9)/8);
  }
  // 従来の顔の正面を 1mm 間隔で走査して外形と奥行きを得る。LOD 間も同じ基準を使う。
  function template(p) {
    var mesh=envelope(p,false), v=mesh.attributes.position, idx=mesh.index.array;
    var field=new Float32Array(161*181), width=new Float32Array(181);
    for(var i=0;i<idx.length;i+=3){
      var a=idx[i],b=idx[i+1],c=idx[i+2];
      var x=v.getX(a)*1000+80,y=v.getY(a)*1000+90,z=v.getZ(a)*1000;
      var dx=v.getX(b)*1000+80-x,dy=v.getY(b)*1000+90-y,dz=v.getZ(b)*1000-z;
      var ex=v.getX(c)*1000+80-x,ey=v.getY(c)*1000+90-y,ez=v.getZ(c)*1000-z;
      var det=dx*ey-dy*ex;
      if(det<=0)continue;
      for(var Y=Math.max(0,Math.ceil(y+Math.min(0,dy,ey)));Y<=Math.min(180,y+Math.max(0,dy,ey));Y++){
        for(var X=Math.max(0,Math.ceil(x+Math.min(0,dx,ex)));X<=Math.min(160,x+Math.max(0,dx,ex));X++){
          var u=((X-x)*ey-(Y-y)*ex)/det, w=((Y-y)*dx-(X-x)*dy)/det;
          if(u<0||w<0||u+w>1)continue;
          var k=Y*161+X;
          width[Y]=Math.max(width[Y],X-80);
          field[k]=Math.max(field[k],z+u*dz+w*ez);
        }
      }
    }
    mesh.dispose();
    depth.width=function(y){
      var i=Math.round(y)+90;
      return (width[i-4]+2*width[i-2]+3*width[i]+2*width[i+2]+width[i+4])/9;
    };
    return depth;
    function depth(x,y){
      x=Math.min(159,Math.max(0,80+x));y=Math.min(179,Math.max(0,90+y));
      var i=Math.floor(x),j=Math.floor(y),k=i+j*161,a=x-i,b=y-j;
      return (1-b)*((1-a)*field[k]+a*field[k+1])+b*((1-a)*field[k+161]+a*field[k+162]);
    }
  }
  // 虞美人の人体メッシュ。目・鼻下・口・顎の高さを役ごとに決め、頭頂と襟は動かさない。
  function guFace(p,source,ref) {
    var pos=new Float32Array(source.pos.length), uv=new Float32Array(source.v*2);
    var d=p.bones, w=p.form.widths;
    for(var i=0;i<source.v;i++){
      var x=source.pos[i*3]*1000, y=source.pos[i*3+1]*1000, z=source.pos[i*3+2]*1000;
      var ax=Math.abs(x), front=fade(0,52,z), neck=fade(-54,-88,y), side=fade(30,61,ax);
      var eye=gauss((ax-29.45)/23,(y-18)/16)*front;
      var lip=gauss(x/30,(y+40)/14)*front;
      var nose=gauss(x/14,(y+11)/17)*front;
      var chin=gauss(x/32,(y+69)/18)*front;
      var jaw=gauss((ax-46)/22,(y+43)/21)*fade(-10,28,z);
      var cheek=gauss((ax-43)/24,(y+3)/23)*front;
      var width=1+((d[4]+w[1]-65)*gauss(0,(y-36)/32)+(d[2]+w[2]-65)*gauss(0,y/24))/67;
      var X=x*(1+(width-1)*side)+Math.sign(x)*fade(0,11,ax)*(
        (p.ex-29.45+(ax-29.45)*(p.ew/14-1))*eye+
        (d[1]+w[4]-52)*.58*jaw+(p.lip/20-1)*ax*lip+(p.f[8]-7)*nose);
      var Y=y+front*((p.ey-18)*gauss(0,(y-18)/22)+(p.ny+14)*gauss(0,(y+14)/13)
        +(p.my+40)*gauss(0,(y+40)/15)+(p.chin+76)*gauss(0,(y+76)/16));
      Y+=eye*(p.tilt*(ax-29.45)/29+(y-18)*(p.eh/5.4-1))+jaw*(d[0]+45)*.5;
      var Z=z-12*fade(-26,55,z)+(d[7]-70)*.6*front+(p.nose-16)*nose+
        (d[6]-68)*lip+(d[5]-64)*chin+(p.form.crest-2)*cheek;
      // 耳とこめかみを元の髪の内側に収め、首の幅を各人の襟に合わせる。
      X*=1-.14*fade(56,82,ax)-.06*fade(38,78,y);
      X*=1+neck*(d[9]/44-1);
      Z+=neck*(-.18*z-2);
      X+=Math.sign(x)*fade(12,48,ax)*gauss(0,(y+39)/17)*1.8;
      if(Y>-76&&Y<74){
        // 頬骨から下顎への外形は役ごとの断面に沿わせる。
        var limit=ref.width(Y);
        var border=limit-15;
        if(Math.abs(X)>border){
          var distance=Math.abs(X)-border;
          var smoothEdge=border+16*Math.tanh(distance/16);
          X+=(Math.sign(X)*smoothEdge-X)*fade(-76,-44,Y)*fade(74,45,Y);
        }
      }
      // 広い頬では耳の付け根を鬢の内に戻し、こめかみへ滑らかにつなぐ。
      var temple=fade(43,65,Math.abs(X))*gauss(0,(Y+2)/22);
      X-=Math.sign(X)*temple*(p.id==='kokiden'?5.6:p.id==='nyobo'?4.4:1.4);
      var target=ref(X,Y);
      var fit=fade(17,48,z)*fade(18,46,target)*fade(61,36,Math.abs(X))*fade(-76,-57,Y)*fade(85,60,Y);
      // 眼窩の縁と輪郭を固定し、鼻・口・頬だけ人体メッシュの起伏を少し多く残す。
      var relief=fade(48,26,Math.abs(X))*fade(-63,-42,Y)*fade(26,6,Y);
      Z+=(target-Z)*fit*(.62+.28*eye+.08*nose-(p.id==='koui'||p.id==='fujitsubo' ? .205 : .14)*relief*(1-eye));
      pos.set([X*.001,Y*.001,Z*.001],i*3);
      var ty=Y+90;
      if(Y<-54)ty+=(14-ty)*fade(-54,-77,Y)*fade(67,32,Z);
      uv.set([.5+X/180,ty/220],i*2);
    }
    var g=new T.BufferGeometry();
    g.setAttribute('position',new T.BufferAttribute(pos,3));
    g.setAttribute('uv',new T.BufferAttribute(uv,2));
    g.setIndex(new T.BufferAttribute(source.idx,1));g.computeVertexNormals();g._gjShared=true;
    // 唇の合わせ目や鼻孔の内側に落ちる光をならし、頬から顎まで滑らかにつなぐ。
    var normals=g.attributes.normal,n=new T.Vector3(),base=new T.Vector3();
    for(i=0;i<source.v;i++){
      X=pos[3*i]*1000;Y=pos[3*i+1]*1000;Z=pos[3*i+2]*1000;
      n.fromBufferAttribute(normals,i);
      if(Y<-55){
        base.set(X,0,Z+10).normalize();
        n.lerp(base,.96*fade(-55,-78,Y)*fade(65,43,Z));
      }
      var sideLight=fade(35,55,Math.abs(X))*fade(0,38,Z)*fade(-63,-29,Y)*fade(48,23,Y);
      if(sideLight)n.lerp(base.set(X*.86,Y*.65,Z+9).normalize(),.76*sideLight);
      var blend=fade(57,32,Math.abs(X))*fade(35,60,Z)*fade(-68,-45,Y)*fade(60,34,Y);
      if(blend){
        base.set(ref(X-2,Y)-ref(X+2,Y),ref(X,Y-2)-ref(X,Y+2),4).normalize();
        n.lerp(base,blend*(.32+.57*fade(.72,.08,n.z)));
      }
      var seam=gauss(X/13,(Y-p.ny)/6)+gauss(X/16,(Y-p.my)/5);
      if(Z>55&&seam>.01)n.lerp(base.set(0,0,1),Math.min(.57,seam*.61));
      n.normalize();normals.setXYZ(i,n.x,n.y,n.z);
    }
    return g;
  }
  // 眼窩の奥に眼球の前面を置く。肌と共通の投影座標で元の瞼の形と瞬きを保つ。
  function cornea(p,side,ref) {
    var sphere=surface(26,16,function(u,v){
      var dx=(u-.5)*36, dy=(v-.5)*23, x=side*p.ex+dx,y=p.ey+dy;
      var z=ref(x,y)+.65-.012*dx*dx-.034*dy*dy-7*fade(.66,1,Math.max(Math.abs(2*u-1),Math.abs(2*v-1)));
      return [x,y,z,.5+x/180,(y+90)/220];
    });
    return sphere;
  }
  // 『鴻門の会』虞氏（heads.female.high、Blender Studio CC0）から採った前面の深さ。
  // x=0..50 mm（5 mm 刻み）。眼球の穴は上下の眼窩縁から補い、瞼は各役の形を残す。
  var guDepth = [
    [82,82,82,81,80,78,75,72,68,63,56], // y=50
    [83,83,83,82,81,80,78,75,72,68,60],
    [83,82,81,79,77,76,75,74,73,70,65],
    [83,80,75,74,74,74,74,74,71,67,62],
    [90,85,77,74,75,75,75,74,71,67,63],
    [97,93,83,79,77,76,76,75,73,71,67],
    [101,98,92,81,81,80,80,79,77,74,70],
    [92,87,85,81,81,82,81,81,79,75,69],
    [90,90,88,85,83,82,81,79,76,69,59],
    [90,89,86,83,81,80,77,73,65,54,37],
    [86,87,85,81,77,73,68,60,48,39,30],
    [85,84,82,78,72,65,55,39,28,17,10],
    [78,78,76,71,59,43,31,14,0,0,0]
  ];
  // 役ごとの目・鼻・口・顎に合わせて断面を再配置。絵付けや表情の座標は動かさない。
  function guRelief(p,x,y,z) {
    var side=Math.abs(x), u=side*29.4/p.ex;
    var v=y>p.ey?18+y-p.ey:y>p.ny?-10+28*(y-p.ny)/(p.ey-p.ny):
      y>p.my?-40+30*(y-p.my)/(p.ny-p.my):-75+35*(y-p.chin)/(p.my-p.chin);
    var lower=fade(0,-60,v);
    var mask=fade(50-12*lower,23-18*lower,u)*fade(50,32,v)*fade(-70,-52,v);
    if(!mask)return z;
    var row=interpolate(guDepth,(50-v)/10);
    var i=Math.floor(u/5), a=u/5-i;
    var b=1-a;
    var ref=(b*b*b*row[Math.abs(i-1)]+(4-6*a*a+3*a*a*a)*row[i]+
      (4-6*b*b+3*b*b*b)*row[i+1]+a*a*a*row[Math.min(10,i+2)])/6;
    var eye=gauss((side-p.ex)/20,(y-p.ey)/11);
    var lip=gauss(x/p.lip,(y-p.my)/9);
    return z+mask*(.60-.42*eye-.09*lip-.38*lower)*(ref-12-z);
  }
  function surface(n,m,fn) {
    var pos=[], uv=[], idx=[];
    for(var j=0;j<=m;j++) for(var i=0;i<=n;i++){
      var a=fn(i/n,j/m), k=j*(n+1)+i;
      pos.push(a[0]*0.001,a[1]*0.001,a[2]*0.001);
      uv.push(a[3],a[4]);
      if(i<n&&j<m)idx.push(k,k+1,k+n+1,k+1,k+n+2,k+n+1);
    }
    var g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(idx);g.computeVertexNormals();g._gjShared=true;return g;
  }
  function envelope(p,high) {
    var rows=sections(p), lastV, row;
    var mesh=surface(high?144:72,high?170:85,function(u,v){
      var a=(u-.5)*2*PI; a-=.59*Math.sin(a);
      var t=v*(rows.length-1);
      if(v!==lastV) {row=interpolate(rows,t);lastV=v;}
      var c=Math.cos(a),s=Math.sin(a),front=c>0;
      var x=row[3]*s, y=row[1]+(row[front?0:2]-row[1])*c*c;
      var z=row[5]+(row[front?4:6]-row[5])*Math.abs(c);
      if(front){
        var cheek=fade(5,8,t)*fade(14,11,t);
        z+=fade(0,.65,c)*(sculpt(p,x,y)*fade(5,7,t)+(6+p.bones[8])*(1-c)*cheek);
        if(!p.kid&&!p.monk){
          // 口元から顎先までの前後差を、顎下へも連続させる。
          z+=fade(3,6,t)*fade(10,6,t)*gauss(x/29,0)*(p.old?6:5);
          if(t>6)z+=fade(6,8,t)*(guRelief(p,x,y,z)-z);
          z+=fade(0,.6,c)*gauss((Math.abs(x)-32)/18,(y-p.my+1)/17)*(1.6+.25*p.form.hollow);
          // 虞氏の下顎角の絞りと顎裏の持ち上げを、各役の輪郭に沿って加える。
          x-=Math.sign(x)*fade(0,.48,c)*2.6*fade(26,46,Math.abs(x))*fade(-24,p.chin+9,y)*fade(4,6,t);
          y+=2.4*gauss((z-45)/19,x/29)*fade(2,4,t)*fade(7,5,t);
        }
        // 喉の左右から耳下へ走る筋を稜線にせず、ごく浅く起こす。
        z+=(p.kid?.4:1.35)*gauss((Math.abs(a)-.55-.14*t)/.19,(t-2.8)/2);
      }
      var uvY=(y+90)/220;
      if(t<6)uvY=.028+.025*fade(0,4,t)+(uvY-.053)*fade(4,6,t);
      return [x,y,z,front?.5+x/180:(x<0?.02:.98),uvY];
    });
    return mesh;
  }
  function face(p,high,source,ref) {
    if(!source)return expressionsMesh(p,envelope(p,high));
    return expressionsMesh(p,guFace(p,source,ref));
  }
  function expressionsMesh(p,mesh) {
    // 笑みを解くときは口角と頬を一緒に下げる。UV は変えず、発話も重ねる。
    var pos=mesh.attributes.position, neutral=pos.clone();
    for(var i=0;i<pos.count;i++){
      var x=Math.abs(pos.getX(i)*1000), y=pos.getY(i)*1000;
      if(pos.getZ(i)<.02)continue;
      var corner=gauss((x-p.lip)/8,(y-p.my)/6), cheek=gauss((x-32)/16,(y+11)/15);
      neutral.setY(i,pos.getY(i)-.001*((1-p.f[10])*corner+1.35*cheek));
      neutral.setZ(i,pos.getZ(i)-.0009*cheek);
    }
    mesh.morphAttributes.position=[neutral];
    return mesh;
  }
  function canvas(w,h) {
    var c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d');
  }
  function texture(ctx) {
    var t=new T.CanvasTexture(ctx.canvas);t.encoding=T.sRGBEncoding;t.anisotropy=4;t._gjShared=true;return t;
  }
  // 肌の色と陰影。原点は目の間の少し下。顔の立体形状と同じ座標で描く。
  function paint(p) {
    var ctx=canvas(512,624), w=ctx.canvas.width,h=ctx.canvas.height;
    ctx.scale(w/180,h/220);ctx.translate(90,130);
    ctx.fillStyle=p.monk?'#dfb492':p.id==='amagimi'?'#e8c2ac':p.old?'#f4cebc':p.kid?'#ffe0d2':'#ffdece';ctx.fillRect(-90,-130,180,220);
    function shade(x,y,rx,ry,color) {
      ctx.save();ctx.translate(x,y);ctx.scale(rx,ry);
      var g=ctx.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
    }
    function path(s,color,width) {
      var v=new Path2D(s);
      if(width){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.lineCap='round';ctx.stroke(v);}
      else {ctx.fillStyle=color;ctx.fill(v);}
    }
    // 襟の奥と顎下に落ちる影。首用の座標は顔の下端の外に取る。
    var shadow=ctx.createLinearGradient(0,76,0,86);
    shadow.addColorStop(0,'#79392700');shadow.addColorStop(.62,'#9c57442a');shadow.addColorStop(1,'#71302335');
    ctx.fillStyle=shadow;ctx.fillRect(-90,76,180,14);
    if(p.monk) {
      var stubble=ctx.createLinearGradient(0,-85,0,-54);
      stubble.addColorStop(0,'#4f403967');stubble.addColorStop(1,'#4f403900');
      ctx.fillStyle=stubble;ctx.fillRect(-90,-130,180,80);
    }
    shade(0,-p.ny-6,11,21,'#ffeedb8a');
    shade(0,-38,59,74,'#fff7ee95');
    shade(0,-p.ny+3,12,5,'#a950473b');
    shade(0,-p.ny-2,5,3,'#fff5df9a');
    shade(0,-p.my+7,13,4,'#983d3528');
    // 更衣、藤壺、若紫に共通する鼻根と唇の陰。若紫は頬の丸みを保つ。
    if(p.id==='koui'||p.id==='fujitsubo'||p.id==='murasaki'){
      shade(0,-p.ny-8,4,14,'#fff2df50');
      shade(0,-p.my+6,11,3.5,'#7e433426');
      [-1,1].forEach(function(side){
        shade(side*8,-p.ny-10,5,12,'#91493827');
        shade(side*(p.ex-6),-p.ey-4,14,8,'#6f3b3034');
        shade(side*34,-p.ey+12,18,7,'#fff6df35');
      });
    }
    if(p.id==='murasaki'){
      shade(0,-p.my-1,12,4,'#a7504932');
      shade(0,-p.ny+1,7,4,'#fff3df53');
    }
    if(!p.kid&&!p.monk){
      shade(0,-p.my+8,p.lip*.86,4.8,'#7b443324');
      shade(0,-p.ny+4,10,4.4,'#87433033');
      shade(0,-p.ny-13,4,17,'#fffbef52');
    }
    [-1,1].forEach(function(side){
      ctx.save();ctx.scale(side,1);
      shade(52,-p.ey+2,16,48,'#ba6c5123');
      shade(38,-p.ey+19,31,19,p.monk?'#ae6c4e28':p.baby?'#ff7c787a':p.old?'#d57a6842':'#ff889660');
      shade(p.f[8],-p.ny+2.6,p.f[7]*.36,1.47,p.kid?'#8d453f80':'#8d453fb0');
      shade(p.f[7],-p.ny-12,6,15,'#96493636');
      shade(p.f[8]+4,-p.ny,3,5,'#ab645330');
      if(!p.kid&&!p.monk){
        shade(p.f[7]+2,-p.ny-14,7,18,'#82493831');
        shade(39,-p.my-8,21,23,'#924c3d20');
        shade(33,-p.ey+14,18,8,'#fff4df38');
      }
      ctx.translate(p.ex,-p.ey);
      shade(0,-4,25,12,'#9d454a54');
      if(!p.kid&&!p.monk){
        shade(-p.ew*.73,-4,10,9,'#66352c35');
        shade(0,p.eh+2,p.ew,2.7,'#fff3dc3a');
        shade(1,p.eh+4,p.ew,2.4,'#9b58461f');
      }
      if(p.monk) {
        path('M-10 -10 Q-2 -12 10 -9','#79514162',.6);
        path('M2 9 Q12 8 17 4','#79514155',.65);
        path('M-16 28 Q-8 32 -5 45','#79514138',.9);
      }
      if(p.form.bag>1) {
        shade(0,10,18,4,'#88514520');
        path('M-10 7 Q-3 12 9 9','#9356474b',.52);
      }
      if(p.old) {
        shade(3,7,15,3,'#8b514342');
        path('M-13 21 Q-9 25 -7 34','#8b504536',.72);
        path('M12 2 L19 4','#8e574844',.52);
        path('M5 6 Q10 6 15 3','#9e564750',.58);path('M13 0 L18 1','#9e564745',.48);}
      shade(0,4,19,6,'#c26c6048');
      ctx.save();ctx.translate(0,-p.contour[4]+side*p.form.asym);
      // 眉頭・眉山・眉尻を左右の目の幅から独立して描く。
      var brows={
        youngGenji:'M-15 0 Q4 -6 17 -2 Q7 -3 -9 2 Q-15 3 -15 0',
        sozu:'M-17 -3 Q-4 -2 3 -4 Q13 -5 20 4 Q12 0 5 0 Q-16 2 -17 -3',
        koui:'M-13 -2 C-4 -5 10 -7 18 1 Q9 -4 -9 0 Q-14 1 -13 -2',
        fujitsubo:'M-14 -1 C-5 -5 8 -8 18 -1 Q10 -5 5 -4 Q-2 -3 -11 1 Q-14 1 -14 -1',
        kokiden:'M-15 2 Q-3 -1 9 -6 Q14 -7 21 -3 L12 -4 Q-9 5 -15 2',
        haha:'M-17 -2 C-12 -3 -7 -5 -1 -5 Q11 -6 18 4 Q8 -3 -2 -2 Q-16 2 -17 -2',
        murasaki:'M-13 -1 C-5 -5 8 -6 16 0 Q9 -3 3 -2.5 Q-3 -2 -10 1 Q-13 1 -13 -1',
        wakamiya:'M-11 -1 Q-2 -4 12 0 Q7 -.6 -8 1.4 Q-12 1 -11 -1',
        ichinomiya:'M-15 0 L8 -4 Q14 -4 16 -2 Q7 -2 -9 3 Q-15 3 -15 0',
        inuki:'M-12 1 C-6 -1 3 -8 14 -2 Q6 -3 -7 3 Q-11 4 -12 1',
        amagimi:'M-13 -4 Q6 -9 14 2 Q6 -5 -7 -1 Q-15 0 -13 -4',
        shonagon:'M-16 -1 Q5 -4 17 1 Q10 0 -11 2 Q-16 2 -16 -1',
        myobu:'M-16 1 Q7 -7 19 -6 Q9 -4 -9 2 Q-16 4 -16 1',
        nyobo:'M-12 -3 Q10 -5 16 3 Q7 -2 -8 0 Q-14 1 -12 -3',
        kata:'M-16 0 C-9 -2 9 -6 18 0 Q10 -4 -13 2 Z',
        kata1:'M-13 -2 Q6 -6 16 2 Q9 -1 -11 1 Z',
        kata2:'M-16 1 Q6 -9 18 -3 Q7 -6 -10 2 Z',
        warawabe:'M-12 -2 Q6 -5 14 1 Q6 -2 -10 0 Z',
        warawabe1:'M-13 0 Q7 -6 13 -1 Q4 -3 -11 2 Z',
        infant:'M-9 -1 Q3 -3 9 0 Q3 -1 -9 0 Z',
        otona:'M-14 1 C-5 -3 4 -3 9 -5 Q18 -5 20 -2 C10 -5 -12 5 -14 1'
      };
      ctx.scale(1,p.contour[5]);

      // 眉頭を落としすぎると無表情でも怒って見えるため、外側へ穏やかに寝かす。
      var browSlope={youngGenji:.06,koui:.056,murasaki:.065,inuki:.118,ichinomiya:.09,kokiden:.095,fujitsubo:.07,myobu:.11,otona:.08};
      ctx.rotate(browSlope[p.id]||0);
      var arch=p.arch, shape=brows[p.id]||'M-14 -1 Q6 '+(-arch*2)+' 17 0 Q8 '+(-arch)+' -10 2 Q-14 2 -14 -1';
      var ink=p.monk?'#433a34cf':p.infant?'#99776f45':p.old?'#62443ea8':p.id==='murasaki'?'#573736b0':p.kid?'#69473fa5':'#4a3032c8';
      path(shape,ink);
      ctx.clip(new Path2D(shape));
      for(var h=0;h<38;h++){
        var bx=-19+h;
        path('M'+bx+' 3 q2 -5 '+(3+h*.16)+' -10','#351d2152',.34);
      }
      ctx.restore();ctx.restore();
    });
    return texture(ctx);
  }
  // まぶたの縁、虹彩、唇は曲面の座標を使う。瞬きの各段階では虹彩を固定し、上瞼だけを下ろす。
  function expressions(p) {
    var g=canvas(512,1024);g.scale(2/3,2/3);
    function line(s,c,w) {
      var path=new Path2D(s);
      if(w){g.strokeStyle=c;g.lineWidth=w;g.lineCap='round';g.stroke(path);}
      else{g.fillStyle=c;g.fill(path);}
    }
    for(var i=0;i<8;i++) {
      g.save();g.translate(384,i*192+96);g.scale(6,6);
      [-1,1].forEach(function(side){
        g.save();g.scale(side,1);g.translate(p.ex,0);
        var k=i/7, upper='',lower='',crease='', outer='';
        for(var j=0;j<=32;j++) {
          var t=j/16-1,x=t*p.ew, base=-p.tilt*t*.5, bottom=lid(p,t,true)+base;
          var y=(lid(p,t,false)+base)*(1-k)+k*bottom;
          upper+=(j?' L':'M')+x+' '+y;
          lower=' L'+x+' '+bottom+lower;
          if(j>=5&&j<=30)crease+=(j===5?'M':' L')+x+' '+(y-p.f[5]*(1-t*t*.57));
          if(j>=19)outer+=(j===19?'M':' L')+x+' '+bottom;
        }
        var aperture=upper+lower+' Z';
        if(i!==7) {
          line(crease,p.baby?'#894f4642':p.kid?'#894f4670':'#894f46af',p.old?.74:.53);
          line(outer,'#995a54b0',.56);
          g.save();g.clip(new Path2D(aperture));
          var sclera=g.createRadialGradient(0,2,2,0,2,p.ew);
          sclera.addColorStop(0,'#fffbf2');sclera.addColorStop(.7,'#f2e2d7');sclera.addColorStop(1,'#c98779');
          g.fillStyle=sclera;g.fillRect(-18,-12,36,25);
          g.translate(-1.22,-.42);
          var r=p.f[4]*(p.id==='murasaki'?1.06:p.id==='ichinomiya'?.93:p.id==='koui'?1.07:p.id==='kokiden'?.94:1), iris=g.createRadialGradient(0,1,1,0,0,r);
          iris.addColorStop(0,'#372128');iris.addColorStop(.7,p.old?'#725042':p.id==='murasaki'?'#754632':p.id==='inuki'?'#915b39':'#814e35');iris.addColorStop(.92,'#402929');iris.addColorStop(1,'#221921');
          g.fillStyle=iris;g.beginPath();g.arc(0,0,r,0,PI*2);g.fill();
          for(var h=0;h<34;h++){
            g.rotate(PI/17);g.fillStyle=h%2?'#ffdb9850':'#240d145a';g.fillRect(r*.51,0,r*(.19+.16*Math.sin(h*7)),.19);
          }
          g.fillStyle='#1d141b';g.beginPath();g.arc(0,-.3,r*(p.kid?.62:.55),0,PI*2);g.fill();
          g.translate(1.22,.42);line(upper,'#39212265',3.4);
          if((!p.kid&&!p.monk)||p.id==='murasaki'){
            // 上瞼が白目と虹彩に落とす影。閉じる途中も同じ輪郭で切り抜く。
            var shadow=g.createLinearGradient(0,-p.eh,0,p.eh);
            shadow.addColorStop(0,'#371d1a88');shadow.addColorStop(.64,'#56302918');shadow.addColorStop(1,'#69393000');
            g.fillStyle=shadow;g.fillRect(-18,-12,36,25);
          }
          g.fillStyle='#fffcf4';g.beginPath();g.ellipse(-1.22-side*2,-1.65,1.1,.87,.2,0,PI*2);g.fill();
          g.fillStyle='#ffedcdb0';g.beginPath();g.arc(-1+side*2,2.4,.44,0,PI*2);g.fill();
          g.restore();
        }
        line(upper,p.infant?'#85564c':'#382124',p.monk||p.infant?.79:p.kid?.97:1.19);
        g.restore();
      });
      g.restore();
    }
    return texture(g);
  }
  function lips(p) {
    var g=canvas(192,512);g.scale(.5,.5);
    for(var i=0;i<8;i++) {
      g.save();g.translate(192,64+i*128);g.scale(p.lip/18*6,p.f[11]);
      // 上唇の山の幅、高さ、谷の深さ、下唇の張り。口角は立体側と共通。
      var form={
        sozu:[8,2.7,2.2,8],youngGenji:[5,3.6,2.1,10],
        infant:[4,4.6,2.9,13],wakamiya:[4,3.8,2.5,12],ichinomiya:[7,3.3,2.8,9],
        murasaki:[4.4,4.2,2.2,11],inuki:[6,3.6,3,10],warawabe:[5,4,3,12],warawabe1:[4,3.6,2.1,9],
        kata:[6,4,2.9,10],kata1:[5,4.1,2.7,12],kata2:[7,3.5,2,9],
        koui:[4,4.5,2.3,12],fujitsubo:[4.8,4.25,2.25,11],kokiden:[6,4.3,2,11],
        haha:[7,3,2.6,9],shonagon:[7,3.7,3,11],amagimi:[8,2.8,2.5,8],
        nyobo:[5,3.9,3,13],myobu:[4,3.7,2.2,10],otona:[6,3.7,2,9]
      }[p.id]||[5,3.5,2.5,11];
      var d=i*.62, corner=p.f[10], peak=form[0], height=-form[1], valley=-form[2];
      function fill(s,c) {g.fillStyle=c;g.fill(new Path2D(s));}
      var left='M-18 '+corner, right=' 18 '+corner;
      var top=left+' C-12 -1 '+(-peak-3)+' '+height+' '+(-peak)+' '+height+
        ' Q-2 '+height+' 0 '+valley+' Q2 '+height+' '+peak+' '+height+
        ' C'+(peak+3)+' '+height+' 12 -1'+right+' Q0 3 -18 '+corner;
      var color=p.monk?['#ad7162','#d39280']:p.id==='murasaki'?['#b86f6a','#e39991']:p.kid?['#bd796b','#e29987']:
        p.id==='kokiden'?['#902e41','#c14e57']:p.old?['#9e5752','#c77a6c']:
        p.id==='koui'?['#b65967','#e7868d']:['#b45259','#de7779'];
      fill(top,color[0]);
      fill(left+' Q0 '+(d*2+form[3])+right+' Q0 2 -18 '+corner,color[1]);
      fill(left+' Q-4 -1 0 -.25 Q5 -1'+right+' Q0 '+(d*2+1.6)+' -18 '+corner,'#72343b');
      if(form[3]>=10)fill('M-5 '+(d+2.2)+' q5 1.8 10 0 q-4 3 -10 0','#ffdbbe65');
      g.restore();
    }
    return texture(g);
  }
  function silk() {
    var g=canvas(512,512);
    for(var x=0;x<512;x++){
      var k=Math.round(33+7*Math.sin(x*.16)+5*Math.cos(2.7*x)+4*Math.sin(x*.051));
      g.fillStyle='rgb('+k+','+(k-4)+','+(k+2)+')';g.fillRect(x,0,1,512);
    }
    var shine=g.createLinearGradient(0,0,0,512);
    shine.addColorStop(0,'#9d92b230');shine.addColorStop(.17,'#5b4b6300');shine.addColorStop(.27,'#b6a6bd28');shine.addColorStop(.4,'#554e6400');shine.addColorStop(1,'#14101955');
    g.fillStyle=shine;g.fillRect(0,0,512,512);
    return texture(g);
  }
  // 髪の表面。額から後頭部に回るにつれ分け目が閉じ、襟足へ流れる。
  function hairPoint(p,a,v) {
    var b=Math.abs(a),c=Math.cos(a), short=p.baby||(p.id==='ichinomiya'||p.id==='youngGenji');
    var length=p.infant?9:short?36:p.id==='amagimi'?153:p.id==='murasaki'?225:p.kid?160:215;
    var hairline=p.hair-39*b*b-4*Math.exp(-Math.pow((a-p.part/67)/.14,2));
    if(p.old) hairline+=3*Math.sin(a*3)+3.5*gauss((a+.32)/.33,0);
    if(p.id==='fujitsubo') hairline-=11*gauss((a-.18)/.37,0);
    if(p.id==='koui') hairline-=6*gauss((a+.44)/.33,0);
    if(p.id==='nyobo') hairline-=9*gauss((a-.36)/.42,0);
    if(p.id==='myobu') hairline-=10*gauss((a+.26)/.35,0);
    if(p.id==='amagimi') hairline+=5*gauss(a/.6,0);
    if(p.id==='kokiden') hairline+=5*gauss(a/.46,0);
    if(p.kid&&!short) hairline=p.id==='murasaki'
      ? 65+11*gauss((a-.16)/.41,0)-8*b*b
      : p.id==='inuki'?50:47;
    if(p.baby) hairline=(p.infant?83:56)-30*b*b;
    var edge=hairline+(-length-hairline)*fade(.69,1.5,b);
    if(short) edge=Math.max(edge, -length+fade(.91,1.42,b)*fade(2.22,1.52,b)*(length+26));
    if(b>1.15)edge-=(short?1:9)*Math.cos(17*a+1.7);
    var f=Math.max(0,25-edge)/(Math.max(0,25-edge)+151);
    var q=f>0?1-clamp(v/f):0, t=(1-clamp((v-f)/(1-f)))*Math.acos(clamp((Math.max(25,edge)-25)/100));
    var r=Math.sin(t), top=Math.cos(t), ridge=p.baby?1.3:3.5;
    var x=(p.w+(p.baby?9:short?8:6))*r*Math.sin(a)*(1+(short?-.07:.17)*q*q);
    var y=25+(p.baby?103:99)*top+(edge-25)*q;
    if(!short){
      var volume=p.id==='kokiden'?6:p.id==='haha'?4:p.id==='nyobo'?3:p.id==='fujitsubo'?2:0;
      x+=volume*r*Math.sin(a)*fade(-15,48,y);
      y+=volume*top;
    }
    var z=-11+r*c*(c>0?(p.baby?96:short?92:90):95)-q*q*(short?3:74);
    if(!short) {
      // 襟足は背中の束へすぼめ、肩の後ろに切り口が浮かないようにする。
      var nape=fade(1.34,2.55,b)*fade(-46,-191,y);
      x*=1-.51*nape;
      z+=nape*39;
      y+=nape*11*Math.sin(11*a);
    }
    var part=x-p.part*fade(-70,60,z), roots=fade(48,105,y)*fade(-72,-12,z);
    var sweep=Math.atan2(x-p.part,Math.max(4,z+12))+.24*Math.sin(t*1.7+a*.7);
    var flow=(.72*Math.sin(21*sweep+q*3)+.32*Math.sin(43*sweep)+.17*Math.sin(87*sweep))*r;
    var lift=roots*ridge*(Math.exp(-Math.pow((Math.abs(part)-22)/17,2))-.85*Math.exp(-part*part/13));
    return [x+flow*Math.sin(a), y+lift+flow*top, z+flow*c, u01(a)+.035*Math.sin(t*2+a), .15+.83*v];
  }
  function u01(a){return (a+PI)/(2*PI);}
  function coiffure(p,high) {
    return surface(high?180:96,high?42:24,function(u,v){return hairPoint(p,(u-.5)*2*PI,v);});
  }
  // 毛束の進行方向と法線から幅方向を求める。根元は内側、毛先は細く独立させる。
  function locks(p,high) {
    var parts=[],rand=G.S3K.rng(343+Math.round(p.hair*11+p.ey*7)), n=high?24:13;
    function tuft(points,width,seed,fine) {
      var curve=new T.CatmullRomCurve3(points.map(function(pt){return new T.Vector3(pt[0],pt[1],pt[2]);}));
      var last,pt,axis,normal;
      parts.push(surface(fine?2:high?6:4,fine?12:n,function(u,v){
        var t=1-v,k=u-.5;
        if(last!==v){
          pt=curve.getPoint(t);last=v;
          normal=new T.Vector3(pt.x*(pt.z>26?.51:.92),Math.max(0,pt.y-25)*.81,pt.z+11).normalize();
          axis=new T.Vector3().crossVectors(normal,curve.getTangent(t)).normalize();
        }
        var w=width*(.07+.93*fade(0,.35,t))*(1-.995*Math.pow(t,fine?1.6:3));
        var raised=w*(.06+.012*Math.sin(u*28))*(1-4*k*k);
        var a=pt.clone().addScaledVector(axis,k*w).addScaledVector(normal,raised);
        return [a.x,a.y,a.z,seed+u*.047,.1+.88*v];
      }));
    }
    [-1,1].forEach(function(sd){
      var cut=p.cut, short=p.baby||(p.id==='ichinomiya'||p.id==='youngGenji');
      if(p.id==='youngGenji'||p.id==='ichinomiya') {
        // 毛根を生え際の面に沿わせ、こめかみから烏帽子の中まで流す。
        for(var m=0;m<(high?64:32);m++){
          var rootAngle=sd*(.02+1.32*(m+rand())/(high?64:32)), strand=[];
          var fall=rand()*2+(Math.abs(rootAngle)>1?rand()*4:0);
          for(var h=0;h<=7;h++){
            var frac=h/7, a0=rootAngle+sd*.24*frac, point=hairPoint(p,a0,.39*frac);
            var relief=.36+.81*Math.sin(frac*PI);
            point[0]+=Math.sin(a0)*relief;point[1]-=fall*(1-frac)*(1-frac);
            point[2]+=Math.cos(a0)*relief;
            strand.unshift(point);
          }
          tuft(strand,m%4===0?4.1:1.05,rand()*.9,true);
        }
      }
      if(!short){
        if(p.old||p.id==='fujitsubo'){
          for(var l0=0;l0<10;l0++) {
            var offset=l0*1.32, swing=p.id==='haha'?-14:p.id==='shonagon'?11:p.id==='amagimi'?-5:6;
            var rootX=swing+sd*offset;
            tuft([[rootX,93,35],[rootX+sd*9,76,63],[sd*39+swing*.43,66-l0*.7,65-l0*.32],
              [sd*(56+offset*.65),40,50-offset],[sd*(64+offset*.62),2,35-offset],
              [sd*(67+offset*.64),cut*(1.25+rand()*.47),30-offset]],l0%3===0?8:1.8,rand()*.92,l0%3!==0);
          }
        }
        // 片側の鬢を耳の前へ流し、反対側は頬の輪郭が見えるようにする。
        var sweepSide={koui:-1,fujitsubo:1,myobu:-1,nyobo:1,otona:-1,kata:1,kata1:-1,kata2:1,murasaki:1};
        if(sweepSide[p.id]===sd){
          var sway=p.id==='koui'?9:p.id==='myobu'?13:p.kid?5:7;
          for(var l1=0;l1<(high?7:3);l1++){
            var drift=l1*1.18, reach=cut*(.66+.31*rand());
            tuft([[p.part+sd*11,94,42],[sd*38,66,63],[sd*(54+drift),38,56-drift],
              [sd*(59+drift),6,50-drift],[sd*(60-sway+drift),-43,53-drift],
              [sd*(58-sway+drift),reach,50+rand()*7]],l1===2?7:1.6,rand()*.85,l1!==2);
          }
        }
        // 後ろへ抜ける大きい流れ。分け目の左右で異なる弧を描く。
        for(var i=0;i<(high?18:10);i++){
          var f=i/(high?17:9), a=sd*(.80+f*1.98);
          var pts=[];
          for(var j=0;j<=9;j++){
            var u=j/9,angle=a+sd*(.12*Math.sin(PI*u)-.53*(1-u)*(1-u));
            var v=1-u*(.78+.21*randSeed(i,sd))-.02*(1-u);
            var pt=hairPoint(p,angle,v), bump=Math.sin(u*PI)*(1.6+2.6*randSeed(i,1))-1.1;
            pt[0]+=sd*bump*Math.abs(Math.sin(angle));pt[1]+=bump*Math.max(0,(pt[1]-25)/100);
            pt[2]+=bump*Math.cos(angle);pts.push(pt);
          }
          tuft(pts,13+rand()*8,rand()*.89);
        }
        for(var l=0;l<(high?9:4);l++){
          var end=cut-(l%3===0?40:0)+(rand()-.5)*70;

          var lock=[[p.part+sd*8,100,37],[sd*41,78,49],[sd*(55+l*.85),48,49-l*1.7],
            [sd*(60+l*.87),21,45-l*1.8],[sd*(62+l*.91),9+end*.35,42-l*1.7],
            [sd*(51+l*2.1+rand()*8),end,39+rand()*10-l*2.5]];
          tuft(lock,l<3?12:.75+rand()*2.5,rand()*.88,l>=3);
        }
      }
      if(p.kid&&p.id!=='ichinomiya'&&p.id!=='youngGenji'){
        var count=p.infant?7:p.baby?9:11;
        for(var j=0;j<count;j++){
          var a=(j+.35)/count, shift=p.baby?15:sd*5;
          var fringe=p.id==='murasaki'?9*gauss((sd*a-.28)/.29,0):p.id==='inuki'?7*sd*a:p.id==='warawabe1'?5*Math.sin(a*9):0;
          var end=p.infant?70+rand()*11:p.baby?45+8*Math.sin(a*4+sd)+rand()*7:
            (p.id==='murasaki'?58-13*a+8*sd*a:p.id==='inuki'?42:37)+5*Math.sin(a*4+sd)+rand()*5-11*Math.pow(a,5);
          end+=fringe;
          var x=sd*a*54;
          if(!p.baby)shift=sd*(7+5*Math.sin(a*4)) + p.part*.7;
          if(p.id==='murasaki')shift+=10;
          tuft([[p.part+sd*8,107,22],[x*.55+p.part*.62,91,51-7*a],[x*.86-shift*.22,70,70-18*a*a],
            [x,(end+66)*.5,76-22*a*a],[x+shift*(1-a*.56),end+2*Math.sin(j*1.82),78-23*a*a]],
            p.infant?1.2:p.baby?7:p.id==='murasaki'?5+(j%3===1?4:0):(j%3===1?17:9),rand()*.85,p.infant);
        }
      } else if(!short){
        for(var j=0;j<8;j++){
          var h=p.hair+2+j*3, w=sd*(1-j*.018);
          tuft([[p.part,h+5,57-j*2.4],[p.part+sd*18,h+3,66-2.6*j],[w*43,h-9,60-1.5*j],
            [sd*(58+j*.8),42,51-2*j],[sd*(65+j*1.3),3-j*5,38-2.9*j],
            [sd*(65+1.6*j),cut*(.51+rand()*.62),34-j*3]],j===0?2:6+rand()*5,rand()*.9);
        }
      }
    });
    function randSeed(i,side){return .5+.5*Math.sin(i*12.98+side*4.39);}
    var pos=[],uv=[],index=[];
    parts.forEach(function(part){
      var start=pos.length/3;
      Array.prototype.push.apply(pos,part.attributes.position.array);
      Array.prototype.push.apply(uv,part.attributes.uv.array);
      part.index.array.forEach(function(a){index.push(start+a);});
      part.dispose();
    });
    var combined=new T.BufferGeometry();
    combined.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    combined.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    combined.setIndex(index);combined.computeVertexNormals();combined._gjShared=true;
    return combined;
  }
  // 耳輪の隆起と耳甲介のくぼみを持つ左右の耳。
  function ear(p,side) {
    return surface(42,15,function(u,v){
      var a=u*2*PI,rad=1-v,y=Math.sin(a)*rad, z=Math.cos(a)*rad;
      var fold=4.2*gauss((rad-.81)/.14,0)+2.3*gauss((rad-.47)/.17,(y-.18)/.75);
      var bulge=8.5*fade(1,.73,rad)+fold-2*gauss(z/.35,y/.5);
      var temple=(p.bones[2]+p.bones[4])*.5;
      var x=temple-5+bulge-z*2.8+y*1.2-3.2*y*y;
      return [side*x,y*p.f[12]+4, -2+z*(10+2*y)-y*4,.5+.14*side,.054-.019*rad];
    });
  }
  function build(look,q,source) {
    var p=profile(look), key=p.id+'|'+(look.variant||0), high=q==='high';
    var data=cache[key];
    if(!data) data=cache[key]={ base:paint(p), eyes:expressions(p), lips:lips(p) };
    if(source&&!data.ref)data.ref=template(p);
    if(!data[q]) data[q]={skin:face(p,high,source,data.ref),hair:p.monk?null:coiffure(p,high),locks:p.monk?null:locks(p,high)};
    var group=new T.Group(), jaw={value:0}, blink={value:0};
    var mat=new T.MeshStandardMaterial({map:data.base,morphTargets:true,roughness:.77,side:source?T.FrontSide:T.DoubleSide});
    mat.onBeforeCompile=function(sh){
      sh.uniforms.eyePaint={value:data.eyes};sh.uniforms.lipPaint={value:data.lips};
      sh.uniforms.blink=blink;sh.uniforms.jaw=jaw;
      sh.uniforms.heights={value:new T.Vector2(p.ey,p.my)};
      sh.fragmentShader='uniform sampler2D eyePaint,lipPaint; uniform float blink,jaw; uniform vec2 heights;\n'+sh.fragmentShader.replace('#include <map_fragment>',
        '#include <map_fragment>\n'+
        'vec2 xy=vUv*vec2(180.,220.)-vec2(90.);\n'+
        'float e=xy.y-heights.x;float m=xy.y-heights.y;\n'+
        'vec4 eyes=texture2D(eyePaint,vec2(.5+xy.x/128.,1.-(floor(blink*7.+.5)+.5-e/32.)/8.));\n'+
        'vec4 lips=texture2D(lipPaint,vec2(.5+xy.x/64.,1.-(floor(jaw*7.+.5)+.5-m*6./128.)/8.));\n'+
        'if(abs(e)<14. && abs(xy.x)<60.) diffuseColor.rgb=mix(diffuseColor.rgb,pow(eyes.rgb,vec3(1.48)),eyes.a);\n'+
        'if(abs(m)<9. && abs(xy.x)<26.) diffuseColor.rgb=mix(diffuseColor.rgb,pow(lips.rgb,vec3(1.32)),lips.a);');
      sh.fragmentShader=sh.fragmentShader.replace('#include <aomap_fragment>','#include <aomap_fragment>\n reflectedLight.indirectDiffuse*=0.76+0.22*normal.z; reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(0.19,0.15,0.13)*max(0.,dot(normal,normalize(vec3(-0.7,0.52,0.65))));');
      if(source) {
        // 粗い首の面でも、顎の下から襟への影を画素単位でなだらかに落とす。
        sh.uniforms.landmarks={value:new T.Vector3(p.ex,p.ey,p.chin)};
        // 閉眼時は眼窩と眼球の境目をまたいで上瞼の丸みに沿う法線を使う。
        sh.vertexShader='varying vec3 localHead; uniform vec3 landmarks; uniform float blink;\n'+sh.vertexShader.replace('#include <defaultnormal_vertex>',
          'vec2 lid=(vec2(abs(position.x),position.y)*1000.-landmarks.xy);'+
          'float cover=smoothstep(.2,.95,blink)*(1.-smoothstep(.9,1.5,length(lid/vec2(16.,8.))))*smoothstep(.036,.055,position.z);'+
          'vec3 lidNormal=normalize(vec3(sign(position.x)*(.19+.016*lid.x),.031*lid.y,1.));'+
          'objectNormal=mix(objectNormal,lidNormal,cover);\n#include <defaultnormal_vertex>').replace('#include <begin_vertex>',
          '#include <begin_vertex>\n localHead=position*1000.;');
        sh.fragmentShader='varying vec3 localHead; uniform vec3 landmarks;\n'+sh.fragmentShader.replace('#include <color_fragment>',
          '#include <color_fragment>\n'+
          'vec3 h=localHead; vec2 orbit=(vec2(abs(h.x),h.y)-landmarks.xy-vec2(0.,4.))/vec2(18.,9.);'+
          'float recess=exp(-dot(orbit,orbit))*smoothstep(38.,58.,h.z);'+
          'float under=(1.-smoothstep(39.,63.,h.z))*smoothstep(-25.,8.,h.z)*exp(-pow(abs(h.y-landmarks.z+5.)/16.,2.));'+
          'diffuseColor.rgb*=vec3(1.)-vec3(.31,.36,.37)*under-vec3(.15,.20,.22)*recess;');
      }
    };
    mat.customProgramCacheKey=function(){return source?'gu-portrait':'heian-portrait';};
    var sway = null, coif = null;
    if(!cache.hair) { cache.hair=new T.MeshStandardMaterial({map:silk(),roughness:.56,side:T.DoubleSide,emissive:0x010101});cache.hair._gjShared=true; }
    if(!cache.locks) {
      cache.locks=cache.hair.clone();cache.locks.roughness=.45;cache.locks._gjShared=true;
      cache.down=cache.hair.clone();cache.down.transparent=true;cache.down.opacity=.42;cache.down._gjShared=true;
    }
    function add(g,m){var a=new T.Mesh(g,m);a.castShadow=true;group.add(a);return a;}
    var skin=add(data[q].skin,mat);
    if(!data.parts)data.parts=source?[cornea(p,-1,data.ref),cornea(p,1,data.ref)]:[ear(p,-1),ear(p,1)];
    data.parts.forEach(function(e){add(e,mat);});
    if(!p.monk) {
      if(!data.hairMat) {
        data.hairMat=cache.hair.clone();data.hairMat._gjShared=true;
        data.hairMat.color.setHex(p.id==='amagimi'?0xb8b7cb:p.id==='kokiden'?0x9285a4:p.kid?0xffdfce:0xede4ef);
        if(p.old)data.hairMat.emissive.setHex(p.id==='amagimi'?0x030304:0x010101);
      }
      var cap=add(data[q].hair,data.hairMat);
      var fringe=add(data[q].locks,p.infant?cache.down:cache.locks);
      coif=[cap,fringe];
      if(p.id==='murasaki') {
        // 頭頂は固定し、耳の下ほど扇状に広げる。共有の原形を変えず、影にも同じ形を使う。
        sway=[cap,fringe].map(function(mesh){
          var g=mesh.geometry.clone(), base=g.attributes.position;
          var fan=base.clone(), swing=base.clone();
          for(var i=0;i<base.count;i++){
            var x=base.getX(i), y=base.getY(i), w=fade(-.012,-.116,y);
            fan.setXYZ(i,x*(1+.18*w),y+.004*w,base.getZ(i)-.003*w);
            swing.setXYZ(i,x+.009*w,y+.029*x*w,base.getZ(i));
          }
          g.morphAttributes.position=[fan,swing];
          mesh.geometry=g;mesh.updateMorphTargets();
          mesh.material=mesh.material.clone();mesh.material.morphTargets=true;
          return mesh.morphTargetInfluences;
        });
      }
    }
    return {g:group,skin:skin,sway:sway,coif:coif,mats:[mat],jaw:jaw,eyeAtlas:data.eyes,blink:blink,lids:[]};
  }
  G.buildPortrait=build;
})(typeof window!=='undefined'?window:globalThis);
