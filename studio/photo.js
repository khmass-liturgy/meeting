/* 사진 편집 (Fabric.js)
   원본은 건드리지 않고 '원본 → 화면' 변환표(geo.m)와 색감·가림·얹은 것의 목록만 바꾼다.
   그래서 여러 번 자르고 돌려도 화질이 거듭 나빠지지 않고, 되돌리기도 가볍다.
   새 기능은 PANELS 에 하나 더하면 아래 메뉴에 나타난다. */
export function create(st){
  const { h, btn, chips, slider, field, cfg } = st;
  const PROPS = ['left','top','scaleX','scaleY','angle','flipX','flipY','text','fill','stroke','strokeWidth','fontSize','fontFamily','fontWeight','textBackgroundColor','textAlign','lineHeight','opacity'];
  const mobile = matchMedia('(pointer:coarse)').matches;
  const MAX_SIDE = mobile ? 4096 : 8192, MAX_AREA = mobile ? 16e6 : 5e7;   // 휴대폰은 캔버스 크기에 한계가 있다

  let F = null, cv = null, bg = null;      // Fabric, 화면 캔버스, 색감까지 입힌 바탕 그림
  let src = null, name = '', shrunk = '';  // 원본
  let geo = null, tilt = 0, adj = st.color.blank(), mos = [];
  let zoom = 1, panel = 'crop', region = null, drawing = null;
  const pen = { color:'#D64545', width:1, shape:'free' }, txt = { color:'#FFFFFF', family:cfg.FONTS[0].family, size:7, deco:'line' };
  const base = st.canvas(1,1), tinted = st.canvas(1,1);

  /* ── 화면 ── */
  const stage = h('div', { class:'st-stage' }), wrap = h('div', { class:'st-cv' });
  const tabs = h('div', { class:'st-tabs' }), body = h('div', { class:'st-panel' }), info = h('div', { class:'hint', style:'margin-top:6px' });
  const hist = st.history(grab, put, ()=>hist.sync());
  const openBtn = () => st.picker('📂 사진 열기', 'image/*', false, open, { class:'btn-p' });
  const work = h('div', { class:'st-work', style:'display:none' });
  const empty = h('div', { class:'st-empty' }, h('p', {}, '편집할 사진을 고르거나 여기에 끌어다 놓으세요.'), openBtn());
  const el = h('div', { class:'card' }, empty, work);
  stage.append(wrap);

  /* ── 되돌리기용 모습 ── */
  function grab(){
    return { geo:{ ...geo }, tilt, adj:{ ...adj }, mos:mos.slice(),
      objs: cv ? cv.getObjects().map(o=>({ o, p:Object.fromEntries(PROPS.filter(k=>k in o).map(k=>[k, o[k]])) })) : [] };
  }
  function put(s){
    geo = { ...s.geo }; tilt = s.tilt; adj = { ...s.adj }; mos = s.mos.slice();
    cv.discardActiveObject(); cv.remove(...cv.getObjects());
    s.objs.forEach(({ o, p })=>{ o.set(p); if(o.initDimensions) o.initDimensions(); o.setCoords(); cv.add(o); });
    render(); showPanel(panel);
  }

  /* ── 사진 열기 ── */
  async function open(files){
    const f = [...files].find(st.isImage);
    if(!f){ alert('사진 파일을 골라 주세요.'); return; }
    if(src && hist.dirty && !confirm('편집 중인 사진을 저장하지 않았습니다. 새 사진을 열까요?')) return;
    const was = info.textContent; empty.style.display = ''; info.textContent = ''; empty.firstChild.textContent = '사진을 여는 중…';
    try{
      await st.color.ready(); F = await st.lib('fabric');
      const im = await loadImage(f);
      let k = Math.min(1, MAX_SIDE/Math.max(im.naturalWidth, im.naturalHeight), Math.sqrt(MAX_AREA/(im.naturalWidth*im.naturalHeight)));
      const w = Math.round(im.naturalWidth*k), hh = Math.round(im.naturalHeight*k);
      shrunk = k < 1 ? ' (원본 '+im.naturalWidth+'×'+im.naturalHeight+' 을 줄여서 편집)' : '';
      src = im; name = st.baseName(f.name);
      geo = { w, h:hh, m:[k,0,0,k,0,0] }; tilt = 0; adj = st.color.blank(); mos = [];
      if(!cv) setup();
      cv.discardActiveObject(); cv.remove(...cv.getObjects());
      empty.style.display = 'none'; work.style.display = '';
      render(); hist.reset(); showPanel('crop');
    }catch(e){
      console.error(e); empty.firstChild.textContent = '❌ ' + e.message + (src ? ' (열어 둔 사진은 그대로입니다)' : ''); info.textContent = was;
    }
  }
  function loadImage(f){
    return new Promise((ok, no)=>{
      const u = URL.createObjectURL(f), im = new Image();
      im.onload = ()=>im.naturalWidth ? ok(im) : no(new Error('빈 사진입니다'));   // 주소는 편집하는 동안 살려 둔다
      im.onerror = ()=>{ URL.revokeObjectURL(u); no(new Error(/hei[cf]/i.test(f.name+f.type) ? '이 브라우저는 아이폰 HEIC 사진을 열지 못합니다. 아이폰에서 열거나 JPG 로 바꿔 주세요.' : '이 사진을 열 수 없습니다. JPG 나 PNG 로 바꿔 주세요.')); };
      im.src = u;
    });
  }
  function setup(){
    const c = document.createElement('canvas'); wrap.append(c);
    cv = new F.Canvas(c, { selection:false, preserveObjectStacking:true, backgroundColor:'', selectionKey:null, enableRetinaScaling:true });
    bg = new F.FabricImage(tinted, { originX:'left', originY:'top', left:0, top:0, objectCaching:false });
    cv.backgroundImage = bg;
    cv.on('object:modified', ()=>hist.push());
    cv.on('path:created', ({ path })=>{ style(path); hist.push(); });
    cv.on('selection:created', picked); cv.on('selection:updated', picked); cv.on('selection:cleared', picked);
    cv.on('text:editing:exited', ({ target })=>{ if(!target.text.trim()){ cv.remove(target); hist.push(); } });   // 고친 글은 object:modified 가 알려 준다
    cv.on('text:changed', ({ target })=>{ const t = body.querySelector('.st-text'); if(t) t.value = target.text; st.useFont(target.fontFamily, target.text).then(()=>refit(target)); });
    cv.on('mouse:down', shapeDown); cv.on('mouse:move', shapeMove); cv.on('mouse:up', shapeUp);
    const hu = hist.ui();
    work.replaceChildren(
      h('div', { class:'row st-top' }, openBtn(), ...hu, btn('🗑 고른 것 지우기', removeActive)),
      h('div', { class:'st-cols' }, h('div', { class:'st-left' }, stage, info), h('div', { class:'st-right' }, tabs, body)));
    PANELS.forEach(p=>tabs.append(h('button', { type:'button', 'data-id':p.id, onclick:()=>showPanel(p.id) }, p.label)));
    new ResizeObserver(()=>requestAnimationFrame(()=>{ if(src && st.visible && Math.abs(stage.clientWidth - lastW) > 4) fit(); })).observe(stage);
    document.addEventListener('keydown', e=>{
      if(!src || !st.visible || work.offsetParent === null || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
      if(e.key === 'Delete' || e.key === 'Backspace'){ if(cv.getActiveObject()){ e.preventDefault(); removeActive(); } }
      else if((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z'){ e.preventDefault(); e.shiftKey ? hist.redo() : hist.undo(); }
      else if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y'){ e.preventDefault(); hist.redo(); }
    });
  }
  function style(o){ o.set({ cornerColor:'#B98A2F', cornerStrokeColor:'#fff', borderColor:'#B98A2F', cornerStyle:'circle', cornerSize:13, touchCornerSize:32, transparentCorners:false, objectCaching:false }); return o; }
  function removeActive(){ const o = cv.getActiveObject(); if(!o){ info.textContent = '지울 글자나 그림을 먼저 누르세요.'; return; } if(o.isEditing) o.exitEditing(); cv.remove(o); cv.discardActiveObject(); cv.requestRenderAll(); hist.push(); }

  /* ── 바탕 그리기 ── */
  const matrix = () => {                                   // 원본 → 화면. 기울기는 빈 귀퉁이가 안 보이게 살짝 키운다
    const m = new DOMMatrix(geo.m); if(!tilt) return m;
    const a = Math.abs(tilt)*Math.PI/180, c = Math.cos(a), s = Math.sin(a), k = Math.max((geo.w*c + geo.h*s)/geo.w, (geo.w*s + geo.h*c)/geo.h);
    return new DOMMatrix().translate(geo.w/2, geo.h/2).rotate(tilt).scale(k).translate(-geo.w/2, -geo.h/2).multiply(m);
  };
  const corners = (r, m) => { const p = [[r.x,r.y],[r.x+r.w,r.y],[r.x+r.w,r.y+r.h],[r.x,r.y+r.h]].map(([x, y])=>m.transformPoint({ x, y }));
    const xs = p.map(q=>q.x), ys = p.map(q=>q.y), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w:Math.max(...xs)-x, h:Math.max(...ys)-y }; };
  function drawBase(){
    if(base.width !== geo.w || base.height !== geo.h){ base.width = geo.w; base.height = geo.h; }
    const x = base.getContext('2d'), m = matrix();
    x.setTransform(1,0,0,1,0,0); x.clearRect(0, 0, geo.w, geo.h);
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.setTransform(m); x.drawImage(src, 0, 0); x.setTransform(1,0,0,1,0,0);
    mos.forEach(r=>{                                       // 모자이크: 아주 작게 줄였다가 그대로 키운다 (저장한 사진에서 되살릴 수 없다)
      const q = corners(r, m), x0 = Math.max(0, Math.floor(q.x)), y0 = Math.max(0, Math.floor(q.y)), w = Math.min(geo.w, Math.ceil(q.x+q.w))-x0, hh = Math.min(geo.h, Math.ceil(q.y+q.h))-y0;
      if(w < 2 || hh < 2) return;
      const cell = Math.max(4, Math.min(q.w, q.h)/7), s = st.canvas(Math.ceil(w/cell), Math.ceil(hh/cell)), mid = st.canvas(s.width*4, s.height*4);
      const mx = mid.getContext('2d'); mx.imageSmoothingQuality = 'high'; mx.drawImage(base, x0, y0, w, hh, 0, 0, mid.width, mid.height);
      const sx = s.getContext('2d'); sx.imageSmoothingQuality = 'high'; sx.drawImage(mid, 0, 0, s.width, s.height);
      x.imageSmoothingEnabled = false; x.drawImage(s, 0, 0, s.width, s.height, x0, y0, w, hh); x.imageSmoothingEnabled = true;
    });
    st.color.forget('photo');
  }
  let tintWait = 0;
  function tint(){ if(tintWait){ cancelAnimationFrame(tintWait); tintWait = 0; } st.color.apply(base, adj, tinted, 'photo'); cv.requestRenderAll(); }
  const tintSoon = () => { if(!tintWait) tintWait = requestAnimationFrame(tint); };   // 막대를 끄는 동안에는 화면 한 번에 한 번만
  function render(){
    drawBase(); tint();
    bg.set({ width:geo.w, height:geo.h }); bg._element = bg._originalElement = tinted;
    fit(); info.textContent = name + ' · ' + geo.w + '×' + geo.h + shrunk;
  }
  let lastW = 0;
  function fit(){                                          // 화면 크기에 맞추기 (편집 좌표는 늘 사진의 픽셀)
    lastW = stage.clientWidth;
    const maxW = Math.max(160, lastW - 2), maxH = Math.max(260, Math.min(innerHeight*.66, 680));
    zoom = Math.min(maxW/geo.w, maxH/geo.h, 3);
    cv.setDimensions({ width:Math.max(20, Math.round(geo.w*zoom)), height:Math.max(20, Math.round(geo.h*zoom)) });
    cv.setViewportTransform([zoom,0,0,zoom,0,0]); cv.requestRenderAll();
  }

  /* ── 자르기·돌리기 ── */
  function change(A, w, hh, turn, flip){                   // A: 지금 화면 → 새 화면
    const a = new DOMMatrix(A), m = a.multiply(matrix());
    geo = { w:Math.max(1, Math.round(w)), h:Math.max(1, Math.round(hh)), m:[m.a,m.b,m.c,m.d,m.e,m.f] }; tilt = 0;
    cv.getObjects().forEach(o=>{
      const c = o.getCenterPoint(), n = a.transformPoint({ x:c.x, y:c.y });
      if(turn) o.set('angle', o.angle + turn);
      if(flip){ o.set('angle', -o.angle); if(!o.text) o.set('flipX', !o.flipX); }   // 글자는 뒤집지 않고 자리만 옮긴다
      o.setPositionByOrigin(new F.Point(n.x, n.y), 'center', 'center'); o.setCoords();
    });
    render(); hist.push();
  }
  function doCrop(){
    if(!region) return;
    const r = region.get(), x = Math.round(r.x*geo.w), y = Math.round(r.y*geo.h), w = Math.round(r.w*geo.w), hh = Math.round(r.h*geo.h);
    region.remove(); region = null;
    if(w < 8 || hh < 8 || (w >= geo.w-1 && hh >= geo.h-1)) return;
    change([1,0,0,1,-x,-y], w, hh);
  }

  /* ── 글자 ── */
  const deco = o => o.set(txt.deco === 'line' ? { stroke:/^#(f|e)/i.test(o.fill) ? '#2B2320' : '#FFFFFF', strokeWidth:o.fontSize*.12, paintFirst:'stroke', strokeLineJoin:'round', textBackgroundColor:'' }
    : txt.deco === 'box' ? { stroke:null, strokeWidth:0, textBackgroundColor:/^#(f|e)/i.test(o.fill) ? 'rgba(43,35,32,.72)' : 'rgba(255,255,255,.82)' } : { stroke:null, strokeWidth:0, textBackgroundColor:'' });
  function refit(o){ F.cache.clearFontCache(o.fontFamily); if(o.initDimensions) o.initDimensions(); o.setCoords(); cv.requestRenderAll(); }
  const activeText = () => { const o = cv && cv.getActiveObject(); return o && o.text != null ? o : null; };
  async function addText(t){
    await st.useFont(txt.family, t);
    const f = st.fontOf(txt.family);
    const o = style(new F.IText(t, { originX:'center', originY:'center', left:geo.w/2, top:geo.h*.82, fontFamily:f.family, fontWeight:f.weight, fontSize:Math.round(Math.min(geo.w, geo.h)*txt.size/100), fill:txt.color, textAlign:'center', lineHeight:1.2 }));
    deco(o); if(o.width > geo.w*.94) o.scale(geo.w*.94/o.width);
    cv.add(o); cv.setActiveObject(o); cv.requestRenderAll(); hist.push();
  }
  async function restyle(done){                            // 고른 글자에 지금 글자 모양을 입힌다
    const o = activeText(); if(!o) return;
    await st.useFont(txt.family, o.text); const f = st.fontOf(txt.family);
    o.set({ fontFamily:f.family, fontWeight:f.weight, fontSize:Math.round(Math.min(geo.w, geo.h)*txt.size/100), fill:txt.color }); deco(o); refit(o); if(done) hist.push();
  }
  function picked(){
    const o = activeText();
    if(o){ txt.color = typeof o.fill === 'string' ? o.fill : txt.color; txt.family = o.fontFamily; txt.size = Math.round(o.fontSize/Math.min(geo.w, geo.h)*1000)/10; txt.deco = o.textBackgroundColor ? 'box' : o.strokeWidth ? 'line' : 'none'; }
    if(panel === 'text') showPanel('text'); else if(o && !cv.isDrawingMode && panel !== 'draw') showPanel('text');
  }

  /* ── 그리기 ── */
  const penPx = () => Math.max(2, Math.min(geo.w, geo.h)*pen.width/100);
  function penOn(){
    const free = pen.shape === 'free';
    cv.isDrawingMode = free; cv.skipTargetFind = !free; cv.defaultCursor = 'crosshair';
    if(free){ const b = new F.PencilBrush(cv); b.color = pen.color; b.width = penPx(); b.decimate = 2/zoom; cv.freeDrawingBrush = b; }
  }
  function penOff(){ cv.isDrawingMode = false; cv.skipTargetFind = false; cv.defaultCursor = 'default'; drawing = null; }
  function shapeDown(e){
    if(panel !== 'draw' || pen.shape === 'free') return;
    drawing = { a:e.scenePoint, o:null };
  }
  function shapeMove(e){
    if(!drawing) return;
    const a = drawing.a, b = e.scenePoint, w = penPx(), l = { stroke:pen.color, strokeWidth:w, fill:'transparent', strokeLineCap:'round', strokeLineJoin:'round', originX:'center', originY:'center', left:(a.x+b.x)/2, top:(a.y+b.y)/2, strokeUniform:true };
    if(drawing.o) cv.remove(drawing.o);
    const W = Math.abs(b.x-a.x), H = Math.abs(b.y-a.y); let o;
    if(pen.shape === 'rect') o = new F.Rect({ ...l, width:W, height:H });
    else if(pen.shape === 'circle') o = new F.Ellipse({ ...l, rx:W/2, ry:H/2 });
    else { const g = Math.atan2(b.y-a.y, b.x-a.x), n = Math.max(w*4, Math.hypot(W, H)*.12), q = t => (b.x - n*Math.cos(g+t))+' '+(b.y - n*Math.sin(g+t));
      o = new F.Path('M '+a.x+' '+a.y+' L '+b.x+' '+b.y+' M '+q(.5)+' L '+b.x+' '+b.y+' L '+q(-.5), { ...l, left:undefined, top:undefined }); }
    drawing.o = style(o); cv.add(o); cv.requestRenderAll();
  }
  function shapeUp(){ if(drawing && drawing.o){ drawing.o.setCoords(); hist.push(); } drawing = null; }

  /* ── 저장 ── */
  const out = { size:0, type:'image/jpeg', q:.92 };
  async function make(){
    const o = cv.getActiveObject(); if(o && o.isEditing) o.exitEditing();
    cv.discardActiveObject(); tint();
    const k = out.size ? Math.min(1, out.size/Math.max(geo.w, geo.h)) : 1, w = Math.max(1, Math.round(geo.w*k)), hh = Math.max(1, Math.round(geo.h*k));
    const mul = w/(geo.w*zoom), c = cv.toCanvasElement(mul, { left:0, top:0, width:(w+.01)/mul, height:(hh+.01)/mul });
    let r = c;
    if(out.type === 'image/jpeg'){ r = st.canvas(w, hh); const x = r.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, hh); x.drawImage(c, 0, 0); }
    const b = await new Promise(ok=>r.toBlob(ok, out.type, out.q)); if(!b) throw new Error('사진을 만들지 못했습니다. 크기를 줄여 보세요.');
    return { blob:b, name:name+'_편집.'+(out.type === 'image/png' ? 'png' : 'jpg'), w, h:hh };
  }

  /* ════ 아래 메뉴 — 새 기능은 여기에 { id, label, show(칸), leave() } 를 더한다 ════ */
  const PANELS = [
    { id:'crop', label:'자르기·돌리기',
      show(box){
        region = st.regionBox(wrap, { size:()=>[geo.w, geo.h], dim:true, init:{ x:0, y:0, w:1, h:1 } });
        box.append(field('비율', chips(cfg.CROP_RATIOS, 0, v=>{ if(!region) region = st.regionBox(wrap, { size:()=>[geo.w, geo.h], dim:true, init:{ x:0, y:0, w:1, h:1 } }); region.setRatio(v === -1 ? geo.w/geo.h : v); })),
          h('div', { class:'row' }, btn('✂️ 이대로 자르기', ()=>{ doCrop(); showPanel('crop'); }, { class:'btn-p' })),
          h('div', { class:'row st-gap' }, btn('↺ 왼쪽으로', ()=>{ change([0,-1,1,0,0,geo.w], geo.h, geo.w, -90); showPanel('crop'); }), btn('↻ 오른쪽으로', ()=>{ change([0,1,-1,0,geo.h,0], geo.h, geo.w, 90); showPanel('crop'); }), btn('⇋ 좌우 뒤집기', ()=>{ change([-1,0,0,1,geo.w,0], geo.w, geo.h, 0, true); showPanel('crop'); })),
          slider('기울기', tilt, -15, 15, v=>{ tilt = v; drawBase(); tint(); }, ()=>hist.push(), v=>v+'°', .5),
          h('p', { class:'hint' }, '네모의 모서리를 끌어 남길 부분을 정하세요. 다른 메뉴로 넘어가면 정한 대로 잘립니다.'));
      },
      leave(){ if(region && region.touched) doCrop(); }
    },
    { id:'color', label:'색감', show(box){ box.append(st.colorPanel(adj, tintSoon, ()=>{ tint(); hist.push(); })); } },
    { id:'text', label:'글자',
      show(box){
        const o = activeText(), t = h('textarea', { class:'st-text', placeholder:'넣을 글자를 쓰세요', 'aria-label':'글자' }); t.value = o ? o.text : '';
        t.addEventListener('input', ()=>{ const a = activeText(); if(a){ a.set('text', t.value || ' '); refit(a); st.useFont(a.fontFamily, t.value).then(()=>refit(a)); } });
        t.addEventListener('change', ()=>{ if(activeText()) hist.push(); });
        box.append(t, h('div', { class:'row' }, btn('＋ 새 글자 넣기', ()=>{ const a = activeText(); addText(a && a.text === t.value ? '글자' : (t.value.trim() || '글자')); }, { class:'btn-p' }), o && btn('다 고쳤어요', ()=>{ cv.discardActiveObject(); cv.requestRenderAll(); })),
          field('글꼴', chips(cfg.FONTS.map(f=>[f.name, f.family]), txt.family, v=>{ txt.family = v; restyle(true); })),
          slider('크기', txt.size, 2, 30, v=>{ txt.size = v; restyle(); }, ()=>restyle(true), v=>v+'%', .5),
          field('색', st.colorPick(txt.color, (c, done)=>{ txt.color = c; restyle(done); })),
          field('꾸미기', chips([['테두리','line'],['바탕 띠','box'],['없음','none']], txt.deco, v=>{ txt.deco = v; restyle(true); })),
          h('p', { class:'hint' }, '사진 위의 글자는 끌어서 옮기고, 모서리로 키우거나 돌리고, 두 번 누르면 그 자리에서 고칩니다.'));
      }
    },
    { id:'draw', label:'그리기',
      show(box){
        penOn();
        box.append(field('모양', chips([['자유롭게','free'],['네모','rect'],['동그라미','circle'],['화살표','arrow'],['고른 것 옮기기','move']], pen.shape, v=>{ pen.shape = v; v === 'move' ? penOff() : penOn(); })),
          field('색', st.colorPick(pen.color, c=>{ pen.color = c; if(pen.shape !== 'move') penOn(); })),
          slider('굵기', pen.width, .2, 6, v=>{ pen.width = v; if(pen.shape !== 'move') penOn(); }, null, v=>v.toFixed(1), .1));
      },
      leave(){ penOff(); if(pen.shape === 'move') pen.shape = 'free'; }
    },
    { id:'hide', label:'얼굴 가리기',
      show(box){
        const w = .22, hh = Math.min(.5, w*geo.w/geo.h);
        region = st.regionBox(wrap, { size:()=>[geo.w, geo.h], init:{ x:.5-w/2, y:Math.max(0, .4-hh/2), w, h:hh } });
        box.append(h('p', { class:'hint', style:'margin-top:0' }, '네모를 가릴 곳에 맞추고 누르세요. 여러 군데 할 수 있습니다.'),
          h('div', { class:'row' }, btn('▦ 여기를 모자이크', ()=>{ const r = region.get(); mos.push(corners({ x:r.x*geo.w, y:r.y*geo.h, w:r.w*geo.w, h:r.h*geo.h }, matrix().inverse())); render(); hist.push(); }, { class:'btn-p' }),
            btn('마지막 것 취소', ()=>{ if(mos.length){ mos = mos.slice(0, -1); render(); hist.push(); } })));
      }
    },
    { id:'image', label:'그림 얹기',
      show(box){
        box.append(h('p', { class:'hint', style:'margin-top:0' }, '단체 표시나 다른 사진을 위에 얹습니다. 바탕이 투명한 PNG 가 깔끔합니다.'),
          st.picker('＋ 그림 고르기', 'image/*', false, async([f])=>{ try{
            const im = await loadImage(f), c = st.canvas(im.naturalWidth*Math.min(1, 2000/im.naturalWidth), im.naturalHeight*Math.min(1, 2000/im.naturalWidth)); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
            const o = style(new F.FabricImage(c, { originX:'center', originY:'center' })); o.scale(Math.min(geo.w*.25/c.width, geo.h*.25/c.height)); o.set({ left:geo.w*.84, top:geo.h*.16 }); o.setCoords();
            cv.add(o); cv.setActiveObject(o); cv.requestRenderAll(); hist.push(); }catch(e){ alert(e.message); } }, { class:'btn-p' }),
          slider('고른 것 진하기', Math.round(((cv.getActiveObject() || {}).opacity ?? 1)*100), 10, 100, v=>{ const o = cv.getActiveObject(); if(o){ o.set('opacity', v/100); cv.requestRenderAll(); } }, ()=>{ if(cv.getActiveObject()) hist.push(); }, v=>v+'%'));
      }
    },
    { id:'save', label:'저장',
      show(box){
        const res = h('div'), stat = h('div', { class:'hint', role:'status', id:'st-attach-status' });
        const month = h('input', { type:'month', value:st.app.photoMonth(), 'aria-label':'회의록의 달' });
        const go = async()=>{ res.replaceChildren(h('p', { class:'hint' }, '사진을 만드는 중…')); await st.breathe(); try{
          const r = await make(); res.replaceChildren(h('p', { class:'hint' }, r.w+'×'+r.h+' · '+st.fmtSize(r.blob.size)), st.saveButtons(r.blob, r.name, ()=>hist.saved()));
          return r; }catch(e){ res.replaceChildren(h('p', { class:'hint' }, '❌ '+e.message)); } };
        box.append(field('크기', chips(cfg.PHOTO_SIZES, out.size, v=>{ out.size = v; go(); })),
          field('형식', chips([['JPG (사진)','image/jpeg'],['PNG (투명 바탕)','image/png']], out.type, v=>{ out.type = v; go(); })),
          slider('화질', Math.round(out.q*100), 50, 100, null, v=>{ out.q = v/100; go(); }, v=>v+'%'), res,
          h('div', { class:'st-line' }, field('회의록에 넣기', month, btn('📎 이 달 회의록 사진으로', async e=>{
            const b = e.currentTarget; b.disabled = true; try{ const r = await go(); if(r && await st.app.attachPhoto(st.toFile(r.blob, r.name), month.value, stat.id)) hist.saved(); }finally{ b.disabled = false; } })), stat));
        go();
      }
    }
  ];
  function showPanel(id){
    const old = PANELS.find(p=>p.id === panel);
    if(id !== panel && old && old.leave) old.leave();
    if(region){ region.remove(); region = null; }
    if(id === 'draw' && cv.getActiveObject()){ panel = 'draw'; cv.discardActiveObject(); }
    panel = id;
    tabs.querySelectorAll('button').forEach(b=>b.classList.toggle('on', b.dataset.id === id));
    body.replaceChildren(); PANELS.find(p=>p.id === id).show(body); cv.requestRenderAll();
  }
  return { el, open, pause(){}, dirty:()=>!!src && hist.dirty };
}
