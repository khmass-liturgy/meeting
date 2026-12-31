# 촬영팀 사진·동영상 편집

촬영팀 메뉴의 [🎬 사진·동영상 편집]. 탭을 열 때만 불러오므로 다른 메뉴의 속도에는 영향이 없다.
고른 파일은 그 기기 안에서만 편집하며 서버로 보내지 않는다. 사진은 [이 달 회의록 사진으로]를 눌렀을 때만 회의록에 올라간다.

| 파일 | 하는 일 |
|---|---|
| `config.js` | 색감·글꼴·비율·크기·화질 목록과 오픈소스 버전. **대부분은 여기만 고치면 된다** |
| `studio.js` | 공통 틀: 도구 바꾸기, 단추·막대, 색감, 네모 고르기, 되돌리기, 저장 |
| `photo.js` | 사진 편집 (Fabric.js) |
| `video.js` | 동영상 편집 (Mediabunny + 브라우저의 WebCodecs) |
| `studio.css` | 모양. 이름은 모두 `st-`로 시작 |

**무엇이든 고친 뒤에는 `index.html`의 `STUDIO_VER`를 하나 올린다.** 올리지 않으면 쓰던 기기에 예전 파일이 남을 수 있다.

## 기능 늘리기

- **색감 추가**: `config.js`의 `PRESETS`에 한 줄. 손으로 맞추는 막대는 `SLIDERS`. 사진과 동영상에 함께 나온다.
- **글꼴·색·비율·크기·빠르기 추가**: `FONTS` `COLORS` `CROP_RATIOS` `VIDEO_RATIOS` `VIDEO_SIZES` `SPEEDS` `PHOTO_SIZES`에 한 칸.
- **메뉴 추가**: `photo.js`·`video.js`의 `PANELS`에 `{ id, label, show(칸){ … }, leave(){ … } }`. `leave`는 없어도 된다.
- **동영상 효과 추가**: `video.js`에 `function layer이름(x, f)`를 만들고 `LAYERS`에 넣는다. 미리보기와 저장에 똑같이 나온다.
  `x`는 그릴 캔버스, `f`는 `{ W, H, t 전체 시간, total, c 클립, ct 클립 안의 시간, len 클립 길이 }`.
- **새 도구 추가**: 파일을 만들어 `export function create(st){ return { el, open(files), pause(), dirty() } }`를 내보내고 `config.js`의 `TOOLS`에 한 줄.
  `st`에 공통 부품(`btn` `chips` `slider` `color` `history` `saveButtons` …)이 들어 있다.

값을 바꾼 다음에는 `commit()`(동영상) 또는 `hist.push()`(사진)를 불러야 되돌리기가 된다.

## 오픈소스

| 이름 | 버전 | 라이선스 | 쓰는 곳 |
|---|---|---|---|
| [Fabric.js](https://github.com/fabricjs/fabric.js) | 7.4.0 | MIT | 사진 편집, 색감 |
| [Mediabunny](https://github.com/Vanilagy/mediabunny) | 1.66.8 | MPL-2.0 | 동영상 읽기·만들기 |

고치지 않은 원본을 jsDelivr(안 되면 unpkg)에서 받고, 파일 지문(SHA-384)이 다르면 쓰지 않는다.

판올림하는 순서:
1. 새 버전을 따로 받아 바뀐 내용을 검토한다(실행하지 않고).
2. 지문을 구한다: `openssl dgst -sha384 -binary 파일 | openssl base64 -A` → 앞에 `sha384-`를 붙인다.
3. `config.js`의 `LIBS`에서 `ver` `path` `sri` `size`를 바꾸고 `STUDIO_VER`를 올린다.
4. 사진 저장, 동영상 만들기, [자르기만 빠르게], 색감을 한 번씩 해 본다.

ffmpeg.wasm은 30MB가 넘고 훨씬 느려서 쓰지 않았다. Mediabunny는 기기의 동영상 칩을 그대로 쓴다.

## 되는 기기

- 크롬·엣지·브레이브·삼성 인터넷 최신판. 아이폰·아이패드는 iOS 26 이상.
- 넣을 수 있는 동영상: MP4 MOV MTS MKV WebM. HEVC(H.265)는 기기에 따라 안 될 수 있다. 결과는 늘 MP4(H.264 + AAC).
- HEIC 사진은 아이폰·맥의 사파리에서만 열린다.

## 없애려면

`studio/` 폴더와, `index.html`에서 `studio`를 찾아 나오는 탭 단추·`tab-studio` 칸·`openStudio`를 지운다. 기기에 설치되는 것은 없다.
