# Chart

장기 추세 채널: 나스닥, SPY, SOXX, 코스피, 코스닥, 금, 비트코인, 원/달러의 월봉·주봉 로그 추세 채널.

- `docs/index.html` 페이지 (계산과 차트). 같은 이름의 Claude 아티팩트에서 출발했고, 비교 표·채널 위치·비트코인 곡선 채널은 여기에만 있음
- `docs/overview.js` 여덟 종목 한눈에 비교 (채널 위치와 변화)
- `docs/runtime.js`, `docs/theme.css` 아티팩트가 주던 기능과 색을 대신하는 부분
- `docs/vendor/pretendard/` 글꼴 프리텐다드 1.3.9 (OFL). 글자를 92조각으로 나눈 것이라 화면에 나온 글자가 든 조각만 받음
- `docs/data.json` 월봉·주봉 종가. `python -m tools.channel_data`로 갱신 (야후, 네이버)
- `docs/stock/` 종목 차트 (코스피·코스닥 전 종목과 ETF). `stock.js` 화면, `calc.js` 지표 계산(이평선·RSI·MACD·SQZMOM·지그재그·HH/HL·ICT·매물대), `draw.js` 내가 그은 선의 저장과 계산, `quote.js` 장중 현재가와 `minute.js` 5분·30분봉 (`worker/quote.js`를 올린 Cloudflare Workers에서, 점검은 `node tools/quote_check.js`), `levels.js` 스크리너가 매일 만드는 피벗·손절·지지·저항 가로선과 지난 픽·추세·흐름 (규격 `docs/specs/levels.md`, 점검은 `node tools/levels_check.js`), `compare.js` 고른 종목·ETF 1~3개와 %로 비교 (국내만)
- `docs/stock/futures.html` 24시간 선물 차트 (코인, 국내, 지수, 해외, 원자재). 화면과 지표는 종목 차트와 같은 `stock.js`, `futures.js`가 시세를 대고 `hl.js`가 하이퍼리퀴드에서 받음. 검사는 `node tools/futures_check.js`
- `docs/stock/data/` 종목별 봉 데이터. 커밋하지 않고 Actions 캐시에 둠. `python -m tools.stock_data`로 받고 (11분쯤, `--index`를 붙이면 코스피200·코스닥150만), `python -m tools.check_stock`과 `node tools/calc_check.js`로 검사
- `tools/screen_check.js` 화면 검사 (브라우저로 국내·선물 페이지를 눌러 봄, 시세는 지어낸 것, playwright 필요), `tools/volume_check.js` 거래량 배수 글자 검사, `tools/compare_check.js` 종목 비교 계산 검사, `tools/marks_check.js` SQZMOM·HH/HL·MACD 교차 계산 검사
- `.github/workflows/check.yml` 위 검사를 브랜치에 올릴 때와 배포 전에 자동으로 돌림. 실패하면 배포하지 않음
- `.github/workflows/data.yml` 시세를 받아 GitHub Pages에 배포. screener-claude의 Cloudflare Worker가 평일 16:20·17:40·20:30(마감 뒤에 이미 받았으면 종목은 건너뜀)과 화~토 07:20(미장 마감 뒤)에 부르고, GitHub 예약은 늦게 오는 예비. `docs/`를 고쳐 main에 올리면 배포만 함. 어느 쪽이든 `check.yml`을 통과해야 함
- `wrangler.jsonc` 배포 전에 눌러 보는 테스트 주소용. Cloudflare Worker `chart`가 이 저장소에 연결돼 있어 브랜치에 올리면 저절로 만들어짐. `tools/preview_site.sh`가 main의 화면을 `/before/`에 같이 넣고 전/후 단추(`tools/preview_toggle.js`)를 달며, 종목 데이터는 진짜 사이트의 것을 읽게 함. 이 셋은 진짜 사이트에는 안 들어감. 장중 현재가와 5분·30분봉은 안 나옴

이어서 작업할 때는 `HANDOFF.md`부터. 지금 상태, 남은 확인, 조심할 것이 있음

로컬에서 보기: `python3 -m http.server -d docs` 후 http://localhost:8000
