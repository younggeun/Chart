# Chart

장기 추세 채널: 나스닥, SPY, SOXX, 코스피, 코스닥, 금, 비트코인, 원/달러의 월봉·주봉 로그 추세 채널.

- `docs/index.html` 페이지 (계산과 차트). 같은 이름의 Claude 아티팩트에서 출발했고, 비교 표·채널 위치·비트코인 곡선 채널은 여기에만 있음
- `docs/overview.js` 여덟 종목 한눈에 비교 (채널 위치와 변화)
- `docs/runtime.js`, `docs/theme.css` 아티팩트가 주던 기능과 색을 대신하는 부분
- `docs/data.json` 월봉·주봉 종가. `python -m tools.channel_data`로 갱신 (야후, 네이버)
- `docs/stock/` 종목 차트 (코스피·코스닥 전 종목과 ETF). `stock.js` 화면, `calc.js` 지표 계산, `live.js` 맨 위 실시간 줄 (하이퍼리퀴드 공개 API), `quote.js` 장중 현재가 와 `minute.js` 5분·30분봉 (`worker/quote.js`를 올린 Cloudflare Workers에서, 점검은 `node tools/quote_check.js`)
- `docs/stock/futures.html` 24시간 선물 차트 (코인, 국내, 지수, 해외, 원자재). `futures.js` 화면, `hl.js` 종목 목록과 하이퍼리퀴드 시세, 검사는 `node tools/futures_check.js`. 차트는 `docs/vendor/`의 KLineChart 10.1.1 (Apache 2.0, 라이선스 파일 같이 둠)
- `docs/stock/data/` 종목별 봉 데이터. 커밋하지 않고 Actions 캐시에 둠. `python -m tools.stock_data`로 받고 (11분쯤, `--index`를 붙이면 코스피200·코스닥150만), `python -m tools.check_stock`과 `node tools/calc_check.js`로 검사
- `.github/workflows/data.yml` 평일 두 번 시세 갱신 후 GitHub Pages 배포. `docs/`를 고쳐 main에 올려도 배포

로컬에서 보기: `python3 -m http.server -d docs` 후 http://localhost:8000
