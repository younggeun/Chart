#!/bin/sh
# 테스트 주소에 올릴 폴더(.site)를 만든다. wrangler가 올리기 직전에 부른다(wrangler.jsonc).
# 이 브랜치의 docs(후)와 main의 docs(전, /before/)를 같이 넣고 전/후 단추를 단다. 진짜 사이트에는 쓰지 않는다.
set -e
cd "$(dirname "$0")/.."
SITE=.site
mkdir -p "$SITE"
cp -R docs/. "$SITE/"

if git fetch -q --depth=1 https://github.com/younggeun/Chart main && ! git diff --quiet FETCH_HEAD HEAD -- docs ':!docs/data.json'; then
  mkdir -p "$SITE/before"
  git archive FETCH_HEAD docs | tar x -C "$SITE/before" --strip-components=1
  cp tools/preview_toggle.js "$SITE/preview_toggle.js"
  for f in index.html stock/index.html stock/futures.html; do
    for d in "$SITE" "$SITE/before"; do
      [ -f "$d/$f" ] && printf '<script src="/preview_toggle.js"></script>\n' >> "$d/$f"
    done
  done
  echo "전/후: main $(git rev-parse --short FETCH_HEAD) / $(git rev-parse --short HEAD)"
else
  echo "main과 화면이 같거나 main을 못 받아 전/후 단추 없음"
fi

# 종목 데이터는 저장소에 없어서 진짜 사이트의 것을 읽게 한다
for f in "$SITE/stock/stock.js" "$SITE/before/stock/stock.js"; do
  [ -f "$f" ] || continue
  sed -i "s#await fetch(url, {cache: 'no-cache'})#await fetch('https://younggeun.github.io/Chart/stock/' + url, {cache: 'no-cache'})#" "$f"
  grep -q "younggeun.github.io/Chart/stock/' + url" "$f"
done
