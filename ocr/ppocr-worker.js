/* PaddleOCR(PP-OCR) 글자 읽기 — 웹 워커
   farm-pro 의 js/paddleOcr.js 를 바탕으로, 읽는 동안 화면이 멈추지 않도록 워커로 옮기고
   '명부 이름 가운데 그림과 가장 맞는 이름 고르기'(names)를 더했다.
     · 글자 읽기: korean_PP-OCRv5_rec_mobile  (PaddleOCR, Apache-2.0 / RapidOCR v3.10.0 ONNX 변환본)
     · 실행기:    onnxruntime-web 1.24.3      (Microsoft, MIT)
   글자 위치는 전례표의 칸·줄을 따라 화면 쪽에서 나눠 보내므로(schedRows) 위치 찾기 모델은 쓰지 않는다.
   받은 파일은 모두 SHA-256 을 여기 적힌 값(모델 값은 RapidOCR default_models.yaml 의 값)과 맞춰 보고, 다르면 쓰지 않는다.
   그림은 이 기기 안에서만 읽고 어디로도 보내지 않는다.
   보관함 이름과 모델 주소는 farm-pro 와 같게 두어, 같은 브라우저에서 farm-pro 가 이미 받아 둔 모델이 있으면 그대로 쓴다. */
'use strict';
const CDN = 'https://cdn.jsdelivr.net/npm/';
const FILES = {
  ort:  { url: CDN+'onnxruntime-web@1.24.3/dist/ort.wasm.min.js', size: 50067, sha256: '4043d2deda6a2e2fc783afc2b06d984068808181b88d451862c1230c433fce7a' },
  mjs:  { url: CDN+'onnxruntime-web@1.24.3/dist/ort-wasm-simd-threaded.mjs', size: 24274, sha256: '5687566b1bc1c8cf628d76c2ddb16b2a3b81a7997273d4666564880495088e57' },
  wasm: { url: CDN+'onnxruntime-web@1.24.3/dist/ort-wasm-simd-threaded.wasm', size: 12361745, sha256: 'be0e129949062ad50290ef94683fac8be5bb6156f709e030b7a5f1661a2f6c17' },
  rec:  { url: CDN+'@deepailab/ocr-recognizer-ko@3.10.0/korean_PP-OCRv5_rec_mobile.onnx', size: 13488748, sha256: 'cd6e2ea50f6943ca7271eb8c56a877a5a90720b7047fe9c41a2e541a25773c9b' }
};
const CACHE = 'ppocr-models-v1';
let E = null;   // { ort, rec, chars, idx }

async function sha256(buf){ const h = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(h)].map(b=>b.toString(16).padStart(2,'0')).join(''); }
async function getFile(f, onBytes){
  let cache = null; try{ cache = await caches.open(CACHE); }catch(e){}
  if(cache){
    const hit = await cache.match(f.url).catch(()=>null);
    if(hit){ const b = await hit.arrayBuffer(); if(await sha256(b) === f.sha256){ onBytes(f.size, true); return b; } await cache.delete(f.url).catch(()=>{}); }
  }
  const r = await fetch(f.url, { mode:'cors', credentials:'omit' });
  if(!r.ok) throw new Error('글자 인식 파일을 받지 못했습니다 ('+r.status+')');
  let buf;
  if(r.body && r.body.getReader){
    const rd = r.body.getReader(), parts = []; let got = 0;
    for(;;){ const { done, value } = await rd.read(); if(done) break; parts.push(value); got += value.byteLength; onBytes(got, false); }
    const all = new Uint8Array(got); let o = 0; parts.forEach(p=>{ all.set(p, o); o += p.byteLength; }); buf = all.buffer;
  } else { buf = await r.arrayBuffer(); onBytes(buf.byteLength, false); }
  if(await sha256(buf) !== f.sha256) throw new Error('받은 글자 인식 파일이 원본과 다릅니다');
  if(cache){ try{ await cache.put(f.url, new Response(buf.slice(0), { headers:{ 'Content-Type':'application/octet-stream' } })); }catch(e){} }
  return buf;
}
async function init(dictUrl, say){
  if(E) return;
  if(!self.WebAssembly || !(self.crypto && crypto.subtle)) throw new Error('이 브라우저에서는 쓸 수 없습니다');
  const keys = Object.keys(FILES), total = keys.reduce((s,k)=>s+FILES[k].size, 0), got = {}; let net = false, lastPct = -1;
  const tick = (k, n, cached) => { got[k] = n; if(!cached) net = true; const pct = Math.min(99, Math.floor(Object.values(got).reduce((a,b)=>a+b,0)/total*100)); if(net && pct !== lastPct){ lastPct = pct; say({ stage:'download', pct }); } };
  const [dict, ...bufs] = await Promise.all([
    fetch(dictUrl).then(r=>{ if(!r.ok) throw new Error('글자 사전을 받지 못했습니다'); return r.text(); }),
    ...keys.map(k=>getFile(FILES[k], (n,c)=>tick(k,n,c)))
  ]);
  const B = {}; keys.forEach((k,i)=>B[k] = bufs[i]);
  say({ stage:'init' });
  const js = b => URL.createObjectURL(new Blob([b], { type:'text/javascript' }));
  const u1 = js(B.ort); importScripts(u1); URL.revokeObjectURL(u1);
  const ort = self.ort;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = { mjs: js(B.mjs) };   // 해시를 확인한 파일만 쓰도록 주소 대신 내용을 넘긴다
  ort.env.wasm.wasmBinary = B.wasm;
  const so = { executionProviders:['wasm'], graphOptimizationLevel:'all' };
  const rec = await ort.InferenceSession.create(new Uint8Array(B.rec), so);
  const d = dict.split(/\r?\n/); if(d[d.length-1] === '') d.pop();
  const chars = ['', ...d, ' '], idx = new Map(); chars.forEach((c,i)=>{ if(i && !idx.has(c)) idx.set(c, i); });
  E = { ort, rec, chars, idx };
}

/* ── 그림 ── */
// (sx,sy,sw,sh) 구역을 dw×dh 로 바꿔 [B,G,R] 차례의 정규화된 CHW 로. 줄일 때는 넓이 평균, 늘릴 때는 양선형 보간.
function sampleCHW(img, sx, sy, sw, sh, dw, dh, mean, std){
  const out = new Float32Array(3*dh*dw), { data, width, height } = img, plane = dh*dw, fx = sw/dw, fy = sh/dh;
  for(let y=0; y<dh; y++){
    const syf = Math.min(height-1, Math.max(0, sy+(y+0.5)*fy-0.5)), y0 = Math.floor(syf), y1 = Math.min(height-1, y0+1), wy = syf-y0;
    for(let x=0; x<dw; x++){
      const sxf = Math.min(width-1, Math.max(0, sx+(x+0.5)*fx-0.5)), x0 = Math.floor(sxf), x1 = Math.min(width-1, x0+1), wx = sxf-x0;
      const a = (y0*width+x0)*4, b = (y0*width+x1)*4, c = (y1*width+x0)*4, d = (y1*width+x1)*4, o = y*dw+x;
      for(let k=0; k<3; k++){ const h = 2-k, v = (data[a+h]*(1-wx)+data[b+h]*wx)*(1-wy)+(data[c+h]*(1-wx)+data[d+h]*wx)*wy; out[k*plane+o] = (v/255-mean[k])/std[k]; }
    }
  }
  return out;
}
/* ── 글자 읽기 (CTC) ── */
async function recRun(img, b){
  const { ort, rec } = E, bw = b.x1-b.x0, bh = b.y1-b.y0, H = 48, W = Math.max(32, Math.min(3200, Math.ceil(H*bw/bh)));
  const t = sampleCHW(img, b.x0, b.y0, bw, bh, W, H, [0.5,0.5,0.5], [0.5,0.5,0.5]);
  const r = (await rec.run({ [rec.inputNames[0]]: new ort.Tensor('float32', t, [1,3,H,W]) }))[rec.outputNames[0]];
  return { p: r.data, T: r.dims[1], C: r.dims[2] };
}
function greedy({ p, T, C }){
  let text = '', last = -1, cs = 0, cn = 0;
  for(let t=0; t<T; t++){ let best = 0, bv = -1; const o = t*C; for(let c=0; c<C; c++){ const v = p[o+c]; if(v>bv){ bv = v; best = c; } } if(best && best!==last){ text += E.chars[best]||''; cs += bv; cn++; } last = best; }
  return { text, score: cn ? cs/cn : 0 };
}
// 이 그림이 글자열 s 일 로그 확률 (CTC 앞쪽 합)
function ctcLogP({ p, T, C }, s){
  const ids = []; for(const ch of s){ const i = E.idx.get(ch); if(i===undefined) return -Infinity; ids.push(i); }
  const L = ids.length*2+1; let a = new Float64Array(L), logs = 0; const q = (t,c)=>Math.max(p[t*C+c], 1e-9);
  a[0] = q(0,0); if(L>1) a[1] = q(0, ids[0]);
  for(let t=1; t<T; t++){
    const n = new Float64Array(L); let sum = 0;
    for(let j=0; j<L; j++){ const blank = !(j&1), c = blank ? 0 : ids[(j-1)/2]; let v = a[j]; if(j>0) v += a[j-1]; if(!blank && j>1 && ids[(j-3)/2]!==c) v += a[j-2]; n[j] = v*q(t,c); sum += n[j]; }
    if(sum<=0) return -Infinity; for(let j=0; j<L; j++) n[j] /= sum; logs += Math.log(sum); a = n;
  }
  const e = a[L-1]+(L>1 ? a[L-2] : 0); return e>0 ? logs+Math.log(e) : -Infinity;
}
// 상자마다 글자를 읽는다. names(명부 이름)·forms({열쇠:[글자꼴…]}, '해설'·'10:00' 같은 정해진 말)를 주면
// 그림이 그 이름·말일 로그 확률도 내어, 글자 하나가 틀리게 읽혀도 어느 이름인지 가려낼 수 있게 한다.
//   top: 가장 맞는 이름 셋 [이름, 점수] · form: 가장 맞는 정해진 말 [열쇠, 점수] · base: 읽은 글자 그대로의 점수 (점수는 클수록 좋다)
// 테두리를 조금 달리 잘라 두 번 읽고 점수를 평균 낸다. 첫 번째에 이미 뚜렷하면(둘째 후보와 차이가 크면) 한 번으로 끝낸다.
async function read(img, boxes, names, forms, say){
  const out = [], fk = Object.keys(forms||{}); names = names || [];
  for(let i=0; i<boxes.length; i++){
    const b = boxes[i], d = (b.y1-b.y0)*0.08, o = { text:'', text2:'', score:-1 }, nm = new Float64Array(names.length), fm = new Float64Array(fk.length); let base = 0, n = 0;
    const views = [b, { x0:Math.max(0,b.x0-d), y0:Math.max(0,b.y0-d), x1:Math.min(img.width,b.x1+d), y1:Math.min(img.height,b.y1+d) }];
    for(const v of views){
      const r = await recRun(img, v), g = greedy(r), best = l => Math.max(-60, ...l.map(t=>ctcLogP(r, t)));
      if(g.score > o.score){ o.text2 = o.text; o.text = g.text; o.score = g.score; } else o.text2 = g.text;
      base += Math.max(-60, ctcLogP(r, g.text)); n++;
      const pre = (g.text.match(/^\s*[1-9]\s*[.,·)-]\s*(?=[가-힣])/)||[''])[0];   // '1.이름'·'3.이름' 처럼 앞에 붙은 번호
      names.forEach((s,k)=>{ nm[k] += best(pre ? [s, '1-'+s, '2-'+s, pre+s] : [s, '1-'+s, '2-'+s]); });
      fk.forEach((f,k)=>{ fm[k] += best(forms[f]); });
      if(n === 1){
        const t = [...nm, ...fm].sort((p,q)=>q-p);
        if(t.length > 1 && t[0]-t[1] >= 8 && base-t[0] <= 0.7){ o.text2 = o.text; break; }
      }
    }
    o.base = base/n;
    o.top = names.map((s,k)=>[s, nm[k]/n]).sort((p,q)=>q[1]-p[1]).slice(0,3);
    o.form = fk.map((f,k)=>[f, fm[k]/n]).sort((p,q)=>q[1]-p[1])[0] || ['', -99];
    out.push(o);
    if(i%6===0) say({ stage:'read', n:i+1, of:boxes.length });
  }
  return out;
}
self.onmessage = async ev => {
  const m = ev.data, say = p => self.postMessage({ id:m.id, progress:p });
  try{
    let r = null;
    if(m.cmd==='init') await init(m.dict, say);
    else if(m.cmd==='read') r = await read(m.img, m.boxes, m.names, m.forms, say);
    self.postMessage({ id:m.id, ok:true, r });
  }catch(e){ self.postMessage({ id:m.id, ok:false, err:String(e && e.message || e) }); }
};
