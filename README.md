# Chart

장기 추세 채널: 나스닥, SPY, SOXX, 코스피, 코스닥의 월봉·주봉 로그 추세 채널.

- `docs/index.html` 페이지 (계산과 차트). 같은 이름의 Claude 아티팩트와 같은 코드
- `docs/runtime.js`, `docs/theme.css` 아티팩트가 주던 기능과 색을 대신하는 부분
- `docs/data.json` 월봉·주봉 종가. `python -m tools.channel_data`로 갱신 (야후, 네이버)
- `.github/workflows/data.yml` 평일 두 번 갱신. main에 있어야 예약이 돈다

로컬에서 보기: `python3 -m http.server -d docs` 후 http://localhost:8000
