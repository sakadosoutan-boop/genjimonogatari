/* 絵巻の肖像。単位は mm。顔面を横断面から起こし、目鼻・唇を同じ曲面に彫る。 */
(function (root) {
  'use strict';
  var T = root.THREE, G = root.GENJI;
  if (!T || !G) return;
  var PI = Math.PI, cache = {};
  // 頬の半幅、顎先の高さ、目の高さ、片目の半幅、開き、目尻、眉の弧、鼻の高さ、口幅、髪際
  var roles = {
    koui:       [68, -69, 14, 14.8, 5.9, -0.6, 3.6, 12, 18, 70],
    fujitsubo:  [67, -72, 15, 15.2, 5.3, 2.0, 4.8, 13, 19, 73],
    kokiden:    [70, -71, 15, 15.3, 4.6, 3.5, 5.4, 14, 20, 74],
    haha:       [70, -73, 15, 14.1, 4.8,-0.7, 3.6, 14, 20, 71],
    myobu:      [67, -74, 14, 14.2, 5.1, 1.8, 4.4, 14, 19, 72],
    nyobo:      [72, -67, 13, 13.8, 5.2,-0.8, 3.1, 12, 19, 67],
    shonagon:   [72, -70, 15, 14.5, 4.9, 0.4, 3.1, 14, 21, 70],
    otona:      [68, -74, 14, 13.9, 4.7, 2.2, 4.1, 13, 19, 70],
    amagimi:    [69, -72, 14, 14.2, 4.4,-1.2, 3.5, 14, 20, 68],
    murasaki:   [69, -59,  8, 14.6, 6.5, 1.1, 3.4,  9, 16, 66],
    inuki:      [71, -56,  7, 13.9, 6.0, 2.2, 3.1,  9, 16, 62],
    warawabe:   [70, -57,  7, 14.2, 6.1, 0.2, 3.7, 10, 16, 62],
    ichinomiya: [69, -60,  9, 14.4, 5.5, 1.8, 2.7, 10, 17, 63],
    wakamiya:   [69, -54,  4, 13.8, 6.3, 0.2, 2.7,  7, 15, 60],
    kata:       [69, -70, 14, 14.5, 5.4, 1.6, 4.0, 13, 18, 70]
  };
  function clamp(v) { return Math.max(0, Math.min(1, v)); }
  function fade(a, b, v) { var t = clamp((v-a)/(b-a)); return t*t*(3-2*t); }
  function gauss(x, y) { return Math.exp(-x*x-y*y); }
  function profile(look) {
    var id = look.person || 'wakamiya', r = (roles[id] || roles.kata).slice(), v = look.variant || 0;
    r[0] += v*1.5; r[1] += v*1.2; r[5] -= v*1.1;
    var kid = r[1] >= -60, baby = id === 'wakamiya';
    return { id:id, w:r[0], chin:r[1], ey:r[2], ex:kid?30:29, ew:r[3], eh:r[4], tilt:r[5], arch:r[6],
      nose:r[7], lip:r[8], hair:r[9], kid:kid, baby:baby, old:look.role==='ama'||look.role==='matron',
      my:baby?-27:kid?-29:r[1]*0.50, ny:kid?-13:-14, full:kid?1:look.role==='matron'?0.6:0.2 };
  }
  // 高さ、左右の半径、顔側の奥行き、後頭部。頭頂と顎先は丸く閉じる。
  function section(p,y) {
    var h = p.chin, w = p.w;
    var rows = [[h,0,49,49],[h+3,16,58,21],[h+9,27+p.full*3,62,0],
      [h+18,40+p.full*4,64,-31],[h+29,51+p.full*5,66,-58],
      [-6,w-4,69,-85],[15,w,70,-95],[40,w-1,72,-96],
      [66,w-4,68,-90],[85,w-12,56,-77],[101,w-26,39,-61],[112,24,17,-41],[117,0,-12,-12]];
    var i=0; while(i<rows.length-2 && rows[i+1][0]<y)i++;
    var a=rows[Math.max(0,i-1)], b=rows[i], c=rows[i+1], d=rows[Math.min(rows.length-1,i+2)];
    var step=c[0]-b[0], t=clamp((y-b[0])/step), out=[];
    for(var j=1;j<=3;j++) {
      var m=step*(c[j]-a[j])/(c[0]-a[0]), n=step*(d[j]-b[j])/(d[0]-b[0]);
      out.push(b[j]+t*(m+t*(3*(c[j]-b[j])-2*m-n+t*(m+n+2*(b[j]-c[j])))));
    }
    return out;
  }
  function sculpt(p,x,y) {
    var ax=Math.abs(x), dx=ax-p.ex, dy=y-p.ey, ny=y-p.ny, my=y-p.my;
    var bridge=gauss(x/9,(ny-12)/20)*p.nose*0.58;
    var tip=p.nose*(0.53*gauss(x/7.5,ny/7.5)+0.19*gauss((ax-6)/4,(ny+2)/4));
    var cheek=(2.5+1.5*p.full)*gauss((ax-34)/21,(y+8)/20);
    var orbit=-3.1*gauss(dx/21,dy/13)+2.5*gauss(dx/13,dy/6)+1.1*gauss(dx/19,(dy-12)/7);
    var lips=gauss(x/p.lip,my/9)*(2.1+0.8*gauss(0,(my-1.5)/2.5)+0.7*gauss(0,(my+2.5)/2.1));
    return bridge+tip+cheek+orbit+lips+1.5*gauss(x/16,(y-p.chin-9)/6);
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
  function face(p,high) {
    var lastY, row;
    return surface(high?144:72,high?106:55,function(u,v){
      var a=(u-.5)*2*PI,y=p.chin+(117-p.chin)*v;
      if(y!==lastY) {row=section(p,y);lastY=y;}
      var s=row,x=s[0]*Math.sin(a),c=Math.cos(a);
      var z=(s[1]+s[2])/2+(s[1]-s[2])/2*c;
      if(c>0) z+=fade(0,.65,c)*(sculpt(p,x,y)+8*(1-c)*fade(95,60,y)*fade(p.chin,p.chin+27,y));
      return [x,y,z,c>0?.5+x/180:0,(y+90)/220];
    });
  }
  function neck(p) {
    return surface(40,16,function(u,v){
      var a=2*PI*u,w=(p.kid?26:29)+13*Math.pow(1-v,3)+8*v*v;
      return [w*Math.sin(a),-118+v*99,w*1.12*Math.cos(a)-8-7*(1-v),0,0];
    });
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
    ctx.fillStyle=p.old?'#f4cebc':p.kid?'#ffe0d2':'#ffdece';ctx.fillRect(-90,-130,180,220);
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
    shade(0,-p.ny-6,11,21,'#ffeedb8a');
    shade(0,-38,59,74,'#fff7ee95');
    shade(0,-p.ny+3,12,5,'#a950473b');
    shade(0,-p.ny-2,5,3,'#fff5df9a');
    shade(0,-p.my+7,13,4,'#983d3528');
    [-1,1].forEach(function(side){
      ctx.save();ctx.scale(side,1);
      shade(52,-p.ey+2,16,48,'#ba6c5123');
      shade(38,-p.ey+19,31,19,p.old?'#d57a6842':'#ff889660');
      shade(6.5,-p.ny+2,3,1.45,'#8d453f99');
      shade(10,-p.ny,3,5,'#ab645330');
      ctx.translate(p.ex,-p.ey);
      shade(0,-4,25,12,'#9d454a54');
      if(p.old) {path('M5 6 Q10 6 15 3','#9e564750',.58);path('M13 0 L18 1','#9e564745',.48);}
      shade(0,4,19,6,'#c26c6048');
      ctx.save();ctx.translate(0,p.old?-17:-18);
      ctx.scale(p.ew/15,p.kid?.75:1);ctx.rotate((p.kid?.18:.138)-p.tilt*.042);
      var arch=p.arch;
      path('M-17 -1 Q-16 -2 -6 '+(-arch*.75)+' Q8 '+(-arch-2)+' 20 1 Q8 '+(-arch+.1)+' -6 '+(-arch*.75+2.5)+' Q-17 2 -17 -1',p.old?'#62443ea8':p.kid?'#69473f97':'#4a3032b8');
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
        g.save();g.scale(side,1);g.translate(p.ex,0);g.rotate(-p.tilt/(2*p.ew));g.scale(p.ew/15,p.eh/6);
        var k=i/7, top=-7.1+13.1*k, end=-0.6+1.1*k;
        var upper='M-15 1 C-10 '+top+' 8 '+(top-1+k)+' 15 '+end;
        var aperture=upper+' Q2 10 -15 1 Z';
        if(i!==7) {
          g.save();g.clip(new Path2D(aperture));
          var sclera=g.createLinearGradient(0,-6,0,6);
          sclera.addColorStop(0,'#b28b83');sclera.addColorStop(.48,'#fff7f1');sclera.addColorStop(1,'#fffdf7');
          g.fillStyle=sclera;g.fillRect(-16,-12,32,25);
          g.translate(-1.65,-.58);g.scale(15/p.ew,6/p.eh);
          var r=p.kid?7.1:p.old?6.05:6.65, iris=g.createRadialGradient(0,2,1,0,0,r);
          iris.addColorStop(0,'#382222');iris.addColorStop(.67,'#865040');iris.addColorStop(.88,'#42292a');iris.addColorStop(1,'#27191e');
          g.fillStyle=iris;g.beginPath();g.arc(0,0,r,0,PI*2);g.fill();
          g.fillStyle='#1f151c';g.beginPath();g.arc(0,-.6,r*.62,0,PI*2);g.fill();
          g.fillStyle='#fffaf0';g.beginPath();g.arc(side*2,-1.6,1.18,0,PI*2);g.fill();
          g.fillStyle='#fff2daaa';g.beginPath();g.arc(-side*1.9,2.6,.48,0,PI*2);g.fill();
          g.restore();
          line('M5 4.7 Q12 3.8 15 '+end,'#804b48ab',.55);
          line('M-11 '+(top*.45-1.6)+' Q1 '+(top*1.35-2.5)+' 13 '+(end-2),'#9c6157a9',.52);
        }
        line(upper,'#382124',p.kid?1.05:1.36);
        if (i<7) line('M8 '+(top*.58)+' Q13 '+(top*.29)+' 16 '+(end-1.1)+' Q15 '+(end+.6)+' 12 '+(end-.4),'#362127');
        g.restore();
      });
      g.restore();
    }
    return texture(g);
  }
  function lips(p) {
    var g=canvas(192,512);g.scale(.5,.5);
    for(var i=0;i<8;i++) {
      g.save();g.translate(192,64+i*128);g.scale(p.lip/18*6,p.kid?4.2:5.4);
      var d=i*.62, corner=p.old?-.9:-2.0;
      function fill(s,c) {g.fillStyle=c;g.fill(new Path2D(s));}
      fill('M-18 '+corner+' Q-9 -1 -5 -3.3 Q-3 -4.1 0 -2.9 Q3 -4.1 5 -3.3 Q10 -1 18 '+corner+' Q0 3 -18 '+corner,p.kid?'#bd796b':'#b45259');
      fill('M-18 '+corner+' Q0 '+(d*2+11)+' 18 '+corner+' Q0 2 -18 '+corner,p.kid?'#e29987':'#de7779');
      fill('M-18 '+corner+' Q-4 -1 0 -.25 Q5 -1 18 '+corner+' Q0 '+(d*2+1.6)+' -18 '+corner,'#72343b');
      fill('M-6 '+(d+2.2)+' q5 1.8 10 0 q-4 3 -10 0','#ffdbbe85');
      g.restore();
    }
    return texture(g);
  }
  function silk() {
    var g=canvas(512,512);
    for(var x=0;x<512;x++){
      var k=Math.round(28+6*Math.sin(x*.16)+5*Math.cos(2.7*x)+4*Math.sin(x*.051));
      g.fillStyle='rgb('+k+','+(k-4)+','+(k+2)+')';g.fillRect(x,0,1,512);
    }
    var shine=g.createLinearGradient(0,0,0,512);
    shine.addColorStop(0,'#9d92b230');shine.addColorStop(.17,'#5b4b6300');shine.addColorStop(.27,'#b6a6bd28');shine.addColorStop(.4,'#554e6400');shine.addColorStop(1,'#14101955');
    g.fillStyle=shine;g.fillRect(0,0,512,512);
    return texture(g);
  }
  function coiffure(p,high) {
    // 正中で髪を分け、耳の前から顎の外へ流す。童の前髪は短く切りそろえる。
    var fringe=p.kid&&p.id!=='ichinomiya', short=p.baby||p.id==='ichinomiya', length=short?58:p.id==='amagimi'?161:p.kid?193:198;
    return surface(high?168:100,high?44:30,function(u,v){
      var a=(u-.5)*PI*2, b=Math.abs(a),cos=Math.cos(a);
      var base=fringe?(p.baby?50:p.id==='murasaki'?44:37)+0.6*Math.sin(a*17)+2*Math.cos(5*a)+5*Math.sin(3*a)
        :p.hair-34*a*a-5*Math.exp(-a*a/.032);
      var edge=base+(-length-base)*fade(.715,1.54,b);
      if(b>1.35)edge-=6*Math.cos(21*a);
      var t=(1-v)*Math.acos(clamp((Math.max(25,edge)-25)/100)), w=p.w+6;
      var y=25+100*Math.cos(t), x=w*Math.sin(t)*Math.sin(a), z=-11+Math.sin(t)*cos*(cos>0?90:96);
      if(edge<25){
        var f=(25-edge)/(25-edge+151), q=clamp(v/f);
        t=(1-clamp((v-f)/(1-f)))*PI/2;
        y=25+100*Math.cos(t)+(edge-25)*(1-q);
        x=w*Math.sin(a)*Math.sin(t)*(1+0.17*(1-q)*(1-q));
        z=-11+Math.sin(t)*cos*(cos>0?90:96)-(1-q)*(1-q)*(short?2:70);
      }
      var part=Math.exp(-x*x/14)*fade(50,105,y)*(fringe?0:1);
      y-=2.2*part;
      var flow = Math.sin(a*82+v*2)*0.38+Math.sin(a*31-v*3)*0.55;
      x+=(x<0?-1:1)*fade(0,52,Math.abs(x))*flow;
      return [x,y,z,u,clamp((y+165)/290)];
    });
  }
  // 正中から流れる鬢と顔を縁取る後れ毛。童には眉上の短い房を重ねる。
  function locks(p,high) {
    var parts=[], child=p.kid&&p.id!=='ichinomiya', n=high?28:16;
    function ribbon(side,points,widths,seed) {
      var curve=new T.CatmullRomCurve3(points.map(function(a){return new T.Vector3(a[0],a[1],a[2]);}));
      parts.push(surface(high?6:3,n,function(u,v){
        var t=1-v, pt=curve.getPoint(t), d=widths.length-1, j=Math.min(d-1,Math.floor(t*d));
        var w=widths[j]+(widths[j+1]-widths[j])*(t*d-j), k=u-.5;
        return [side*(pt.x+w*k),pt.y,pt.z+1.5*(1-4*k*k)-w*k*.42,seed+.06*u,.47+.47*v];
      }));
    }
    [-1,1].forEach(function(sd){
      var off=p.kid?2:0, cut=p.id==='ichinomiya'?-42:p.baby?-53:p.id==='amagimi'?-91:p.kid?-87:-110;
      ribbon(sd,[[9,91,42],[43,73,44],[62,43,40],[67,8,31],[66,-17,30],[69,cut*.75,32],[70,cut,35]],
        [1,13,17,16,15,11,.3],.4);
      ribbon(sd,[[19,83,43],[46,63,46],[57,35,50],[60+off,9,45],[59+off,-10,46],[54+off,-29,45]],
        [1,6,6,4,2,.05],.65);
      if(child){
        for(var j=0;j<5;j++){
          var a=(j+.5)/5, end=(p.baby?46:p.id==='murasaki'?38:31)-4*a*a+sd*2*Math.sin(j+1);
          ribbon(sd,[[4+14*a,95,33],[5+25*a,79,62-6*a],[49*a,55,77-17*a*a],[51*a+sd*2,end,78-19*a*a]],
            [2,11,13,8+j%3],j*.115);
        }
      }
    });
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
  function build(look,q) {
    var p=profile(look), key=p.id+'|'+(look.variant||0), high=q==='high';
    var data=cache[key];
    if(!data) data=cache[key]={ base:paint(p), eyes:expressions(p), lips:lips(p), neck:neck(p) };
    if(!data[q]) data[q]={skin:face(p,high),hair:coiffure(p,high),locks:locks(p,high)};
    var group=new T.Group(), jaw={value:0}, blink={value:0};
    var mat=new T.MeshStandardMaterial({map:data.base,roughness:.77,side:T.DoubleSide});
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
      sh.fragmentShader=sh.fragmentShader.replace('#include <aomap_fragment>','#include <aomap_fragment>\n reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(0.22,0.17,0.16);');
    };
    mat.customProgramCacheKey=function(){return 'heian-portrait';};
    if(!cache.hair) { cache.hair=new T.MeshStandardMaterial({map:silk(),roughness:.56,side:T.DoubleSide,emissive:0x010101});cache.hair._gjShared=true; }
    function add(g,m){var a=new T.Mesh(g,m);a.castShadow=true;group.add(a);return a;}
    var skin=add(data[q].skin,mat);add(data.neck,mat);add(data[q].hair,cache.hair);
    add(data[q].locks,cache.hair);
    return {g:group,skin:skin,mats:[mat],jaw:jaw,blink:blink,lids:[]};
  }
  G.buildPortrait=build;
})(typeof window!=='undefined'?window:globalThis);
