/* 사진·동영상 편집 — 바꾸기 쉬운 것들을 모아 둔 설정
   기능을 늘리거나 오픈소스 판올림을 할 때는 대개 이 파일만 고치면 된다. (방법: studio/README.md)
   고친 뒤에는 index.html 의 STUDIO_VER 를 하나 올린다. */

/* ── 편집 도구: 새 도구는 파일을 하나 만들고 여기에 한 줄 더한다 ── */
export const TOOLS = [
  { id:'photo', label:'사진 편집',   icon:'🖼', file:'photo.js', accept:/^image\// },
  { id:'video', label:'동영상 편집', icon:'🎞', file:'video.js', accept:/^(video|audio)\// }
];

/* ── 쓰는 오픈소스 ──
   sri 는 파일 지문(SHA-384). 받은 파일이 한 글자라도 다르면 브라우저가 쓰지 않는다.
   판올림: ver·path 를 바꾸고 새 지문을 넣는다. 그때 원본을 받아 내용을 먼저 검토한다. */
export const LIBS = {
  fabric: { name:'Fabric.js', ver:'7.4.0', license:'MIT', home:'https://github.com/fabricjs/fabric.js', what:'사진 편집·색감', global:'fabric', size:299013,
    path:'fabric@7.4.0/dist/index.min.js', sri:'sha384-T2IWa4YW4tn/gJpR880CrMehXQvwxwaRgQszdzYPA6jBbKH9sPZuTf9YrN/PqNP6' },
  mediabunny: { name:'Mediabunny', ver:'1.66.8', license:'MPL-2.0', home:'https://github.com/Vanilagy/mediabunny', what:'동영상 읽기·만들기', global:'Mediabunny', size:767577,
    path:'mediabunny@1.66.8/dist/bundles/mediabunny.min.cjs', sri:'sha384-SEF8MimGKMKovEV20DE+ckATffpoq8mXBJjyUnk59WDyoLKPyHvMeAj8edRsJ0W9' }
};
export const CDNS = ['https://cdn.jsdelivr.net/npm/', 'https://unpkg.com/'];   // 앞의 것이 안 되면 다음 것

/* ── 색감 (사진·동영상이 함께 쓴다) ──
   filters: Fabric 의 필터 이름과 값. 쓸 수 있는 필터: Brightness Contrast Saturation Vibrance Gamma ColorMatrix Grayscale Blur Noise … */
export const PRESETS = [
  { id:'none',  name:'원본',      filters:[] },
  { id:'vivid', name:'선명하게',  filters:[['Contrast',{contrast:.12}],['Saturation',{saturation:.28}]] },
  { id:'indoor',name:'성당 실내', filters:[['Gamma',{gamma:[1.28,1.28,1.32]}],['Contrast',{contrast:.08}],['Saturation',{saturation:.1}]] },
  { id:'warm',  name:'따뜻하게',  filters:[['ColorMatrix',{matrix:[1.09,0,0,0,.01, 0,1.02,0,0,0, 0,0,.88,0,0, 0,0,0,1,0]}],['Saturation',{saturation:.08}]] },
  { id:'cool',  name:'시원하게',  filters:[['ColorMatrix',{matrix:[.92,0,0,0,0, 0,1,0,0,0, 0,0,1.1,0,.01, 0,0,0,1,0]}]] },
  { id:'soft',  name:'은은하게',  filters:[['Contrast',{contrast:-.12}],['Brightness',{brightness:.05}],['Saturation',{saturation:-.12}]] },
  { id:'film',  name:'필름',      filters:[['ColorMatrix',{matrix:[1.02,.04,0,0,.02, .02,.98,.02,0,.015, 0,.05,.88,0,.045, 0,0,0,1,0]}],['Contrast',{contrast:.06}],['Saturation',{saturation:-.18}]] },
  { id:'sepia', name:'세피아',    filters:[['ColorMatrix',{matrix:[.45,.6,.14,0,0, .37,.55,.13,0,0, .28,.42,.12,0,0, 0,0,0,1,0]}]] },
  { id:'bw',    name:'흑백',      filters:[['Grayscale',{mode:'luminosity'}],['Contrast',{contrast:.08}]] }
];
/* 손으로 맞추는 막대: 값은 -100 ~ 100, 0 이면 그대로 */
export const SLIDERS = [
  { id:'b', name:'밝기',        make:v=>['Brightness',{brightness:v*.4}] },
  { id:'g', name:'어두운 곳',   make:v=>['Gamma',{gamma:Array(3).fill(v>=0 ? 1+v*.9 : 1+v*.5)}] },
  { id:'c', name:'또렷함',      make:v=>['Contrast',{contrast:v*.5}] },
  { id:'s', name:'색 진하기',   make:v=>['Saturation',{saturation:v}] },
  { id:'t', name:'따뜻함',      make:v=>['ColorMatrix',{matrix:[1+v*.18,0,0,0,0, 0,1+v*.03,0,0,0, 0,0,1-v*.18,0,0, 0,0,0,1,0]}] }
];

/* ── 글꼴 (Google Fonts, 고를 때 받는다) ── */
export const FONTS = [
  { name:'고딕',     family:'Noto Sans KR',    weight:700, css:'' },          // css 가 비어 있으면 페이지에 이미 있는 글꼴
  { name:'명조',     family:'Noto Serif KR',   weight:800, css:'' },
  { name:'굵은 제목', family:'Black Han Sans',  weight:400, css:'Black+Han+Sans' },
  { name:'둥근 글씨', family:'Jua',             weight:400, css:'Jua' },
  { name:'손글씨',   family:'Nanum Pen Script', weight:400, css:'Nanum+Pen+Script' },
  { name:'붓글씨',   family:'Nanum Brush Script', weight:400, css:'Nanum+Brush+Script' }
];
export const COLORS = ['#FFFFFF','#000000','#E9C46A','#6E1E2B','#D64545','#2F7D4F','#2E5E8C'];

/* ── 비율·크기 ── */
export const CROP_RATIOS = [['자유롭게',0],['원래 비율',-1],['1:1',1],['4:3',4/3],['3:4',3/4],['16:9',16/9],['9:16',9/16]];
export const VIDEO_RATIOS = [['첫 영상과 같게','src'],['가로 16:9',16/9],['세로 9:16',9/16],['정사각형',1],['4:3',4/3]];
export const VIDEO_SIZES = [['알맞게 (최대 1080p)','auto'],['원본 크기','src'],['1080p',1080],['720p',720],['480p (카톡용)',480]];   // 숫자는 짧은 변
export const VIDEO_QUALITY = [['높음','high'],['보통','medium'],['작은 파일','low']];
export const SPEEDS = [['0.5배 (느리게)',.5],['보통',1],['1.5배',1.5],['2배',2],['4배',4]];
export const PHOTO_SIZES = [['편집한 크기 그대로',0],['긴 변 2560',2560],['긴 변 1920',1920],['긴 변 1280 (카톡용)',1280]];
