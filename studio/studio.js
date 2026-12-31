/* 사진·동영상 편집 — 틀
   도구 바꾸기, 오픈소스 받기, 색감 처리, 되돌리기, 저장·공유처럼 도구들이 함께 쓰는 것만 둔다.
   편집 기능 자체는 photo.js / video.js 에, 바꾸기 쉬운 값은 config.js 에 있다.
   고른 사진·동영상은 이 기기 안에서만 다루고 어디로도 보내지 않는다. */
const V = new URL(import.meta.url).search;            // index.html 이 붙인 판 번호를 딸린 파일에도 똑같이 붙인다
const cfg = await import('./config.js' + V);

/* ── 화면 조각 만들기: h('div', {class:'x', onclick:fn}, '글', 다른조각…) — 글은 항상 글자로만 들어간다 ── */
export function h(tag, at, ...kids){
  const e = document.createElement(tag);
  for(const k in at || {}){
    const v = at[k];
    if(v == null || v === false) continue;
    if(k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if(k === 'style') e.style.cssText = v;
    else if(k in e && k !== 'list' && k !== 'type') e[k] = v;
    else e.setAttribute(k === 'className' ? 'class' : k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter(x=>x != null && x !== false));
  return e;
}
const btn = (label, onclick, more) => h('button', { type:'button', onclick, ...more, class:'btn btn-sm ' + ((more && more.class) || '') }, label);
// 하나만 고르는 단추 묶음. items: [[이름, 값], …]
function chips(items, val, onpick){
  const box = h('div', { class:'st-chips' });
  items.forEach(([name, v])=>box.append(h('button', { type:'button', class:'st-chip' + (v === val ? ' on' : ''), onclick(){
    box.querySelectorAll('.st-chip').forEach(b=>b.classList.toggle('on', b === this)); onpick(v); } }, name)));
  return box;
}
// 막대: oninput 은 끄는 동안, onchange 는 손을 뗄 때
function slider(name, val, min, max, oninput, onchange, fmt, step){
  const out = h('span', { class:'st-val' }, fmt ? fmt(val) : val);
  const inp = h('input', { type:'range', min, max, step:step || 1, 'aria-label':name,
    oninput(){ const v = +this.value; out.textContent = fmt ? fmt(v) : v; oninput && oninput(v); },
    onchange(){ onchange && onchange(+this.value); } });
  inp.value = val;
  return h('label', { class:'st-slider' }, h('span', { class:'st-lab' }, name), inp, out);
}
function colorPick(val, onpick){
  const box = h('div', { class:'st-colors' });
  const mark = c => box.querySelectorAll('.st-dot').forEach(d=>d.classList.toggle('on', d.dataset.c.toLowerCase() === c.toLowerCase()));
  cfg.COLORS.forEach(c=>box.append(h('button', { type:'button', class:'st-dot', 'data-c':c, 'aria-label':'색 '+c, style:'background:'+c, onclick(){ mark(c); free.value = c; onpick(c, true); } })));
  const free = h('input', { type:'color', value:val, 'aria-label':'다른 색', oninput(){ mark(this.value); onpick(this.value, false); }, onchange(){ onpick(this.value, true); } });
  box.append(free); mark(val);
  return box;
}
const field = (name, ...kids) => h('div', { class:'st-field' }, h('span', { class:'st-lab' }, name), ...kids);
const fmtTime = s => { s = Math.max(0, s); const m = Math.floor(s/60), r = Math.floor((s - m*60)*10 + 1e-6)/10; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1); };
const fmtSize = n => n >= 1073741824 ? (n/1073741824).toFixed(2)+'GB' : n >= 1048576 ? (n/1048576).toFixed(1)+'MB' : Math.max(1, Math.round(n/1024))+'KB';
const baseName = n => String(n || '').replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60) || '편집';
const canvas = (w, hh) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(hh)); return c; };
// 화면을 멈추지 않게 잠깐 쉬기. setTimeout 과 달리 다른 탭을 보고 있어도 느려지지 않는다.
const breathe = () => new Promise(r=>{ const c = new MessageChannel(); c.port1.onmessage = ()=>{ c.port1.close(); r(); }; c.port2.postMessage(0); });

/* ── 오픈소스 받기: 지문을 맞춰 보고(다르면 브라우저가 거부) 실행한다. 쓸 때 한 번만. ── */
const libs = {};
function lib(id){
  const L = cfg.LIBS[id];
  return libs[id] || (libs[id] = (async()=>{
    let err;
    for(const cdn of cfg.CDNS){
      try{
        const r = await fetch(cdn + L.path, { integrity:L.sri, mode:'cors', credentials:'omit' });
        if(!r.ok) throw new Error('HTTP ' + r.status);
        const url = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type:'text/javascript' }));
        await new Promise((ok, no)=>{ const s = document.createElement('script'); s.src = url; s.onload = ok; s.onerror = ()=>no(new Error('실행하지 못했습니다')); document.head.append(s); });
        URL.revokeObjectURL(url);
        if(!window[L.global]) throw new Error('준비되지 않았습니다');
        return window[L.global];
      }catch(e){ err = e; }
    }
    delete libs[id];
    throw new Error(L.name + '을(를) 받지 못했습니다. 인터넷 연결을 확인해 주세요. (' + (err && err.message) + ')');
  })());
}

/* ── 글꼴: 그 글에 든 글자까지 받아 둔 뒤에 그려야 캔버스에 제 글꼴로 나온다 ── */
const fontCss = new Set();
const fontOf = family => cfg.FONTS.find(f=>f.family === family) || cfg.FONTS[0];
const fontStr = (family, px) => { const f = fontOf(family); return f.weight + ' ' + px + 'px "' + f.family + '", "Noto Sans KR", sans-serif'; };
async function useFont(family, text){
  const f = fontOf(family);
  if(f.css && !fontCss.has(f.css)){
    fontCss.add(f.css);
    await new Promise(r=>{ const l = h('link', { rel:'stylesheet', href:'https://fonts.googleapis.com/css2?family='+f.css+'&display=swap' }); l.onload = l.onerror = r; document.head.append(l); });
  }
  try{ await Promise.race([document.fonts.load(f.weight+' 40px "'+f.family+'"', text || '가'), new Promise(r=>setTimeout(r, 6000))]); }catch(e){}
}

/* ── 색감 (사진과 동영상이 함께 쓴다) ──
   색 계산은 Fabric 의 필터가 한다. 다만 필터를 하나씩 거치면 동영상에서는 느리므로, 여러 필터를 '색 표' 하나로 미리 구워 두고
   그래픽 카드에서 한 번에 입힌다(1080p 한 장에 몇 ms). 흐리게·잡티처럼 옆 점까지 보는 필터가 섞이면 Fabric 이 직접 처리한다. */
const color = (()=>{
  let F = null, G = null, noGL = false, be = null, beSide = 0, lutKey = '', last = [], around = false, texKey = '';
  const N = 40, AROUND = ['Blur','Noise','Pixelate','Convolute','Resize','BlendImage','RemoveColor'];   // N: 색 표의 칸 수
  const blank = () => ({ preset:'none' });
  const list = a => {
    const p = cfg.PRESETS.find(x=>x.id === a.preset) || cfg.PRESETS[0];
    return [...p.filters, ...cfg.SLIDERS.filter(s=>a[s.id]).map(s=>s.make(a[s.id]/100))];
  };
  function gpu(){                                            // WebGL2 준비. 못 쓰면 null → Fabric 의 방식으로
    if(noGL || (G && !G.gl.isContextLost())) return G;
    G = null; texKey = ''; lutKey = '';
    const c = canvas(16, 16), gl = c.getContext('webgl2', { alpha:true, premultipliedAlpha:true, antialias:false, depth:false, stencil:false });
    if(!gl){ noGL = true; return null; }
    const pr = gl.createProgram();
    [[gl.VERTEX_SHADER, '#version 300 es\nout vec2 u;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);u=vec2(p.x,1.-p.y);gl_Position=vec4(p*2.-1.,0,1);}'],
     // 어두운 색일수록 칸을 촘촘히 쓰려고 제곱근으로 찾는다
     [gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;precision highp sampler3D;in vec2 u;out vec4 o;uniform sampler2D s;uniform sampler3D l;void main(){vec4 c=texture(s,u);vec3 k=c.a>0.?min(c.rgb/c.a,1.):vec3(0);o=vec4(texture(l,sqrt(k)*'+((N-1)/N).toFixed(6)+'+'+(.5/N).toFixed(6)+').rgb*c.a,c.a);}']
    ].forEach(([t, src])=>{ const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); gl.attachShader(pr, x); });
    gl.linkProgram(pr); if(!gl.getProgramParameter(pr, gl.LINK_STATUS)){ console.warn(gl.getProgramInfoLog(pr)); noGL = true; return null; }
    gl.useProgram(pr); gl.uniform1i(gl.getUniformLocation(pr, 'l'), 1); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const tex = (unit, kind, flt) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, gl.createTexture()); [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R].forEach(w=>gl.texParameteri(kind, w, gl.CLAMP_TO_EDGE)); gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, flt); gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, flt); };
    tex(1, gl.TEXTURE_3D, gl.LINEAR); tex(0, gl.TEXTURE_2D, gl.NEAREST);
    return G = { c, gl, max:gl.getParameter(gl.MAX_TEXTURE_SIZE) };
  }
  function bake(gl){                                         // 모든 색을 고루 담은 그림에 필터를 차례로 입혀 색 표를 만든다
    const d = new Uint8ClampedArray(N*N*N*4), v = k => (k/(N-1))**2*255;
    for(let q=0, i=0; q<N*N*N; q++){ d[i++] = v(q % N); d[i++] = v(Math.floor(q/N) % N); d[i++] = v(Math.floor(q/N/N)); d[i++] = 255; }
    const imageData = new ImageData(d, N, N*N); last.forEach(f=>f.applyTo({ imageData }));
    gl.activeTexture(gl.TEXTURE1); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, N, N, N, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(imageData.data.buffer));
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.activeTexture(gl.TEXTURE0);
  }
  function fabricBackend(side){
    const need = Math.max(1024, Math.ceil(side/1024)*1024);
    if(be && beSide >= need && !(be.gl && be.gl.isContextLost())) return be;
    be = null;
    try{ if(need <= (G ? G.max : 4096)){ const b = new F.WebGLFilterBackend({ tileSize:need }); if(b.gl){ be = b; beSide = need; } } }catch(e){}
    if(!be){ be = new F.Canvas2dFilterBackend(); beSide = Infinity; }   // 그래픽 카드를 못 쓰면 느리지만 같은 결과
    return be;
  }
  return {
    blank,
    isPlain: a => !list(a).length,
    async ready(){ F = await lib('fabric'); },
    // src(캔버스)를 a 대로 물들여 dst 에 그린다. dst 가 없으면 물들인 캔버스를 그대로 돌려준다(그 자리에서 바로 써야 한다).
    // key 를 주면 원본을 그래픽 카드에 올려 둔 채 다시 쓴다(사진에서 막대를 끌 때). 원본이 바뀌면 forget(key).
    apply(src, a, dst, key){
      const w = src.width, hh = src.height, k = JSON.stringify(a);
      const g = gpu(), fresh = k !== lutKey;
      if(fresh){ const l = list(a); around = l.some(([n])=>AROUND.includes(n)); last = l.map(([n, o])=>new F.filters[n](o)).filter(f=>!f.isNeutralState()); if(g && !around) bake(g.gl); lutKey = k; }
      let ctx = null; if(dst){ if(dst.width !== w || dst.height !== hh){ dst.width = w; dst.height = hh; } ctx = dst.getContext('2d'); ctx.setTransform(1,0,0,1,0,0); ctx.clearRect(0, 0, w, hh); }
      if(!last.length){ if(!ctx) return src; ctx.drawImage(src, 0, 0); return dst; }
      if(g && !around && Math.max(w, hh) <= g.max){
        const { gl, c } = g; if(c.width !== w || c.height !== hh){ c.width = w; c.height = hh; }
        if(gl.drawingBufferWidth === w && gl.drawingBufferHeight === hh){
          if(!key || texKey !== key) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
          texKey = key || ''; gl.viewport(0, 0, w, hh); gl.drawArrays(gl.TRIANGLES, 0, 3);
          if(!ctx) return c; ctx.drawImage(c, 0, 0); return dst;
        }
      }
      if(!dst){ dst = canvas(w, hh); }
      const b = fabricBackend(Math.max(w, hh)); b.applyFilters(last, src, w, hh, dst, 'one'); if(b.evictCachesForKey) b.evictCachesForKey('one');
      return dst;
    },
    forget(key){ if(texKey === key) texKey = ''; }
  };
})();
// 색감 고르는 화면. onlive: 끄는 동안, ondone: 정했을 때
function colorPanel(a, onlive, ondone, extra){
  const box = h('div');
  const draw = () => box.replaceChildren(
    chips(cfg.PRESETS.map(p=>[p.name, p.id]), a.preset, v=>{ a.preset = v; onlive(); ondone(); }),
    ...cfg.SLIDERS.map(s=>slider(s.name, a[s.id] || 0, -100, 100, v=>{ a[s.id] = v; onlive(); }, ondone)),
    h('div', { class:'row' }, btn('처음 색으로', ()=>{ Object.keys(a).forEach(k=>delete a[k]); a.preset = 'none'; draw(); onlive(); ondone(); }), extra));
  draw();
  return box;
}

/* ── 되돌리기: grab() 이 준 모습을 쌓아 두고 put(모습) 으로 되돌린다 ── */
function history(grab, put, onchange){
  let list = [], at = -1, savedAt = -1;
  const api = {
    reset(){ list = [grab()]; at = savedAt = 0; onchange(); },
    push(){ list.length = at + 1; list.push(grab()); if(list.length > 60){ list.shift(); savedAt--; } at = list.length - 1; onchange(); },
    undo(){ if(at > 0){ put(list[--at]); onchange(); } },
    redo(){ if(at < list.length - 1){ put(list[++at]); onchange(); } },
    get canUndo(){ return at > 0; }, get canRedo(){ return at < list.length - 1; },
    get dirty(){ return at !== savedAt; },
    saved(){ savedAt = at; }
  };
  api.ui = () => {
    const u = btn('↶ 되돌리기', api.undo), r = btn('↷ 다시', api.redo);
    api.sync = () => { u.disabled = !api.canUndo; r.disabled = !api.canRedo; }; api.sync();
    return [u, r];
  };
  api.sync = () => {};
  return api;
}

/* ── 네모 영역 고르기 (자르기·모자이크). stage 를 꽉 채운 0~1 좌표로 다룬다. opt.size(): 그림의 실제 크기 ── */
function regionBox(stage, opt){
  let r = { ...(opt.init || { x:.1, y:.1, w:.8, h:.8 }) }, ratio = 0, touched = false;
  const el = h('div', { class:'st-region' + (opt.dim ? ' dim' : '') });
  ['nw','n','ne','e','se','s','sw','w'].forEach(d=>el.append(h('i', { class:'st-h st-h-'+d, 'data-d':d })));
  const draw = () => { el.style.left = r.x*100+'%'; el.style.top = r.y*100+'%'; el.style.width = r.w*100+'%'; el.style.height = r.h*100+'%'; };
  const nr = () => { const [w, hh] = opt.size(); return ratio*hh/w; };    // 그림 비율을 0~1 좌표의 비율로
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  el.addEventListener('pointerdown', e=>{
    e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId); touched = true;
    const d = e.target.dataset.d || '', b = stage.getBoundingClientRect(), s = { ...r }, sx = e.clientX, sy = e.clientY, min = .03;
    const move = ev => {
      const dx = (ev.clientX - sx)/b.width, dy = (ev.clientY - sy)/b.height;
      if(!d){ r.x = clamp(s.x+dx, 0, 1-s.w); r.y = clamp(s.y+dy, 0, 1-s.h); draw(); return; }
      let x0 = s.x, y0 = s.y, x1 = s.x+s.w, y1 = s.y+s.h;
      if(d.includes('w')) x0 = clamp(x0+dx, 0, x1-min); if(d.includes('e')) x1 = clamp(x1+dx, x0+min, 1);
      if(d.includes('n')) y0 = clamp(y0+dy, 0, y1-min); if(d.includes('s')) y1 = clamp(y1+dy, y0+min, 1);
      if(ratio){
        const k = nr(), maxW = d.includes('w') ? x1 : 1-x0, maxH = d.includes('n') ? y1 : 1-y0;
        const w = Math.min(Math.max(x1-x0, (y1-y0)*k), maxW, maxH*k), hh = w/k;
        if(d.includes('w')) x0 = x1-w; else x1 = x0+w;
        if(d.includes('n')) y0 = y1-hh; else y1 = y0+hh;
      }
      r = { x:x0, y:y0, w:x1-x0, h:y1-y0 }; draw();
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  stage.append(el); draw();
  return {
    get: () => ({ ...r }), get touched(){ return touched; },
    setRatio(v){
      ratio = v; el.classList.toggle('fixed', !!v);
      if(v){ touched = true; const k = nr(); let w = 1, hh = 1/k; if(hh > 1){ hh = 1; w = k; } r = { x:(1-w)/2, y:(1-hh)/2, w, h:hh }; draw(); }
    },
    remove(){ el.remove(); }
  };
}

/* ── 저장·공유 ── */
function download(blob, name){
  const u = URL.createObjectURL(blob), a = h('a', { href:u, download:name });
  document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(u), 10*60*1000);   // 큰 파일은 받는 데 오래 걸린다
}
const toFile = (blob, name) => new File([blob], name, { type:blob.type });
const canShare = f => { try{ return !!(navigator.canShare && navigator.canShare({ files:[f] })); }catch(e){ return false; } };
// 저장·공유 단추 한 벌
function saveButtons(blob, name, onsaved){
  const f = toFile(blob, name);
  return h('div', { class:'row' },
    btn('💾 이 기기에 저장', ()=>{ download(blob, name); onsaved && onsaved(); }, { class:'btn-p' }),
    canShare(f) && btn('📤 공유 (카톡 등)', async()=>{ try{ await navigator.share({ files:[f] }); onsaved && onsaved(); }catch(e){ if(e.name !== 'AbortError') alert('공유하지 못했습니다. 먼저 저장한 뒤 보내 주세요.'); } }));
}
// 파일 고르기 단추
function picker(label, accept, multiple, onfiles, more){
  const inp = h('input', { type:'file', accept, multiple, style:'display:none', onchange(){ const f = [...this.files]; this.value = ''; if(f.length) onfiles(f); } });
  return h('span', {}, btn(label, ()=>inp.click(), more), inp);
}

/* ════════ 화면 열기 ════════ */
// app: { photoMonth():'YYYY-MM', attachPhoto(file, ym, statusEl) } — 이 사이트(회의록)와 이어지는 것은 여기로만 오간다
// 파일 종류: 윈도에서는 HEIC·MTS 처럼 종류(type)가 비어 오는 파일이 있어 이름 끝도 함께 본다
const isImage = f => f.type ? f.type.startsWith('image/') : /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(f.name);
const isMedia = f => /^(video|audio)\//.test(f.type) || /\.(mp4|m4v|mov|mts|m2ts|ts|mkv|webm|avi|3gp|mp3|m4a|aac|wav|ogg|flac)$/i.test(f.name);
export async function openStudio(host, app){
  if(!document.getElementById('st-css')) await new Promise(r=>{ const l = h('link', { id:'st-css', rel:'stylesheet', href:new URL('studio.css'+V, import.meta.url).href }); l.onload = l.onerror = r; document.head.append(l); });
  const nav = h('div', { class:'st-tools' }), body = h('div'), made = {};
  let cur = '';
  const st = { cfg, app, h, btn, chips, slider, field, colorPick, colorPanel, picker, regionBox, history, lib, useFont, fontStr, fontOf, color, canvas, breathe, isImage,
    fmtTime, fmtSize, baseName, download, toFile, canShare, saveButtons,
    get visible(){ return host.isConnected && host.offsetParent !== null; },
    open: show };
  async function show(id, files){
    const t = cfg.TOOLS.find(x=>x.id === id) || cfg.TOOLS[0];
    if(cur && cur !== t.id && made[cur]) made[cur].pause && made[cur].pause();
    cur = t.id;
    nav.querySelectorAll('button').forEach(b=>b.classList.toggle('on', b.dataset.id === t.id));
    [...body.children].forEach(c=>{ c.style.display = c.dataset.id === t.id ? '' : 'none'; });
    if(!made[t.id]){
      const box = h('div', { 'data-id':t.id }, h('p', { class:'hint' }, t.label+' 화면을 준비하는 중…'));
      [...body.children].forEach(c=>{ if(c.dataset.id === t.id) c.remove(); });
      body.append(box);
      try{
        const m = await import('./'+t.file+V);
        made[t.id] = m.create(st);
        box.replaceChildren(made[t.id].el);
      }catch(e){
        console.error(e);
        box.replaceChildren(h('p', { class:'hint' }, '❌ '+t.label+' 화면을 열지 못했습니다: '+e.message), btn('다시 열기', ()=>show(t.id)));
        return;
      }
    }
    if(files && files.length) await made[t.id].open(files);
  }
  cfg.TOOLS.forEach(t=>nav.append(h('button', { type:'button', 'data-id':t.id, onclick:()=>show(t.id) }, t.icon+' '+t.label)));
  const root = h('div', { class:'st-root' }, nav, body,
    h('p', { class:'hint' }, '🔒 고른 사진과 동영상은 이 기기 안에서만 편집하며 인터넷으로 보내지 않습니다. 편집 중인 내용은 화면을 닫으면 사라지니 꼭 저장해 주세요.'),
    h('p', { class:'hint st-credit' }, '오픈소스: ', ...Object.values(cfg.LIBS).flatMap((L, i)=>[i ? ' · ' : '', h('a', { href:L.home, target:'_blank', rel:'noopener' }, L.name+' '+L.ver), ' ('+L.what+', '+L.license+')'])));
  // 끌어다 놓기: 종류에 맞는 도구로 (동영상 편집 중이면 사진도 클립으로 넣는다)
  root.addEventListener('dragover', e=>{ if([...e.dataTransfer.types].includes('Files')){ e.preventDefault(); root.classList.add('drop'); } });
  root.addEventListener('dragleave', e=>{ if(!root.contains(e.relatedTarget)) root.classList.remove('drop'); });
  root.addEventListener('drop', e=>{
    root.classList.remove('drop'); const f = [...e.dataTransfer.files]; if(!f.length) return; e.preventDefault();
    show(f.some(isMedia) ? 'video' : f.some(isImage) && cur !== 'video' ? 'photo' : cur, f);
  });
  host.replaceChildren(root);
  await show(cfg.TOOLS[0].id);
  return {
    pause(){ Object.values(made).forEach(m=>m.pause && m.pause()); },
    dirty(){ return Object.values(made).some(m=>m.dirty && m.dirty()); }
  };
}
