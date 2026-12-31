/* 동영상 편집 (Mediabunny + 색감은 Fabric)
   클립(동영상·사진·제목 화면)을 한 줄로 잇고 자르고, 색감·자막·배경음악을 넣어 MP4 하나로 만든다.
   화면에 보이는 그림과 저장되는 그림은 똑같이 LAYERS 를 차례로 거친다. 그래서 LAYERS 에 그리는 함수를 하나 더하면
   미리보기와 저장에 함께 나타난다. 메뉴는 PANELS 에 더한다. */
export function create(st){
  const { h, btn, chips, slider, field, cfg } = st;
  const RATE = 48000, FADE = .5;
  let M = null, seq = 1;
  /* 편집 내용. clips: 차례대로 / caps: 자막(전체 시간 기준) / music: 배경음악 */
  let P = { clips:[], caps:[], music:null, ratio:'src', size:'auto', fade:false, quality:'high' };
  let sel = null, capSel = null, panel = 'clip', T = 0, playing = false, busy = null, result = null;

  /* ════ 시간 계산 ════ */
  const clipLen = c => (c.out - c.in)/c.speed;
  const total = () => P.clips.reduce((s, c)=>s + clipLen(c), 0);
  function at(t){                                            // t 초에 나오는 클립
    let s = 0;
    for(let i=0; i<P.clips.length; i++){ const n = clipLen(P.clips[i]); if(t < s+n - 1e-6 || i === P.clips.length-1) return { c:P.clips[i], i, start:s, len:n }; s += n; }
    return null;
  }
  const startOf = c => { let s = 0; for(const x of P.clips){ if(x === c) return s; s += clipLen(x); } return 0; };
  const sized = c => c.rot % 2 ? [c.m.h, c.m.w] : [c.m.w, c.m.h];
  const lead = () => P.clips.find(c=>c.m.kind === 'video') || P.clips.find(c=>c.m.kind === 'photo');
  function frameSize(){                                      // 만들 동영상의 크기 (짝수여야 한다)
    const l = lead(), [w0, h0] = l ? sized(l) : [1920, 1080], r = P.ratio === 'src' ? w0/h0 : P.ratio;
    let short = P.size === 'src' ? Math.min(w0, h0) : P.size === 'auto' ? Math.min(1080, Math.max(360, Math.min(w0, h0))) : P.size;
    if(!l || l.m.kind !== 'video') short = typeof P.size === 'number' ? P.size : 1080;
    let W = r >= 1 ? short*r : short, H = r >= 1 ? short : short/r; const k = Math.min(1, 3840/Math.max(W, H));
    const even = v => Math.max(2, Math.round(v*k/2)*2); return [even(W), even(H)];
  }
  function frameRate(){                                      // 첫 동영상과 같게, 최대 60
    const v = P.clips.find(c=>c.m.kind === 'video' && c.m.fps); if(!v) return 30;
    let f = v.m.fps; while(f > 61) f /= 2;
    return [24000/1001, 24, 25, 30000/1001, 30, 50, 60000/1001, 60].reduce((a, b)=>Math.abs(b-f) < Math.abs(a-f) ? b : a);
  }

  /* ════ 그리기: 미리보기와 저장이 함께 쓴다 ════
     f = { W,H, t(전체 시간), total, c(클립), ct(클립 안에서 흐른 시간), len, src(그림), sw,sh, tmp(작업용 캔버스들) } */
  function layerClip(x, f){
    const { W, H, c } = f;
    x.fillStyle = c.m.kind === 'title' ? c.bg : '#000'; x.fillRect(0, 0, W, H);
    if(c.m.kind === 'title'){ drawText(x, W, H, { ...c.title, pos:'mid' }, 1); return; }
    if(!f.src) return;
    const odd = c.rot % 2, w0 = odd ? f.sh : f.sw, h0 = odd ? f.sw : f.sh, cover = c.fit === 'cover';
    const k = cover ? Math.max(W/w0, H/h0) : Math.min(W/w0, H/h0), w = w0*k, hh = h0*k;
    const bw = Math.min(W, Math.round(w)), bh = Math.min(H, Math.round(hh)), a = f.tmp.a, z = c.zoom ? 1 + .1*Math.min(1, f.ct/f.len) : 1;
    if(a.width !== bw || a.height !== bh){ a.width = bw; a.height = bh; }
    const g = a.getContext('2d'); g.setTransform(1,0,0,1,0,0); g.imageSmoothingQuality = 'high';
    g.translate(cover ? (bw-w)*c.pos + w/2 : bw/2, cover ? (bh-hh)*c.pos + hh/2 : bh/2); g.rotate(c.rot*Math.PI/2); g.scale(z, z);
    const dw = odd ? hh : w, dh = odd ? w : hh; g.drawImage(f.src, -dw/2, -dh/2, dw, dh);
    const pic = st.color.isPlain(c.adj) ? a : st.color.apply(a, c.adj);
    if(c.fit === 'blur' && (bw < W-2 || bh < H-2)){          // 빈 곳을 흐린 화면으로 채우기: 아주 작게 줄였다 크게 늘린다
      const s = f.tmp.s; s.width = 24; s.height = Math.max(2, Math.round(24*H/W)); const sx = s.getContext('2d'), q = Math.max(s.width/bw, s.height/bh); sx.imageSmoothingQuality = 'high';
      sx.drawImage(pic, (s.width-bw*q)/2, (s.height-bh*q)/2, bw*q, bh*q);
      x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(s, 0, 0, W, H); x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, 0, W, H);
    }
    x.drawImage(pic, Math.round((W-bw)/2), Math.round((H-bh)/2));
  }
  function layerFade(x, f){                                  // 클립 사이를 어둡게 넘기기
    if(!P.fade) return;
    const n = Math.min(FADE, f.len/3), a = Math.min(1, f.ct/n, (f.len - f.ct)/n); if(a >= 1) return;
    x.fillStyle = 'rgba(0,0,0,'+(1 - Math.max(0, a))+')'; x.fillRect(0, 0, f.W, f.H);
  }
  function layerCaptions(x, f){
    P.caps.forEach(c=>{ if(f.t < c.from || f.t >= c.to || !c.text.trim()) return; const n = Math.min(.25, (c.to-c.from)/4); drawText(x, f.W, f.H, c, Math.min(1, (f.t-c.from)/n + .15, (c.to-f.t)/n + .15)); });
  }
  const LAYERS = [layerClip, layerFade, layerCaptions];      // ← 새 효과는 여기에

  function drawText(x, W, H, c, alpha){
    const px = Math.min(W, H)*c.size/100, max = W*.9, lines = [];
    x.save(); x.font = st.fontStr(c.family, px); x.textAlign = 'center'; x.textBaseline = 'middle'; x.globalAlpha = alpha;
    String(c.text).split('\n').forEach(p=>{                  // 길면 띄어쓰기에서 줄을 바꾸고, 그래도 길면 글자에서 바꾼다
      let line = '';
      p.split(/(\s+)/).forEach(word=>{
        if(x.measureText(line+word).width <= max || !word.trim()){ line += word; return; }
        if(line.trim()){ lines.push(line.trim()); line = ''; }
        for(const ch of word){ if(line && x.measureText(line+ch).width > max){ lines.push(line); line = ''; } line += ch; }
      });
      lines.push(line.trim());
    });
    const lh = px*1.28, all = lh*lines.length, y0 = c.pos === 'top' ? H*.06 : c.pos === 'mid' ? (H-all)/2 : H*.94 - all, light = /^#(f|e)/i.test(c.color);
    lines.forEach((t, i)=>{
      const y = y0 + lh*(i+.5);
      if(c.deco === 'box' && t){ const w = x.measureText(t).width + px*.7; x.fillStyle = light ? 'rgba(20,16,14,.66)' : 'rgba(255,255,255,.8)'; x.fillRect((W-w)/2, y-lh/2, w, lh+1); }
      if(c.deco === 'line'){ x.lineWidth = px*.16; x.lineJoin = 'round'; x.strokeStyle = light ? 'rgba(20,16,14,.9)' : 'rgba(255,255,255,.92)'; x.strokeText(t, W/2, y); }
      x.fillStyle = c.color; x.fillText(t, W/2, y);
    });
    x.restore();
  }
  const tmpSet = () => ({ a:st.canvas(2,2), s:st.canvas(2,2) });
  function compose(x, W, H, t, hit, src, sw, sh, tmp){
    x.setTransform(1,0,0,1,0,0); x.globalAlpha = 1;
    LAYERS.forEach(l=>l(x, { W, H, t, total:total(), c:hit.c, ct:t-hit.start, len:hit.len, src, sw, sh, tmp }));
  }

  /* ════ 파일 읽기 ════ */
  const FORMATS = () => [M.MP4, M.QTFF, M.WEBM, M.MATROSKA, M.MPEG_TS, M.MP3, M.WAVE, M.OGG, M.ADTS, M.FLAC].filter(Boolean);
  const openInput = file => new M.Input({ formats:FORMATS(), source:new M.BlobSource(file) });
  const videoEl = url => new Promise((ok, no)=>{
    const v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.src = url;
    const late = setTimeout(()=>no(new Error('late')), 20000);
    v.onloadeddata = ()=>{ clearTimeout(late); ok(v); }; v.onerror = ()=>{ clearTimeout(late); no(new Error('play')); }; v.load();
  });
  async function readVideo(file){
    let input = openInput(file);
    if(!await input.canRead()) throw new Error('읽을 수 없는 형식입니다 (MP4·MOV·MTS·MKV·WebM 을 넣을 수 있습니다)');
    let v = await input.getPrimaryVideoTrack(); if(!v) throw new Error('동영상이 들어 있지 않습니다');
    if(!await v.canDecode()) throw new Error('이 브라우저가 '+String(await v.getCodec() || '이').toUpperCase()+' 방식 영상을 풀지 못합니다. 카메라·휴대폰 설정을 H.264(호환성 우선)로 바꾸거나 컴퓨터의 크롬·엣지·브레이브에서 열어 보세요');
    let url = URL.createObjectURL(file), el, src = file;
    try{ el = await videoEl(url); }
    catch(e){                                                // 캠코더 MTS 처럼 바로 재생되지 않는 그릇은 화질 그대로 MP4 에 옮겨 담는다
      URL.revokeObjectURL(url);
      const o = new M.Output({ format:new M.Mp4OutputFormat({ fastStart:'in-memory' }), target:new M.BufferTarget() });
      const cv = await M.Conversion.init({ input, output:o, tracks:'primary', showWarnings:false });
      if(!cv.isValid) throw new Error('이 영상은 브라우저에서 재생할 수 없습니다');
      await cv.execute(); src = new Blob([o.target.buffer], { type:'video/mp4' });
      url = URL.createObjectURL(src); el = await videoEl(url).catch(()=>{ throw new Error('이 영상은 브라우저에서 재생할 수 없습니다'); });
      input = openInput(src); v = await input.getPrimaryVideoTrack();
    }
    const a = await input.getPrimaryAudioTrack(), first = await v.getFirstTimestamp();
    const end = await v.computeDuration(), rate = (await v.computePacketStats(120)).averagePacketRate;
    const m = { kind:'video', name:file.name, file:src, url, el, input, v, a, first, dur:Math.max(.1, end), w:await v.getDisplayWidth(), h:await v.getDisplayHeight(), fps:rate, sound:!!a && await a.canDecode() };
    el.addEventListener('seeked', ()=>{ if(!playing) draw(); });
    if(a && !m.sound) say('⚠️ '+file.name+': 소리를 풀 수 없어 소리 없이 넣습니다.');
    thumbs(m);
    return m;
  }
  async function readPhoto(file){
    const url = URL.createObjectURL(file), im = new Image(); im.src = url;
    try{ await im.decode(); }catch(e){ throw new Error('이 사진을 열 수 없습니다. JPG 로 바꿔 주세요'); }finally{ setTimeout(()=>URL.revokeObjectURL(url), 1000); }
    const k = Math.min(1, 2600/Math.max(im.naturalWidth, im.naturalHeight)), c = st.canvas(im.naturalWidth*k, im.naturalHeight*k);
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
    const m = { kind:'photo', name:file.name, pic:c, w:c.width, h:c.height, dur:600 };
    m.strip = st.canvas(96*c.width/c.height*.6, 58); m.strip.getContext('2d').drawImage(c, 0, 0, m.strip.width, m.strip.height); m.shots = 1;
    return m;
  }
  async function thumbs(m){                                  // 자르기 막대에 깔 작은 그림들
    const n = 12, hh = 58, w = Math.max(20, Math.round(hh*Math.min(2, m.w/m.h))); m.strip = st.canvas(w*n, hh); m.shots = n;
    const x = m.strip.getContext('2d'); x.fillStyle = '#ddd'; x.fillRect(0, 0, w*n, hh);
    try{
      const sink = new M.CanvasSink(m.v, { width:w, height:hh, fit:'cover', poolSize:2 }); let i = 0;
      for await(const s of sink.canvasesAtTimestamps(Array.from({ length:n }, (_, k)=>Math.max(m.first, (k+.5)/n*m.dur)))){ if(s) x.drawImage(s.canvas, i*w, 0); i++; if(i === 1 || i % 4 === 0) paintThumbs(m); }
    }catch(e){ console.warn('작은 그림을 만들지 못함', e); }
    paintThumbs(m);
  }
  const newClip = (m, len) => ({ id:seq++, m, in:m.kind === 'video' ? Math.max(0, m.first) : 0, out:m.kind === 'video' ? m.dur : len, speed:1, vol:1, rot:0, fit:'contain', pos:.5, zoom:false, adj:st.color.blank() });
  async function open(files){
    if(busy) return;
    const fails = []; let n = 0;
    try{ say('편집 도구를 준비하는 중…'); M = await st.lib('mediabunny'); await st.color.ready(); }catch(e){ say('❌ '+e.message); return; }
    if(!window.VideoEncoder || !window.VideoDecoder){ say('❌ 이 브라우저는 동영상 편집을 지원하지 않습니다. 최신 크롬·엣지·브레이브나 아이폰 iOS 26 이상에서 열어 주세요.'); return; }
    for(const f of files){
      say('여는 중 ('+(++n)+'/'+files.length+') '+f.name);
      try{
        if(f.type.startsWith('audio/') || /\.(mp3|m4a|wav|aac|flac|ogg)$/i.test(f.name)) await setMusic(f);
        else { const c = newClip(await (st.isImage(f) ? readPhoto(f) : readVideo(f)), 4); P.clips.push(c); sel = c; }
      }catch(e){ console.error(e); fails.push(f.name+': '+e.message); }
    }
    say(fails.length ? '❌ '+fails.join(' / ') : '');
    if(P.clips.length){ empty.style.display = 'none'; work.style.display = ''; hist.at0 ? hist.push() : (hist.reset(), hist.at0 = true); changed(); if(sel) seek(startOf(sel)); showPanel(panel); }
  }
  async function setMusic(f){
    const input = openInput(f), a = await input.canRead() ? await input.getPrimaryAudioTrack() : null;
    if(!a || !await a.canDecode()) throw new Error('읽을 수 없는 소리 파일입니다 (MP3·M4A·WAV)');
    const el = new Audio(URL.createObjectURL(f)); el.preload = 'auto';
    P.music = { m:{ name:f.name, a, el, dur:await a.computeDuration() }, vol:.5, loop:true, fade:true };
  }

  /* ════ 되돌리기 ════ */
  const hist = st.history(()=>({ ...P, clips:P.clips.map(c=>({ ...c, adj:{ ...c.adj }, title:c.title && { ...c.title } })), caps:P.caps.map(c=>({ ...c })), music:P.music && { ...P.music } }),
    s=>{ stop(); const id = sel && sel.id; P = { ...s, clips:s.clips.map(c=>({ ...c, adj:{ ...c.adj }, title:c.title && { ...c.title } })), caps:s.caps.map(c=>({ ...c })), music:s.music && { ...s.music } };
      sel = P.clips.find(c=>c.id === id) || P.clips[0] || null; capSel = null; changed(); showPanel(panel); }, ()=>hist.sync());
  const commit = () => { followCaps(); hist.push(); changed(); };
  /* 자막은 붙인 장면을 따라간다: 앞에 클립을 넣거나 순서·길이를 바꿔도 같은 장면에 남고, 그 장면이 잘려 나가면 함께 빠진다.
     b = 붙은 자리 { id 클립, m 파일, s 파일 안의 위치, f 그때의 시작 시각 }. 시작 시각을 손으로 고친 자막은 새 자리에 다시 붙인다. */
  function followCaps(){
    let cut = 0;
    P.caps = P.caps.filter(c=>{
      if(!c.b || c.b.f !== c.from) return true;
      const has = x => c.b.s >= x.in - 1e-6 && c.b.s < x.out - 1e-6, own = P.clips.find(x=>x.id === c.b.id), k = own && has(own) ? own : P.clips.find(x=>x.m === c.b.m && has(x)) || (own && c.b.s < own.in ? own : null);
      if(!k){ if(P.clips.length) cut++; return false; }
      const len = c.to - c.from; c.from = startOf(k) + Math.max(0, c.b.s - k.in)/k.speed; c.to = c.from + len; c.b = { ...c.b, f:c.from };
      return true;
    });
    P.caps.forEach(c=>{ if(!c.b || c.b.f !== c.from){ const hit = at(c.from); if(hit) c.b = { id:hit.c.id, m:hit.c.m, s:hit.c.in + (c.from - hit.start)*hit.c.speed, f:c.from }; } });
    P.caps.sort((a, b)=>a.from - b.from);
    if(cut) say('빠진 장면에 붙어 있던 자막 '+cut+'개도 함께 뺐습니다. (되돌리기로 살릴 수 있습니다)');
  }

  /* ════ 화면 뼈대 ════ */
  const view = st.canvas(960, 540), vx = view.getContext('2d'), tmp = tmpSet();
  const status = h('div', { class:'hint', role:'status' });
  const say = t => { status.textContent = t; };
  const ACCEPT = 'video/*,image/*,.mts,.m2ts,.mkv';
  const adder = more => st.picker('＋ 동영상·사진 넣기', ACCEPT, true, open, more);
  const empty = h('div', { class:'st-empty' }, h('p', {}, '동영상이나 사진을 고르거나 여기에 끌어다 놓으세요. 여러 개를 고르면 차례로 이어 붙입니다.'), adder({ class:'btn-p' }));
  const playBtn = btn('▶ 재생', ()=>playing ? stop() : play(), { class:'st-play' });
  const bar = h('input', { type:'range', min:0, max:1000, 'aria-label':'재생 위치', oninput(){ stop(); seek(this.value/1000*total()); } }), clock = h('span', { class:'st-clock' });
  const line = h('div', { class:'st-line-clips' }), tabs = h('div', { class:'st-tabs' }), body = h('div', { class:'st-panel' });
  const stage = h('div', { class:'st-stage' }, h('div', { class:'st-cv' }, view));
  const cover = h('div', { class:'st-busy', style:'display:none' });
  const work = h('div', { class:'st-work', style:'display:none' },
    h('div', { class:'row st-top' }, adder({ class:'btn-p' }), btn('＋ 제목 화면', addTitle), ...hist.ui()),
    h('div', { class:'st-cols' }, h('div', { class:'st-left' }, stage, h('div', { class:'st-bar' }, playBtn, bar, clock), line), h('div', { class:'st-right' }, tabs, body)), cover);
  const el = h('div', { class:'card' }, empty, work, status);

  function changed(){                                        // 편집 내용이 바뀐 뒤 화면 맞추기
    const [W, H] = frameSize(), k = Math.min(1, 960/Math.max(W, H)), w = Math.round(W*k), hh = Math.round(H*k);
    if(view.width !== w || view.height !== hh){ view.width = w; view.height = hh; }
    T = Math.min(T, Math.max(0, total() - .001)); drawLine(); draw();
  }
  function drawLine(){
    line.replaceChildren(...P.clips.map((c, i)=>{
      const t = st.canvas(92, 52); t.className = 'st-thumb'; t.dataset.m = c.id;
      const d = h('button', { type:'button', class:'st-clip'+(c === sel ? ' on' : ''), title:c.m.name, onclick(){ stop(); sel = c; seek(startOf(c)); drawLine(); showPanel(panel === 'color' ? 'color' : 'clip'); } }, t, h('span', {}, (i+1)+'. '+(c.m.kind === 'title' ? '제목' : c.m.kind === 'photo' ? '사진' : '영상')+' '+st.fmtTime(clipLen(c))));
      paintThumb(t, c); return d;
    }));
    const on = line.querySelector('.on'); if(on) line.scrollLeft = Math.max(0, on.offsetLeft - line.clientWidth/2 + 50);
  }
  function paintThumb(t, c){
    const x = t.getContext('2d'); x.fillStyle = '#222'; x.fillRect(0, 0, t.width, t.height);
    if(c.m.kind === 'title'){ x.fillStyle = c.bg; x.fillRect(0, 0, 92, 52); drawText(x, 92, 52, { ...c.title, pos:'mid', size:c.title.size*1.4 }, 1); return; }
    const s = c.m.strip; if(!s) return;
    const w = s.width/c.m.shots, i = Math.min(c.m.shots-1, Math.max(0, Math.floor(c.in/c.m.dur*c.m.shots))), k = Math.max(92/w, 52/s.height); x.drawImage(s, i*w, 0, w, s.height, (92-w*k)/2, (52-s.height*k)/2, w*k, s.height*k);
  }
  function paintThumbs(m){
    P.clips.forEach(c=>{ if(c.m === m){ const t = line.querySelector('[data-m="'+c.id+'"]'); if(t) paintThumb(t, c); } });
    if(sel && sel.m === m && trimPaint) trimPaint();
  }

  /* ════ 미리보기 재생 ════ */
  let raf = 0, lastTick = 0, active = null, readied = new Set();
  function draw(){
    if(!P.clips.length) return;
    const hit = at(T), m = hit.c.m, src = m.kind === 'video' ? (m.el.readyState >= 2 ? m.el : null) : m.pic;
    if(m.kind !== 'video' || src) compose(vx, view.width, view.height, T, hit, src, m.w, m.h, tmp);
    const n = total(); if(document.activeElement !== bar || playing) bar.value = n ? T/n*1000 : 0; clock.textContent = st.fmtTime(T)+' / '+st.fmtTime(n);
    if(trimPaint) trimPaint();
  }
  const place = hit => hit.c.in + (T - hit.start)*hit.c.speed;
  function seek(t){
    T = Math.max(0, Math.min(t, total() - .001)); const hit = at(T); if(!hit) return;
    if(hit.c.m.kind === 'video'){ const p = place(hit), v = hit.c.m.el; if(Math.abs(v.currentTime - p) > .004) v.currentTime = p; }
    draw();
  }
  function enter(hit){                                       // 재생이 새 클립으로 들어갈 때
    if(active && active.m.kind === 'video' && active.m !== hit.c.m) active.m.el.pause();
    active = hit.c; if(hit.c.m.kind !== 'video') return;
    const v = hit.c.m.el, p = place(hit); v.playbackRate = hit.c.speed; v.muted = hit.c.speed !== 1 || !hit.c.vol; v.volume = hit.c.vol;
    if(Math.abs(v.currentTime - p) > .08) v.currentTime = p;
    v.play().catch(()=>stop());
    const nx = P.clips[hit.i+1]; if(nx && nx.m.kind === 'video' && nx.m !== hit.c.m) nx.m.el.currentTime = nx.in;   // 다음 클립을 미리 맞춰 둔다
  }
  function play(){
    if(!P.clips.length || busy) return;
    if(T >= total() - .05) T = 0;
    P.clips.forEach(c=>{ if(c.m.kind === 'video' && !readied.has(c.m)){ readied.add(c.m); if(c !== at(T).c){ c.m.el.muted = true; c.m.el.play().then(()=>{ if(active !== c) c.m.el.pause(); }).catch(()=>{}); } } });   // 휴대폰: 손으로 누른 때에만 소리 재생이 허락된다
    playing = true; playBtn.textContent = '⏸ 멈춤'; active = null; lastTick = performance.now(); musicSync(true); raf = requestAnimationFrame(tick);
  }
  function stop(){
    if(!playing) return; playing = false; cancelAnimationFrame(raf); playBtn.textContent = '▶ 재생';
    P.clips.forEach(c=>c.m.el && c.m.el.pause()); if(P.music) P.music.m.el.pause(); active = null; draw();
  }
  function musicGain(t){ const u = P.music, n = total(); return u.vol*(u.fade ? Math.min(1, t/.5 + .01, Math.max(0, n-t)/2) : 1); }
  function musicSync(start){
    const u = P.music; if(!u) return; const e = u.m.el, p = u.loop ? T % u.m.dur : T;
    if(p >= u.m.dur){ e.pause(); return; }
    e.volume = Math.max(0, Math.min(1, musicGain(T))); if(start || Math.abs(e.currentTime - p) > .3) e.currentTime = p; if(e.paused) e.play().catch(()=>{});
  }
  function tick(now){
    if(!playing) return;
    if(!st.visible || document.hidden){ stop(); return; }
    const dt = Math.min(.25, (now - lastTick)/1000); lastTick = now;
    let hit = at(T); if(active !== hit.c) enter(hit);
    const c = hit.c, end = hit.start + hit.len;
    if(c.m.kind === 'video'){
      const v = c.m.el; if(!v.seeking && v.readyState >= 2) T = Math.max(hit.start, hit.start + (v.currentTime - c.in)/c.speed);
      if(v.ended || v.currentTime >= c.out - .015) T = end;
    } else T += dt;
    if(T >= end - 1e-4){ if(hit.i === P.clips.length-1){ T = total() - .001; stop(); return; } T = end + 1e-5; }
    else draw();
    musicSync(); raf = requestAnimationFrame(tick);
  }

  /* ════ 클립 다루기 ════ */
  function addTitle(){
    const m = { kind:'title', name:'제목 화면', w:16, h:9, dur:600 }, c = newClip(m, 3);
    c.bg = '#000000'; c.title = { text:'교하성당', family:'Noto Serif KR', size:12, color:'#FFFFFF', deco:'none' };
    P.clips.splice(sel ? P.clips.indexOf(sel) : 0, 0, c); sel = c; commit(); seek(startOf(c)); showPanel('clip'); st.useFont(c.title.family, c.title.text).then(()=>{ drawLine(); draw(); });
  }
  function move(d){ const i = P.clips.indexOf(sel), j = i+d; if(j < 0 || j >= P.clips.length) return; stop(); P.clips.splice(i, 1); P.clips.splice(j, 0, sel); commit(); seek(startOf(sel)); }
  function split(){
    stop(); const hit = at(T); if(!hit || hit.c.m.kind === 'title') return; const c = hit.c, p = place(hit);
    if(T - hit.start < .1 || hit.start + hit.len - T < .1){ say('나눌 곳으로 재생 위치를 먼저 옮기세요.'); return; }
    const b = { ...c, id:seq++, adj:{ ...c.adj } }; b.in = p; c.out = p;
    P.clips.splice(hit.i+1, 0, b); sel = b; say(''); commit(); seek(startOf(b)); showPanel('clip');
  }
  function removeClip(){ stop(); const i = P.clips.indexOf(sel); P.clips.splice(i, 1); sel = P.clips[Math.min(i, P.clips.length-1)] || null; commit(); if(sel){ seek(startOf(sel)); showPanel('clip'); } else { body.replaceChildren(h('p', { class:'hint' }, '클립이 없습니다. 동영상이나 사진을 넣으세요.')); vx.clearRect(0, 0, view.width, view.height); } }

  /* ── 시작·끝을 끌어서 정하는 막대 ── */
  let trimPaint = null;
  function trimBar(c, onmove){
    const cvs = st.canvas(12, 12); cvs.className = 'st-trim-pic';
    const a = h('i', { class:'st-trim-a' }), b = h('i', { class:'st-trim-b' }), now = h('i', { class:'st-trim-now' }), box = h('div', { class:'st-trim' }, cvs, a, b, now);
    trimPaint = () => {
      const s = c.m.strip; if(s && (cvs.width !== s.width || cvs.height !== s.height)){ cvs.width = s.width; cvs.height = s.height; } if(s) cvs.getContext('2d').drawImage(s, 0, 0);
      a.style.width = c.in/c.m.dur*100+'%'; b.style.width = (1 - c.out/c.m.dur)*100+'%';
      const hit = at(T); now.style.display = hit && hit.c === c ? '' : 'none'; if(hit && hit.c === c) now.style.left = place(hit)/c.m.dur*100+'%';
    };
    box.addEventListener('pointerdown', e=>{
      e.preventDefault(); stop(); box.setPointerCapture(e.pointerId);
      const r = box.getBoundingClientRect(), t = ev => Math.min(1, Math.max(0, (ev.clientX - r.left)/r.width))*c.m.dur, px = c.m.dur/r.width, t0 = t(e);
      const da = Math.abs(t0 - c.in), db = Math.abs(t0 - c.out), what = Math.min(da, db) < 22*px ? (da <= db ? 'in' : 'out') : 'now';
      const go = ev => {
        const v = t(ev);
        if(what === 'in'){ c.in = Math.min(Math.max(c.m.first, v), c.out - .1); seek(startOf(c)); }
        else if(what === 'out'){ c.out = Math.max(Math.min(c.m.dur, v), c.in + .1); seek(startOf(c) + clipLen(c) - .04); }
        else seek(startOf(c) + (Math.min(Math.max(v, c.in), c.out - .01) - c.in)/c.speed);
        onmove();
      };
      const up = () => { box.removeEventListener('pointermove', go); box.removeEventListener('pointerup', up); box.removeEventListener('pointercancel', up); if(what !== 'now') commit(); };
      go(e); box.addEventListener('pointermove', go); box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
    });
    return box;
  }

  /* ════ 아래 메뉴 — 새 기능은 여기에 { id, label, show(칸) } 을 더한다 ════ */
  const num = (v, min, set) => h('input', { type:'number', step:.1, min, value:Math.round(v*10)/10, class:'st-num', onchange(){ const n = parseFloat(this.value); if(isFinite(n)) set(n); showPanel(panel); } });
  const textStyle = (c, live, done) => [                     // 자막과 제목 화면이 함께 쓰는 글자 모양
    field('글꼴', chips(cfg.FONTS.map(f=>[f.name, f.family]), c.family, async v=>{ c.family = v; await st.useFont(v, c.text); live(); done(); })),
    slider('크기', c.size, 3, 24, v=>{ c.size = v; live(); }, done, v=>v+'%', .5),
    field('색', st.colorPick(c.color, (v, end)=>{ c.color = v; live(); if(end) done(); })),
    field('꾸미기', chips([['테두리','line'],['바탕 띠','box'],['없음','none']], c.deco, v=>{ c.deco = v; live(); done(); }))
  ];
  const textBox = (c, live, done) => { const t = h('textarea', { class:'st-text', 'aria-label':'글자', placeholder:'글자를 쓰세요', oninput(){ c.text = this.value; live(); st.useFont(c.family, c.text).then(live); }, onchange:done }); t.value = c.text; return t; };
  const PANELS = [
    { id:'clip', label:'클립 다듬기',
      show(box){
        const c = sel; if(!c) return; const len = h('b'), a = h('span'), upd = () => { len.textContent = st.fmtTime(clipLen(c)); a.textContent = st.fmtTime(c.in)+' ~ '+st.fmtTime(c.out); };
        const acts = h('div', { class:'row' }, btn('◀ 앞으로', ()=>move(-1)), btn('뒤로 ▶', ()=>move(1)), c.m.kind !== 'title' && btn('✂️ 여기서 나누기', split), btn('🗑 빼기', removeClip, { class:'btn-danger' }));
        box.append(h('p', { class:'st-name' }, c.m.name));
        if(c.m.kind === 'video'){
          box.append(trimBar(c, upd), h('p', { class:'hint', style:'margin-top:4px' }, '남길 부분 ', a, ' · 길이 ', len, ' — 노란 손잡이를 끌거나 숫자로 정하세요.'),
            h('div', { class:'row' }, '시작', num(c.in, 0, v=>{ c.in = Math.min(Math.max(c.m.first, v), c.out-.1); commit(); seek(startOf(c)); }), '초  끝', num(c.out, 0, v=>{ c.out = Math.max(Math.min(c.m.dur, v), c.in+.1); commit(); }), '초',
              btn('지금부터', ()=>{ const hit = at(T); if(hit.c === c){ c.in = Math.min(place(hit), c.out-.1); commit(); seek(startOf(c)); showPanel('clip'); } }), btn('지금까지', ()=>{ const hit = at(T); if(hit.c === c && place(hit) > c.in+.1){ c.out = place(hit); commit(); showPanel('clip'); } })),
            acts, field('빠르기', chips(cfg.SPEEDS, c.speed, v=>{ stop(); c.speed = v; commit(); seek(startOf(c)); showPanel('clip'); })),
            c.speed !== 1 ? h('p', { class:'hint' }, '빠르기를 바꾼 클립은 소리를 뺍니다.') : c.m.sound ? slider('소리', Math.round(c.vol*100), 0, 100, v=>{ c.vol = v/100; c.m.el.volume = c.vol; c.m.el.muted = !v; }, commit, v=>v+'%') : h('p', { class:'hint' }, '소리가 없는 영상입니다.'));
        } else {
          box.append(h('div', { class:'row' }, '보이는 시간', num(c.out - c.in, .5, v=>{ c.out = c.in + Math.min(600, Math.max(.5, v)); commit(); }), '초'), acts);
          if(c.m.kind === 'title'){ const live = () => { drawLine(); draw(); }; box.append(textBox(c.title, live, commit), ...textStyle(c.title, live, commit), field('바탕색', st.colorPick(c.bg, (v, end)=>{ c.bg = v; live(); if(end) commit(); }))); return; }
          box.append(h('label', { class:'st-check' }, h('input', { type:'checkbox', checked:c.zoom, onchange(){ c.zoom = this.checked; commit(); } }), ' 천천히 다가가기'));
        }
        box.append(field('돌리기', btn('↺', ()=>{ c.rot = (c.rot+3)%4; commit(); }), btn('↻', ()=>{ c.rot = (c.rot+1)%4; commit(); })),
          field('화면 채우기', chips([['전체 보이기','contain'],['꽉 채우기','cover'],['흐린 배경','blur']], c.fit, v=>{ c.fit = v; commit(); showPanel('clip'); })),
          c.fit === 'cover' && slider('보일 자리', Math.round(c.pos*100), 0, 100, v=>{ c.pos = v/100; draw(); }, commit, v=>v+'%') || '');
        upd(); trimPaint && trimPaint();
      }
    },
    { id:'color', label:'색감',
      show(box){
        const c = sel; if(!c || c.m.kind === 'title'){ box.append(h('p', { class:'hint' }, '색감을 바꿀 동영상이나 사진 클립을 고르세요.')); return; }
        let wait = 0; box.append(h('p', { class:'st-name' }, (P.clips.indexOf(c)+1)+'번 클립 · '+c.m.name),
          st.colorPanel(c.adj, ()=>{ if(!wait) wait = requestAnimationFrame(()=>{ wait = 0; if(!playing) draw(); }); }, commit, P.clips.length > 1 && btn('모든 클립에 똑같이', ()=>{ P.clips.forEach(x=>{ if(x !== c) x.adj = { ...c.adj }; }); commit(); say('모든 클립에 같은 색감을 입혔습니다.'); })));
      }
    },
    { id:'cap', label:'자막',
      show(box){
        const add = btn('＋ 지금 자리에 자막', ()=>{ stop(); const last = P.caps[P.caps.length-1], c = { text:'자막', family:last ? last.family : cfg.FONTS[0].family, size:last ? last.size : 7, color:last ? last.color : '#FFFFFF', deco:last ? last.deco : 'line', pos:last ? last.pos : 'bottom', from:T, to:Math.min(total(), T+3) }; if(c.to - c.from < 1) c.from = Math.max(0, c.to-3); P.caps.push(c); capSel = c; commit(); showPanel('cap'); const t = body.querySelector('.st-text'); if(t){ t.focus(); t.select(); } }, { class:'btn-p' });
        const list = h('div', { class:'st-caps' }, P.caps.map(c=>h('button', { type:'button', class:'st-cap'+(c === capSel ? ' on' : ''), onclick(){ stop(); capSel = c; seek(c.from + Math.min(.4, (c.to-c.from)/2)); showPanel('cap'); } }, st.fmtTime(c.from)+'~'+st.fmtTime(c.to)+'  '+(c.text.trim().split('\n')[0].slice(0, 24) || '(빈 자막)'))));
        box.append(h('div', { class:'row' }, add), list);
        const c = P.caps.includes(capSel) ? capSel : null; if(!c){ if(P.caps.length) box.append(h('p', { class:'hint' }, '고칠 자막을 누르세요.')); return; }
        const live = () => { if(!playing) draw(); };
        box.append(textBox(c, live, ()=>{ commit(); showPanel('cap'); }),
          h('div', { class:'row' }, num(c.from, 0, v=>{ c.from = Math.max(0, Math.min(v, c.to-.2)); commit(); }), '초부터', num(c.to, 0, v=>{ c.to = Math.max(c.from+.2, v); commit(); }), '초까지', btn('지금부터', ()=>{ if(T < c.to-.2){ c.from = T; commit(); showPanel('cap'); } }), btn('지금까지', ()=>{ if(T > c.from+.2){ c.to = T; commit(); showPanel('cap'); } }), btn('🗑 지우기', ()=>{ P.caps.splice(P.caps.indexOf(c), 1); capSel = null; commit(); showPanel('cap'); }, { class:'btn-danger' })),
          field('자리', chips([['아래','bottom'],['가운데','mid'],['위','top']], c.pos, v=>{ c.pos = v; commit(); })), ...textStyle(c, live, commit));
      }
    },
    { id:'music', label:'배경음악',
      show(box){
        const u = P.music, pick = st.picker(u ? '다른 음악으로' : '＋ 음악 파일 고르기', 'audio/*,.mp3,.m4a,.wav', false, async([f])=>{ stop(); try{ M = await st.lib('mediabunny'); say('음악을 여는 중…'); await setMusic(f); say(''); commit(); showPanel('music'); }catch(e){ say('❌ '+f.name+': '+e.message); } }, { class:u ? '' : 'btn-p' });
        if(u) box.append(h('p', { class:'st-name' }, '♪ '+u.m.name+' ('+st.fmtTime(u.m.dur)+')'), slider('음악 소리', Math.round(u.vol*100), 0, 100, v=>{ u.vol = v/100; if(playing) musicSync(); }, commit, v=>v+'%'),
          h('label', { class:'st-check' }, h('input', { type:'checkbox', checked:u.loop, onchange(){ u.loop = this.checked; commit(); } }), ' 끝나면 되풀이'), h('label', { class:'st-check' }, h('input', { type:'checkbox', checked:u.fade, onchange(){ u.fade = this.checked; commit(); } }), ' 처음과 끝을 부드럽게'));
        box.append(h('div', { class:'row' }, pick, u && btn('🗑 음악 빼기', ()=>{ stop(); P.music = null; commit(); showPanel('music'); })), h('p', { class:'hint' }, '영상 소리의 크기는 [클립 다듬기]에서 클립마다 정합니다. 유튜브 등에 올릴 때는 저작권이 허락된 음악을 쓰세요.'));
      }
    },
    { id:'size', label:'화면 크기',
      show(box){
        const now = h('p', { class:'hint' }), upd = () => { const [w, hh] = frameSize(); now.textContent = '만들어질 크기: '+w+'×'+hh+' · 1초에 '+Math.round(frameRate()*100)/100+'장'; };
        box.append(field('비율', chips(cfg.VIDEO_RATIOS, P.ratio, v=>{ P.ratio = v; commit(); upd(); })), field('크기', chips(cfg.VIDEO_SIZES, P.size, v=>{ P.size = v; commit(); upd(); })), now,
          h('label', { class:'st-check' }, h('input', { type:'checkbox', checked:P.fade, onchange(){ P.fade = this.checked; commit(); } }), ' 클립 사이를 어둡게 넘기기'));
        upd();
      }
    },
    { id:'save', label:'저장',
      show(box){
        const [w, hh] = frameSize(), quick = quickable();
        box.append(h('p', { class:'hint', style:'margin-top:0' }, '길이 '+st.fmtTime(total())+' · '+w+'×'+hh+' · MP4'),
          field('화질', chips(cfg.VIDEO_QUALITY, P.quality, v=>{ P.quality = v; })),
          h('div', { class:'row' }, btn('🎬 동영상 만들기', ()=>run(render), { class:'btn-p' }), btn('📷 지금 장면을 사진으로', shot)),
          quick && h('div', { class:'st-line' }, btn('⚡ 자르기만 빠르게 (화질 그대로)', ()=>run(quickCut)), h('p', { class:'hint' }, '다시 만들지 않고 잘라내기만 해서 몇 초면 끝납니다. 시작이 정한 곳보다 몇 초 앞당겨질 수 있습니다.')) || '',
          h('div', { class:'st-result' }));
        if(result) showResult();
      }
    }
  ];
  PANELS.forEach(p=>tabs.append(h('button', { type:'button', 'data-id':p.id, onclick:()=>showPanel(p.id) }, p.label)));
  function showPanel(id){
    panel = id; trimPaint = null; tabs.querySelectorAll('button').forEach(b=>b.classList.toggle('on', b.dataset.id === id));
    body.replaceChildren(); if(P.clips.length) PANELS.find(p=>p.id === id).show(body);
  }

  /* ════ 저장 ════ */
  const outName = () => { const l = lead() || P.clips[0]; return st.baseName(l.m.name)+'_편집.mp4'; };
  // 만드는 동안 메모리에 다 쌓지 않도록 브라우저의 임시 저장소(디스크)에 바로 쓴다. 안 되면 메모리에.
  async function target(){
    try{
      const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle('studio-tmp', { create:true });
      try{ for await(const [n, f] of dir.entries()) if(Date.now() - parseInt(n) > 864e5 && f.kind === 'file') await dir.removeEntry(n).catch(()=>{}); }catch(e){}   // 하루 지난 찌꺼기
      const n = Date.now()+'-'+Math.random().toString(36).slice(2, 8)+'.mp4', fh = await dir.getFileHandle(n, { create:true }), w = await fh.createWritable();
      return { disk:true, target:new M.StreamTarget(w, { chunked:true }), blob:async()=>{ const f = await fh.getFile(); return new Blob([f], { type:'video/mp4' }); }, drop:()=>dir.removeEntry(n).catch(()=>{}) };
    }catch(e){ const t = new M.BufferTarget(); return { disk:false, target:t, blob:async()=>new Blob([t.buffer], { type:'video/mp4' }), drop(){} }; }
  }
  async function run(job){
    if(busy || !P.clips.length) return; stop();
    const me = busy = { stop:false, cancel:null }, t0 = performance.now(), pct = h('b', {}, '0%'), left = h('span'), fill = h('i');
    cover.replaceChildren(h('div', { class:'st-busy-in' }, h('p', {}, '동영상을 만드는 중 ', pct), h('div', { class:'st-prog' }, fill), h('p', { class:'hint' }, left), h('p', { class:'hint' }, '끝날 때까지 이 화면을 닫지 마세요.'), btn('그만두기', ()=>{ me.stop = true; if(me.cancel) me.cancel(); })));
    cover.style.display = ''; const progress = p => { p = Math.min(1, p); pct.textContent = Math.floor(p*100)+'%'; fill.style.width = p*100+'%'; const s = (performance.now()-t0)/1000; if(p > .03 && s > 2) left.textContent = '남은 시간 약 '+st.fmtTime(s/p*(1-p)).replace(/\.\d$/, ''); };
    let lock = null; try{ lock = await navigator.wakeLock.request('screen'); }catch(e){}
    const keep = e => { e.preventDefault(); }; addEventListener('beforeunload', keep);
    let out = null;
    try{
      if(result){ result.drop(); URL.revokeObjectURL(result.url); result = null; }
      out = await target(); const note = await job(out, progress, me); const blob = await out.blob();
      if(!blob.size) throw new Error('빈 파일이 만들어졌습니다');
      result = { blob, name:outName(), url:URL.createObjectURL(blob), drop:out.drop, note, sec:(performance.now()-t0)/1000 }; say('');
    }catch(e){
      if(out) out.drop();
      if(me.stop) say('만들기를 그만두었습니다.'); else { console.error(e); say('❌ 만들지 못했습니다: '+(e.name === 'QuotaExceededError' ? '저장 공간이 모자랍니다' : e.message)); }
    }finally{
      busy = null; cover.style.display = 'none'; removeEventListener('beforeunload', keep); if(lock) lock.release().catch(()=>{}); showPanel('save'); seek(T);
    }
  }
  function showResult(){
    const box = body.querySelector('.st-result'); if(!box) return;
    box.replaceChildren(h('p', { class:'st-name' }, '✅ 다 만들었습니다 · '+st.fmtSize(result.blob.size)+' · '+Math.max(1, Math.round(result.sec))+'초 걸림'), result.note && h('p', { class:'hint' }, result.note) || '',
      h('video', { src:result.url, controls:true, playsInline:true, class:'st-out' }), st.saveButtons(result.blob, result.name, ()=>hist.saved()));
  }

  /* ── 화질 그대로 자르기: 클립 하나에 다른 손질이 없을 때만 ── */
  function quickable(){ const c = P.clips[0]; return P.clips.length === 1 && c.m.kind === 'video' && c.speed === 1 && c.vol === 1 && !c.rot && st.color.isPlain(c.adj) && !P.caps.length && !P.music && !P.fade && P.ratio === 'src'; }
  async function quickCut(out, progress, me){
    const c = P.clips[0], o = new M.Output({ format:new M.Mp4OutputFormat({ fastStart:out.disk ? 'reserve' : 'in-memory' }), target:out.target }), input = openInput(c.m.file);
    const cv = await M.Conversion.init({ input, output:o, tracks:'primary', trim:{ start:c.in, end:c.out }, copy:{ mode:'forced', boundaryPolicy:'expand', shiftTolerance:Infinity }, showWarnings:false });
    if(!cv.isValid) throw new Error('이 영상은 화질 그대로 자를 수 없습니다. [동영상 만들기]를 쓰세요');
    cv.onProgress = progress; me.cancel = ()=>cv.cancel(); try{ await cv.execute(); }finally{ input.dispose(); }
    return cv.discardedTracks.some(t=>t.track.type === 'audio') ? '⚠️ 소리는 옮기지 못했습니다.' : '';
  }

  /* ── 새로 만들기: 클립을 한 장씩 풀어 그리고, 소리를 섞어 함께 담는다 ── */
  async function render(out, progress, me){
    const [W, H] = frameSize(), fps = frameRate(), n = Math.max(1, Math.round(total()*fps)), dur = n/fps, notes = [];
    const q = new M.Quality(P.quality), vc = await M.getFirstEncodableVideoCodec(['avc','hevc','vp9','av1'], { width:W, height:H, quality:q, frameRate:fps });
    if(!vc) throw new Error('이 브라우저는 '+W+'×'+H+' 동영상을 만들지 못합니다. [화면 크기]에서 더 작게 골라 보세요');
    if(vc !== 'avc') notes.push('이 브라우저에서는 '+vc.toUpperCase()+' 방식으로 만들었습니다. 오래된 기기에서 안 열릴 수 있습니다.');
    const loud = P.clips.some(c=>c.m.sound && c.speed === 1 && c.vol > 0) || (P.music && P.music.vol > 0);
    const aq = new M.Quality('high'), ac = loud ? await M.getFirstEncodableAudioCodec(['aac','opus'], { numberOfChannels:2, sampleRate:RATE, quality:aq }) : null;
    if(loud && !ac) notes.push('⚠️ 이 브라우저가 소리를 만들지 못해 소리 없이 저장했습니다.');
    for(const c of [...P.caps, ...P.clips.filter(c=>c.title).map(c=>c.title)]) await st.useFont(c.family, c.text);

    const cvs = st.canvas(W, H), x = cvs.getContext('2d', { alpha:false }), work = tmpSet();
    const o = new M.Output({ format:new M.Mp4OutputFormat({ fastStart:out.disk ? 'reserve' : 'in-memory' }), target:out.target });
    const vs = new M.CanvasSource(cvs, { codec:vc, quality:q, keyFrameInterval:2 }); o.addVideoTrack(vs, { frameRate:fps, maximumPacketCount:n+10 });
    const as = ac ? new M.AudioBufferSource({ codec:ac, quality:aq }) : null; if(as) o.addAudioTrack(as, { maximumPacketCount:Math.ceil(dur*RATE/900)+100 });
    const list = []; let s = 0; for(const c of P.clips){ const len = clipLen(c); list.push({ c, i:list.length, start:s, len, from:snap(c) }); s += len; }
    const mix = mixer(list, dur); let frames = null, own = null, last = null;
    try{
      await o.start(); let i = 0, aAt = 0, rest = performance.now(); const aEnd = Math.round(dur*RATE), step = RATE/2;
      while(i < n){
        if(me.stop) throw new Error('그만둠');
        if(as && aAt < aEnd){ const m = Math.min(step, aEnd-aAt); await as.add(await mix(aAt, m)); aAt += m; }
        const until = as && aAt < aEnd ? Math.min(n, Math.ceil(aAt/RATE*fps)) : n, stopAt = as ? Math.max(i+1, until) : Math.min(n, i+30);
        for(; i < stopAt; i++){
          const t = i/fps; let hit = own && t < own.start+own.len-1e-6 ? own : list.find(l=>t < l.start+l.len-1e-6) || list[list.length-1];
          if(hit !== own){ if(frames) await frames.return(); own = hit; last = null; frames = hit.c.m.kind === 'video' ? pictures(hit, i, n, fps, W, H) : null; }
          let pic = hit.c.m.pic;
          if(frames){ const r = await frames.next(); if(!r.done && r.value) last = r.value.canvas; pic = last; }
          compose(x, W, H, t, hit, pic, pic ? pic.width : 1, pic ? pic.height : 1, work);
          await vs.add(t, 1/fps);
          if(me.stop) throw new Error('그만둠');
          if(performance.now() - rest > 40){ progress(i/n); await st.breathe(); rest = performance.now(); }
        }
      }
      vs.close(); if(as) as.close(); await o.finalize(); progress(1);
    }catch(e){ try{ await o.cancel(); }catch(_){} throw e; }
    finally{ if(frames) await frames.return().catch(()=>{}); await mix.end(); }
    return notes.join(' ');
  }
  // 시작점을 원본의 장(프레임)에 맞춘다. 어중간하면 같은 장이 두 번 나오거나 빠져 끊겨 보인다.
  const snap = c => c.m.kind !== 'video' ? 0 : c.m.fps ? c.m.first + Math.round((c.in - c.m.first)*c.m.fps)/c.m.fps : c.in;
  function pictures(l, i0, n, fps, W, H){
    const { c } = l, [w0, h0] = sized(c), k = Math.min(1, (c.fit === 'cover' ? Math.max(W/w0, H/h0) : Math.min(W/w0, H/h0))*(c.zoom ? 1.1 : 1)), half = .5/Math.max(fps, c.m.fps || fps);
    const sink = new M.CanvasSink(c.m.v, { width:Math.max(2, Math.round(c.m.w*k)), height:Math.max(2, Math.round(c.m.h*k)), fit:'fill', poolSize:3 });   // 큰 영상은 풀 때부터 필요한 크기로
    return sink.canvasesAtTimestamps((function*(){ for(let i=i0; i<n; i++){ const t = i/fps - l.start; if(t >= l.len - 1e-6) return; yield Math.min(Math.max(c.m.first, l.from + t*c.speed + half), c.m.dur - 1e-3); } })());
  }

  /* ── 소리 ── */
  // 한 줄기 소리를 앞에서 뒤로 읽으며 48kHz 로 맞춘다 (4점 보간)
  function pcm(track){
    const sink = new M.AudioBufferSink(track); let it = null, L = new Float32Array(0), R = L, base = 0, sr = 0, done = false, next = -1;
    async function pull(){
      const r = await it.next(); if(r.done){ done = true; return; }
      const { buffer:b, timestamp:ts } = r.value; if(!sr){ sr = b.sampleRate; base = Math.round(ts*sr); }
      let at = Math.round(ts*sr) - base; if(Math.abs(at - L.length) <= 32) at = L.length; if(at < 0) return;
      const l = new Float32Array(at + b.length), r2 = new Float32Array(at + b.length); l.set(L.subarray(0, at)); r2.set(R.subarray(0, at));
      const c0 = b.getChannelData(0), c1 = b.numberOfChannels > 1 ? b.getChannelData(1) : c0; l.set(c0, at); r2.set(c1, at);
      if(b.numberOfChannels > 2 && b.numberOfChannels !== 4){ const c2 = b.getChannelData(2); for(let i=0; i<b.length; i++){ l[at+i] += c2[i]*.7; r2[at+i] += c2[i]*.7; } }   // 5.1: 말소리는 가운데 채널에 있다
      L = l; R = r2;
    }
    return {
      async read(t, n, outL, outR, off, gain){               // t초부터 n개를 gain 을 곱해 더한다
        if(Math.abs(t - next) > .002 || !it){ if(it) await it.return(); it = sink.buffers(Math.max(0, t - .1)); L = R = new Float32Array(0); sr = 0; done = false; }
        next = t + n/RATE;
        while(!done && !sr) await pull(); if(!sr) return;
        const step = sr/RATE, same = step === 1; let p0 = t*sr - base; if(same) p0 = Math.round(p0);
        while(!done && L.length < p0 + n*step + 3) await pull();
        const len = L.length, at = (a, i) => i < 0 || i >= len ? 0 : a[i];
        for(let i=0; i<n; i++){
          const g = gain(i); if(!g) continue;
          if(same){ outL[off+i] += at(L, p0+i)*g; outR[off+i] += at(R, p0+i)*g; continue; }
          const p = p0 + i*step, j = Math.floor(p), f = p-j; if(j < -1 || j > len) continue;
          const c = a => { const a0 = at(a, j-1), a1 = at(a, j), a2 = at(a, j+1), a3 = at(a, j+2); return a1 + .5*f*(a2-a0 + f*(2*a0-5*a1+4*a2-a3 + f*(3*(a1-a2)+a3-a0))); };
          outL[off+i] += c(L)*g; outR[off+i] += c(R)*g;
        }
        const cut = Math.max(0, Math.min(len, Math.floor(p0 + n*step) - 4)); if(cut){ L = L.slice(cut); R = R.slice(cut); base += cut; }   // 지난 소리는 버린다
      },
      async end(){ if(it) await it.return(); }
    };
  }
  function mixer(list, dur){
    const readers = new Map(), get = (key, track) => { if(!readers.has(key)) readers.set(key, pcm(track)); return readers.get(key); };
    const f = async(a, n) => {                               // a 번째부터 n 개
      const buf = new AudioBuffer({ length:n, numberOfChannels:2, sampleRate:RATE }), L = buf.getChannelData(0), R = buf.getChannelData(1);
      for(const l of list){
        const c = l.c; if(!c.m.sound || c.speed !== 1 || !c.vol) continue;
        const s = Math.round(l.start*RATE), e = Math.round((l.start+l.len)*RATE), i0 = Math.max(a, s), i1 = Math.min(a+n, e); if(i1 <= i0) continue;
        const edge = RATE*(P.fade ? Math.min(FADE, l.len/3) : .008);       // 자른 자리에서 '틱' 소리가 나지 않게
        await get(c, c.m.a).read(l.from + (i0-s)/RATE, i1-i0, L, R, i0-a, i=>c.vol*Math.min(1, (i0-s+i)/edge, (e-i0-i)/edge));
      }
      const u = P.music;
      if(u && u.vol) for(let i=0; i<n;){
        const t = (a+i)/RATE, p = u.loop ? t % u.m.dur : t; if(p >= u.m.dur) break;
        const m = Math.max(1, Math.min(n-i, Math.ceil((u.m.dur-p)*RATE))), i0 = i; await get(u, u.m.a).read(p, m, L, R, i, k=>u.vol*(u.fade ? Math.max(0, Math.min(1, (a+i0+k)/RATE/.5, (dur - (a+i0+k)/RATE)/2)) : 1)); i += m;
      }
      for(const ch of [L, R]) for(let i=0; i<n; i++) if(ch[i] > 1) ch[i] = 1; else if(ch[i] < -1) ch[i] = -1;
      return buf;
    };
    f.end = async()=>{ for(const r of readers.values()) await r.end().catch(()=>{}); };
    return f;
  }

  /* ── 지금 장면을 사진으로 → 사진 편집으로 넘긴다 ── */
  async function shot(){
    stop(); const [W, H] = frameSize(), c = st.canvas(W, H), hit = at(T), m = hit.c.m; let src = m.pic;
    if(m.kind === 'video'){ const r = await new M.CanvasSink(m.v).getCanvas(Math.max(m.first, place(hit))); src = r ? r.canvas : m.el; }
    compose(c.getContext('2d'), W, H, T, hit, src, m.w, m.h, tmpSet());
    c.toBlob(b=>st.open('photo', [st.toFile(b, st.baseName(m.name)+'_'+st.fmtTime(T).replace(/[:.]/g, '-')+'.jpg')]), 'image/jpeg', .95);
  }

  return { el, open, pause:stop, dirty:()=>!!busy || (P.clips.length > 0 && hist.dirty) };
}
