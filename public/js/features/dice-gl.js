'use strict';

// Dessin des dés 3D : pierres gravées, runes lumineuses et éléments. WebGL 2, sans bibliothèque.
// `createDiceView(canvas)` renvoie null si l'appareil ne sait pas faire.
(() => {
  /** Par élément : deux teintes de pierre, veines, runes ; brillance ; force des veines. */
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const LOOKS = {
    stone: { dark: '#3a454e', light: '#7d8b95', vein: '#6f8493', rune: '#d9f0ff', shine: 0.25, veins: 0.12 },
    ember: { dark: '#1d1817', light: '#4d3b33', vein: '#ff5a14', rune: '#ffb347', shine: 0.2, veins: 1 },
    frost: { dark: '#1f4d6e', light: '#6fb0d2', vein: '#c9f1ff', rune: '#f2fcff', shine: 1, veins: 0.55 },
    storm: { dark: '#211e38', light: '#55507c', vein: '#8f9dff', rune: '#d5c8ff', shine: 0.5, veins: 0.9 },
    thorn: { dark: '#2b3126', light: '#66704f', vein: '#6f9a2f', rune: '#d3f77f', shine: 0.2, veins: 0.7 }
  };
  for (const look of Object.values(LOOKS)) for (const key of ['dark', 'light', 'vein', 'rune']) look[key] = rgb(look[key]);
  const ROCKS = Object.keys(LOOKS);
  for (const [name, { look }] of Object.entries(window.DICE_FINISHES)) LOOKS[name] = { ...look, ...Object.fromEntries(['dark', 'light', 'vein', 'rune'].map(key => [key, rgb(look[key])])) };
  const ORDER = Object.keys(LOOKS);

  const NOISE = `
    float hash(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
    float noise(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
      return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }`;
  const HEAD = '#version 300 es\nprecision highp float;\n';

  const DIE = [`${HEAD}
    layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNormal; layout(location=2) in vec2 aCell; layout(location=3) in float aEdge;
    uniform mat4 uView; uniform vec4 uTurn; uniform vec3 uAt; uniform float uSize;
    out vec3 vPos; out vec3 vNormal; out vec2 vCell; out float vEdge; out vec3 vWorld;
    vec3 turn(vec4 q, vec3 v){ vec3 t=2.*cross(q.xyz,v); return v+q.w*t+cross(q.xyz,t); }
    void main(){ vPos=aPos; vNormal=aNormal; vCell=aCell; vEdge=aEdge; vWorld=turn(uTurn,aPos)*uSize+uAt; gl_Position=uView*vec4(vWorld,1.); }`,
  `${HEAD}
    in vec3 vPos; in vec3 vNormal; in vec2 vCell; in float vEdge; in vec3 vWorld;
    uniform vec4 uTurn; uniform vec3 uEye, uDark, uLight, uVein, uRune; uniform sampler2D uSigns;
    uniform float uShine, uVeins, uGlow, uCrack, uDim, uTime, uKind, uSeed;
    out vec4 color;
    ${NOISE}
    vec3 turn(vec4 q, vec3 v){ vec3 t=2.*cross(q.xyz,v); return v+q.w*t+cross(q.xyz,t); }
    float ridge(vec3 p){ return 1.-abs(2.*noise(p)-1.); }
    void main(){
      vec3 p=vPos+uSeed*7.;
      float grain=noise(p*3.1)*.55+noise(p*8.3)*.3+noise(p*21.)*.15;
      vec2 mark=texture(uSigns,vCell).rg;
      // Arêtes usées : la lumière tourne autour d'elles, et la pierre y est ébréchée.
      float worn=1.-smoothstep(.0,.13,vEdge+(noise(p*6.)-.5)*.09);
      vec3 n=normalize(mix(normalize(vNormal),normalize(vPos),worn*.75));
      float veins=smoothstep(.86,.985,ridge(p*2.1+noise(p*4.)*.7));
      float cracks=smoothstep(.9,.97,ridge(p*1.7+11.+noise(p*5.)*.5))*uCrack;
      // Creux gravés et grain : le relief vient de la pente d'une hauteur.
      float h=grain*.05-mark.r*.07-cracks*.12-veins*.015;
      vec3 dx=dFdx(vPos),dy=dFdy(vPos),r1=cross(dy,n),r2=cross(n,dx);
      float det=dot(dx,r1); vec3 slope=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
      n=normalize(turn(uTurn,normalize(abs(det)*n-slope*.8)));
      vec3 view=normalize(uEye-vWorld), sun=normalize(vec3(-.45,.55,1.05)), fill=normalize(vec3(.8,-.6,.5));
      vec3 stone=mix(uDark,uLight,smoothstep(.2,.85,grain));
      if(uKind>3.5) stone=mix(stone,vec3(.27,.4,.13),smoothstep(.45,.75,noise(p*2.6)+worn*.3)*.8);   // mousse
      if(uKind>1.5&&uKind<2.5) stone=mix(stone,vec3(.86,.96,1.),worn*.55+smoothstep(.6,.9,noise(p*5.))*.25); // givre
      stone=mix(stone,uLight*1.25,worn*.35);
      float light=.30+.85*max(dot(n,sun),0.)+.22*max(dot(n,fill),0.);
      float gloss=pow(max(dot(n,normalize(sun+view)),0.),mix(18.,70.,uShine))*(.15+uShine*.9);
      float rim=pow(1.-max(dot(n,view),0.),3.);
      vec3 c=stone*light*(1.-cracks*.85)+gloss*vec3(1.,.98,.94)+rim*uVein*(.08+.35*uShine);
      // Autour du nombre, la pierre est polie et sombre : il se lit même sans lueur.
      float halo=mark.g*(1.-mark.r);
      c*=1.-halo*.5-mark.r*.6;
      if(uKind>1.5&&uKind<2.5) c*=1.-halo*.68; // la glace est claire : sans cela, ses chiffres s'y perdent
      // Lueurs : veines, puis runes. La foudre vacille, la braise respire.
      float pulse=1.;
      if(uKind>2.5&&uKind<3.5) pulse=.65+.7*step(.72,noise(vec3(uTime*13.,uSeed,2.)))+.2*noise(p*3.+uTime*4.);
      else if(uKind>.5&&uKind<1.5) pulse=.75+.5*noise(p*1.5+vec3(0.,0.,-uTime*.9));
      float lit=uGlow*(1.-uCrack*.75);
      c+=uVein*veins*uVeins*pulse*(.25+lit*.9)*(1.-mark.g*.85);
      c+=uRune*mark.r*(.42+lit*.85+uCrack*.35)+uVein*halo*halo*lit*.3*pulse;
      c=mix(c,vec3(dot(c,vec3(.3,.6,.1)))*.45,uDim);
      color=vec4(c/(1.+max(max(c.r,c.g),c.b)*.12),1.);
    }`];

  // Le sol : disque de pierre, cercle de runes qui se remplit, ombres et reflets des dés.
  const FLOOR = [`${HEAD}
    layout(location=0) in vec2 aPos; uniform mat4 uView; uniform float uRadius; out vec2 vAt;
    void main(){ vAt=aPos*uRadius*1.35; gl_Position=uView*vec4(vAt,0.,1.); }`,
  `${HEAD}
    in vec2 vAt; uniform float uRadius,uProgress,uAlpha,uTime,uQuiet; uniform vec3 uGlowColor; uniform vec4 uDice[12]; uniform vec4 uLights[12]; uniform int uCount; uniform sampler2D uRunes;
    out vec4 color; ${NOISE}
    void main(){
      float far=length(vAt), R=uRadius*1.08, outer=uRadius*1.3;
      float disc=1.-smoothstep(outer-.06,outer,far);
      float grain=noise(vec3(vAt*1.3,1.))*.6+noise(vec3(vAt*6.,2.))*.4;
      vec3 c=mix(vec3(.055,.09,.115),vec3(.12,.175,.21),grain);
      float a=disc*.94;
      float turnAt=atan(vAt.x,vAt.y)/6.2831853; turnAt=turnAt<0.?turnAt+1.:turnAt;
      float band=(far-R)/(outer-R);
      if(band>0.&&band<1.){
        float mark=texture(uRunes,vec2(turnAt*2.,1.-band)).r, lit=1.-smoothstep(uProgress-.01,uProgress+.01,turnAt);
        c+=uGlowColor*mark*(.16+lit*(.9+.25*sin(uTime*5.+turnAt*40.)));
      }
      float line=smoothstep(.035,.0,abs(far-R))+smoothstep(.035,.0,abs(far-outer+.08)); c+=uGlowColor*line*(.18+.4*uProgress);
      c=mix(c,vec3(.08,.13,.16),uQuiet*step(0.,band)*.8);
      float shade=0.; vec3 glow=vec3(0.);
      for(int i=0;i<uCount;i++){ vec4 d=uDice[i];
        float high=max(d.z-d.w*.7,0.); vec2 off=vAt-d.xy-vec2(.32,-.38)*(high+.45);
        shade=max(shade,(1.-smoothstep(d.w*.35,d.w*(1.15+high*.22),length(off)))*.78/(1.+high*.22));
        glow+=uLights[i].rgb*uLights[i].a*exp(-dot(vAt-d.xy,vAt-d.xy)/(d.w*d.w*2.6))/(1.+high); }
      c=c*(1.-shade)+glow*disc*.55;
      color=vec4(c*a,a)*uAlpha;
    }`];

  // Peint un plateau à plat dans sa texture.
  const PLATE = `${HEAD}
    layout(location=0) in vec2 aPos; out vec2 vUv;
    void main(){ vUv=aPos*.5+.5; gl_Position=vec4(aPos,0.,1.); }`;

  // aForm : figure (0 étincelle, 1 brume, 2 étoile, 3 bulle, 4 feuille) et angle.
  const SPARK = [`${HEAD}
    layout(location=0) in vec4 aAt; layout(location=1) in vec4 aColor; layout(location=2) in vec2 aForm; uniform mat4 uView; uniform float uScale; out vec4 vColor; flat out vec2 vForm;
    void main(){ gl_Position=uView*vec4(aAt.xyz,1.); gl_PointSize=max(1.,aAt.w*uScale/gl_Position.w); vColor=aColor; vForm=aForm; }`,
  `${HEAD}
    in vec4 vColor; flat in vec2 vForm; out vec4 color;
    void main(){ vec2 q=(gl_PointCoord-.5)*2.; float d=length(q);
      if(vForm.x<.5){ color=vec4(vColor.rgb*pow(max(0.,1.-d),1.6)*vColor.a,0.); return; }
      if(vForm.x<1.5){ float a=pow(max(0.,1.-d),1.3)*vColor.a; color=vec4(vColor.rgb*a,a*.25); return; }
      if(vForm.x<2.5){ float arms=max(0.,1.-abs(q.x)*9.)*max(0.,1.-abs(q.y))+max(0.,1.-abs(q.y)*9.)*max(0.,1.-abs(q.x)); color=vec4(vColor.rgb*(pow(max(0.,1.-d),4.)*1.6+arms*.7)*vColor.a,0.); return; }
      if(vForm.x<3.5){ float skin=smoothstep(.62,.9,d)*smoothstep(1.,.93,d), shine=smoothstep(.26,.0,length(q-vec2(-.38,-.38))); float a=(skin*.8+shine*.9+smoothstep(1.,.9,d)*.08)*vColor.a;
        color=vec4(mix(vColor.rgb,.6+.4*cos(6.28*(d+q.x*.3+vec3(0.,.33,.67))),.45)*a,a*.35); return; }
      float c=cos(vForm.y), s=sin(vForm.y); q=mat2(c,-s,s,c)*q; float side=.42*(1.-q.x*q.x)*(1.-.35*q.x), leaf=smoothstep(.0,.06,side-abs(q.y))*step(abs(q.x),.96);
      float vein=smoothstep(.07,.02,abs(q.y))*.35+smoothstep(.06,.02,abs(fract((q.x+abs(q.y)*.8)*3.)-.5)*.5)*.12; float a=leaf*min(1.,vColor.a*1.6); color=vec4(vColor.rgb*(1.-vein)*(.85+q.y*.5)*a,a);
    }`];

  // Runes du cercle, en traits simples : elles ne dépendent d'aucune police.
  const RUNES = ['M3 14V2L8 6L3 9', 'M2 14V2L8 6V14', 'M4 14V2M4 5L8 8L4 11', 'M4 14V2M4 2L8 5M4 6L8 9', 'M3 14V2L8 5L3 8L8 14', 'M8 3L3 8L8 13', 'M2 2L8 14M8 2L2 14', 'M3 14V2L6 6L9 2V14',
    'M5 2V14M2 6L8 10', 'M5 2V14', 'M8 2L3 7L7 9L2 14', 'M5 2V14M5 7L2 2M5 7L8 2', 'M5 14V2M2 6L5 2L8 6', 'M3 14V2L8 5L3 8L8 11L3 14', 'M2 14V2L8 14V2', 'M5 2L9 7L5 12L1 7Z'];

  function createDiceView(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, powerPreference: 'low-power' });
    if (!gl) return null;
    const program = ([vertex, fragment]) => {
      const p = gl.createProgram();
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const s = gl.createShader(type);
        gl.shaderSource(s, source);
        gl.compileShader(s);
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getAttachedShaders(p).map(s => gl.getShaderInfoLog(s)).join('\n') || 'Dés 3D indisponibles.');
      const u = {}, count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < count; i++) { const name = gl.getActiveUniform(p, i).name; u[name.replace('[0]', '')] = gl.getUniformLocation(p, name); }
      return { p, u };
    };
    let rock, bare, spark;
    try { rock = program(DIE); bare = program(FLOOR); spark = program(SPARK); }
    catch (error) { if (!gl.isContextLost()) console.error(error); return null; }
    // Les autres matières et les plateaux attendent leur premier emploi. En cas d'échec : pierre, cercle nu.
    const spare = new Map();
    const once = (key, make) => {
      if (!spare.has(key)) { let made = null; try { made = make(); } catch (error) { if (!gl.isContextLost()) console.error(error); } spare.set(key, made); }
      return spare.get(key);
    };
    const finishOf = element => (Object.hasOwn(window.DICE_FINISHES, element) ? once(element, () => program([DIE[0], window.diceFinishFragment(window.DICE_FINISHES[element], HEAD, NOISE)])) : null);

    const texture = (source, repeat) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    };
    const array = (attributes, stride) => {
      const vao = gl.createVertexArray(), buffer = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      let offset = 0;
      for (const [location, size] of attributes) {
        gl.enableVertexAttribArray(location); gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
        offset += size;
      }
      return { vao, buffer };
    };

    // --- Un modèle par forme et par marquage --------------------------------------------------
    const CELL = 192, COLUMNS = 5;
    const models = new Map();
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const minus = (a, b) => a.map((v, i) => v - b[i]);
    const textOf = (value, skin) => (skin === 'tens' ? `${(value % 10) * 10}`.padStart(2, '0') : skin === 'units' ? `${value % 10}` : `${value}`);
    function modelOf(kind, skin) {
      const key = `${kind} ${skin}`;
      if (models.has(key)) return models.get(key);
      const form = DicePhysics.shape(kind), data = [], rows = Math.ceil(form.faces.length / COLUMNS);
      const sheet = document.createElement('canvas');
      sheet.width = CELL * COLUMNS; sheet.height = CELL * rows;
      const ink = sheet.getContext('2d');
      ink.textAlign = 'center'; ink.textBaseline = 'middle';
      ink.globalCompositeOperation = 'lighter';
      form.faces.forEach((face, index) => {
        const up = form.ups[index], right = cross(up, face.normal), corners = face.corners.map(i => form.points[i]);
        const flat = corners.map(c => { const d = minus(c, face.center); return [dot(d, right), dot(d, up)]; });
        const extent = Math.max(...flat.map(([x, y]) => Math.hypot(x, y))) * 1.02;
        const edges = flat.map(([x, y], i) => { const [a, b] = flat[(i + 1) % flat.length]; return Math.abs(x * b - y * a) / Math.hypot(a - x, b - y); });
        const column = index % COLUMNS, row = Math.floor(index / COLUMNS);
        const cell = ([x, y]) => [(column + 0.5 + x / extent / 2) / COLUMNS, 1 - (row + 0.5 - y / extent / 2) / rows];
        corners.forEach((corner, i) => {
          const next = (i + 1) % corners.length;
          for (const [point, at, edge] of [[face.center, [0, 0], edges[i]], [corner, flat[i], 0], [corners[next], flat[next], 0]]) data.push(...point, ...face.normal, ...cell(at), edge);
        });
        // Nombre gravé : rouge pour le creux, vert pour la lueur qui déborde.
        const inner = Math.min(...edges), px = CELL / extent / 2;
        const engrave = (value, x, y, angle, size) => {
          const text = textOf(value, skin), tall = size * px * (text.length > 1 ? 0.8 : 1);
          ink.save();
          // Rien ne déborde sur la case voisine.
          ink.beginPath(); ink.rect(column * CELL, row * CELL, CELL, CELL); ink.clip();
          ink.translate((column + 0.5) * CELL + x * px, (row + 0.5) * CELL - y * px);
          ink.rotate(angle);
          ink.font = `700 ${tall}px "Hanken Grotesk", system-ui, sans-serif`;
          const mark = () => { ink.fillText(text, 0, tall * 0.05); if (kind !== 'd6' && /^[69]$/.test(text) && kind !== 'd4') ink.fillRect(-tall * 0.24, tall * 0.42, tall * 0.48, tall * 0.08); };
          ink.fillStyle = '#f00'; mark();
          ink.fillStyle = '#0f0'; ink.shadowColor = '#0c0'; ink.shadowBlur = tall * 0.34; mark();
          ink.restore();
        };
        if (form.byCorner) face.corners.forEach((corner, i) => { const [x, y] = flat[i]; engrave(form.values[corner], x * 0.46, y * 0.46, Math.atan2(x, y), inner * 0.95); });
        else engrave(form.values[index], 0, kind === 'd10' ? -inner * 0.12 : 0, 0, inner * ({ d6: 1.25, d20: 1.12, d8: 1.15, d12: 1.05, d10: 1.15 })[kind]);
      });
      const { vao, buffer } = array([[0, 3], [1, 3], [2, 2], [3, 1]], 9);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      const model = { vao, count: data.length / 9, signs: texture(sheet), form };
      models.set(key, model);
      return model;
    }

    const strip = document.createElement('canvas');
    strip.width = 2048; strip.height = 128;
    const pen = strip.getContext('2d');
    pen.strokeStyle = '#f00'; pen.lineWidth = 1.3; pen.lineCap = 'round';
    RUNES.forEach((d, i) => { pen.setTransform(6, 0, 0, 6, i * 128 + 34, 16); pen.stroke(new Path2D(d)); });
    const runes = texture(strip, true);
    const quad = array([[0, 2]], 2);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const cloud = array([[0, 4], [1, 4], [2, 2]], 10);

    /** Texture d'un plateau, peinte une fois. */
    const plateOf = tray => (Object.hasOwn(window.DICE_TRAYS, tray) && window.DICE_TRAYS[tray] ? once(`plate ${tray}`, () => {
      const brush = program([PLATE, window.diceTrayShaders.paint(tray, HEAD, NOISE)]), size = Math.min(canvas.width, canvas.height) > 500 ? 2048 : 1024;
      const plate = gl.createTexture(), target = gl.createFramebuffer();
      gl.bindTexture(gl.TEXTURE_2D, plate);
      gl.texStorage2D(gl.TEXTURE_2D, Math.log2(size) + 1, gl.RGBA8, size, size);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, plate, 0);
      gl.viewport(0, 0, size, size);
      gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      gl.useProgram(brush.p);
      gl.bindTexture(gl.TEXTURE_2D, runes);
      gl.bindVertexArray(quad.vao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(target);
      gl.deleteProgram(brush.p);
      gl.bindTexture(gl.TEXTURE_2D, plate);
      gl.generateMipmap(gl.TEXTURE_2D);
      return plate;
    }) : null);
    const liveTray = () => once('live', () => program([FLOOR[0], window.diceTrayShaders.live(HEAD)]));

    // --- Caméra : presque à la verticale, légèrement inclinée ------------------------------------
    const SLANT = [0, -0.3, 0.954], OPEN = Math.tan(0.3);
    function look({ x, y, span }) {
      const aspect = canvas.width / canvas.height, far = span / (OPEN * Math.min(1, aspect));
      const eye = [x + SLANT[0] * far, y + SLANT[1] * far, SLANT[2] * far], forward = SLANT.map(v => -v), side = [1, 0, 0], up = cross(side, forward);
      const near = Math.max(0.5, far - 14), end = far + 14, f = 1 / OPEN;
      const rows = [side, up, SLANT].map(axis => [...axis, -dot(axis, eye)]);
      const a = (end + near) / (near - end), b = 2 * end * near / (near - end);
      const m = [rows[0].map(v => v * f / aspect), rows[1].map(v => v * f), rows[2].map((v, i) => v * a + (i === 3 ? b : 0)), rows[2].map(v => -v)];
      return { eye, matrix: new Float32Array([0, 1, 2, 3].flatMap(c => m.map(r => r[c]))), pixels: canvas.height * f / 2 };
    }

    /** Dessine une image. Voir dice-ui.js pour la forme de `scene`. */
    function draw({ dice, camera, ring, sparks = [], time = 0, tray = 'none' }) {
      const plate = ring && plateOf(tray), scenery = plate && liveTray(), decor = scenery ? window.DICE_TRAYS[tray] : null;
      const { eye, matrix, pixels } = look(camera);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (ring) {
        gl.disable(gl.DEPTH_TEST);
        const floor = scenery || bare;
        gl.useProgram(floor.p);
        gl.uniformMatrix4fv(floor.u.uView, false, matrix);
        gl.uniform1f(floor.u.uRadius, ring.radius);
        gl.uniform1f(floor.u.uProgress, ring.progress);
        gl.uniform1f(floor.u.uAlpha, ring.alpha ?? 1);
        gl.uniform1f(floor.u.uTime, time);
        gl.uniform1f(floor.u.uQuiet, ring.quiet ?? 0);
        gl.uniform3fv(floor.u.uGlowColor, LOOKS[ring.element].rune);
        gl.uniform1i(floor.u.uCount, dice.length);
        const at = new Float32Array(48), lights = new Float32Array(48);
        dice.forEach((d, i) => { at.set([...d.p, d.form.radius * d.size], i * 4); lights.set([...LOOKS[d.element].vein, d.glow * (1 - d.dim) * (LOOKS[d.element].halo ?? (d.element === 'stone' ? 0.25 : 0.6))], i * 4); });
        gl.uniform4fv(floor.u.uDice, at);
        gl.uniform4fv(floor.u.uLights, lights);
        if (decor) {
          gl.uniform1f(floor.u.uFlames, decor.flames ? 1 : 0);
          gl.uniform1f(floor.u.uLit, decor.runes ? 1 - (ring.quiet ?? 0) : 0);
          gl.uniform1i(floor.u.uPlate, 1);
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, plate);
          gl.activeTexture(gl.TEXTURE0);
        }
        gl.bindTexture(gl.TEXTURE_2D, runes);
        gl.bindVertexArray(quad.vao);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      gl.enable(gl.DEPTH_TEST);
      let die = null;
      // Du plus bas au plus haut : le verre laisse voir ce qu'il recouvre.
      dice.map((d, i) => ({ d, i })).sort((a, b) => a.d.p[2] - b.d.p[2]).forEach(({ d, i }) => {
        const model = modelOf(d.kind, d.skin), finish = finishOf(d.element), style = LOOKS[finish || ROCKS.includes(d.element) ? d.element : 'stone'], wanted = finish || rock;
        if (die !== wanted) {
          die = wanted;
          gl.useProgram(die.p);
          gl.uniformMatrix4fv(die.u.uView, false, matrix);
          gl.uniform3fv(die.u.uEye, eye);
          gl.uniform1f(die.u.uTime, time);
          if (finish) gl.uniform3fv(die.u.uLamp, decor?.lamp || [1, 1, 1]);
        }
        gl.bindTexture(gl.TEXTURE_2D, model.signs);
        gl.bindVertexArray(model.vao);
        gl.uniform4fv(die.u.uTurn, d.q);
        gl.uniform3fv(die.u.uAt, d.p);
        gl.uniform1f(die.u.uSize, d.size);
        gl.uniform3fv(die.u.uDark, style.dark); gl.uniform3fv(die.u.uLight, style.light);
        gl.uniform3fv(die.u.uVein, style.vein); gl.uniform3fv(die.u.uRune, style.rune);
        gl.uniform1f(die.u.uShine, style.shine); gl.uniform1f(die.u.uSeed, i * 0.37 + 0.2);
        gl.uniform1f(die.u.uGlow, d.glow); gl.uniform1f(die.u.uCrack, d.crack); gl.uniform1f(die.u.uDim, d.dim);
        if (!finish) { gl.uniform1f(die.u.uVeins, style.veins); gl.uniform1f(die.u.uKind, Math.max(0, ROCKS.indexOf(d.element))); }
        else if (window.DICE_FINISHES[d.element].clear) {
          gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT); gl.uniform1f(die.u.uFace, -1);
          gl.drawArrays(gl.TRIANGLES, 0, model.count);
          gl.cullFace(gl.BACK); gl.uniform1f(die.u.uFace, 1);
        }
        gl.drawArrays(gl.TRIANGLES, 0, model.count);
        gl.disable(gl.CULL_FACE);
      });
      if (sparks.length) {
        gl.depthMask(false);
        gl.useProgram(spark.p);
        gl.uniformMatrix4fv(spark.u.uView, false, matrix);
        gl.uniform1f(spark.u.uScale, pixels);
        gl.bindVertexArray(cloud.vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, cloud.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(sparks.flatMap(s => [...s.p, s.size, ...(s.color || LOOKS[s.element][s.hot ? 'rune' : 'vein']), s.life * (s.alpha ?? 1), s.shape || 0, s.turn || 0])), gl.DYNAMIC_DRAW);
        gl.drawArrays(gl.POINTS, 0, sparks.length);
        gl.depthMask(true);
      }
    }
    return {
      draw, lost: () => gl.isContextLost(),
      /** Prépare matière et plateau avant de lancer, pour ne pas saccader les premières images. */
      prepare({ element, tray }) { finishOf(element); if (plateOf(tray)) liveTray(); },
      resize(ratio) {
        const width = Math.round(canvas.clientWidth * ratio), height = Math.round(canvas.clientHeight * ratio);
        if (width && height && (canvas.width !== width || canvas.height !== height)) { canvas.width = width; canvas.height = height; }
      },
      dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); }
    };
  }
  window.createDiceView = createDiceView;
  window.DICE_ELEMENTS = ORDER;
})();
