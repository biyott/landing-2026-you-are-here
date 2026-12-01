# YOU ARE HERE

빅뱅을 소개하는 한 장짜리 인터랙티브 랜딩 페이지. 방문자가 직접 우주를 터뜨리고, 스크롤로 138억 년을 내려간 뒤 "YOU ARE HERE"에 닿는다.

- 배포 주소: https://you-here.ev1.life/ (GitHub Pages 사본: https://biyott.github.io/landing-2026-you-are-here/)

## 실행

Node 24와 pnpm 11(`package.json`의 `packageManager`에 고정)이 필요하다.

```sh
pnpm install
pnpm dev       # 개발 서버
pnpm test      # 계산 테스트 (충전 단계, 별명, 저장함, 선택지, 글꼴)
pnpm build     # 타입 검사 후 dist/ 빌드 (자원 경로는 상대 경로)
```

`main`에 푸시하면 `.github/workflows/pages.yml`이 빌드 결과를 GitHub Pages로 올린다.

## 화면 흐름

1. **한 점** — 누르고 있으면 나선이 차오르고(불씨 → 불꽃 → 섬광), 놓으면 그 단계만큼 우주가 터진다. 저절로 터뜨린 방문자에게는 "새로운 우주를 만들어 보세요"가 다가온다.
2. **첫 몇 분 · 첫 빛 · 첫 별** — 스크롤할 때마다 시계가 1초 → 5분 → 38만 년 → 2억 년으로 흐르고, 정거장 관문에서 화면이 한 번씩 돌아 선다. 첫 별 정거장에서는 눌러 모아 별을 직접 켠다.
3. **지금** — 문장과 "YOU ARE HERE" 표시가 떠오르고, 마우스로 끌면 우주가 깊이감 있게 돈다. 스크롤을 한 번 더 끊으면 국립과천과학관 자연사관 안내(카카오·네이버 지도 링크 포함)가 올라온다.

터뜨린 우주는 저마다 이름·빛깔·퍼지는 꼴·입자 모양을 얻고 기기(localStorage)에 모인다. **우주 실험실**에서는 재료를 직접 골라 나만의 우주를 설계할 수 있고, **배경 소리**도 Web Audio로 코드에서 실시간으로 만든다(오른쪽 단추로 켜고 끈다).

## 코드 구성

| 파일 | 하는 일 |
|---|---|
| `src/main.ts` | 그리기, 누르기 입력, 화면 글자, 카메라, 마지막 화면, 소리 단추 |
| `src/sim.ts` | Matter.js 덩어리(동그라미·조각·별), 엔진 밖 배경 먼지 |
| `src/timeline.ts` | 스크롤 위치 → 정거장, 시계 문구, 온도, 간격, 자막 |
| `src/charge.ts` | 누른 시간 → 폭발 단계(불씨·불꽃·섬광)의 시간표 |
| `src/options.ts` | 한 우주의 재료: 빛깔 7종, 퍼지는 꼴 6종, 입자 모양 6종, 무게 |
| `src/nickname.ts` | 우주 별명 40개와 우주마다 다른 난수 |
| `src/collection.ts` | 터뜨린 우주를 기기에 기록하고 읽는다(서버 전송 없음) |
| `src/sound.ts` | 배경 소리: Web Audio로 실시간으로 만드는 울림·화음·별 소리 |
| `src/fonts/` | 추린 글꼴과 담은 글자 목록. 화면 글자를 바꾸면 `scripts/subset-font.py`로 다시 만든다 |

## 외부 자료 출처와 라이선스

| 자료 | 쓰임 | 라이선스·조건 |
|---|---|---|
| Matter.js 0.20.0, Copyright (c) Liam Brummitt and contributors | 덩어리의 부딪침·뭉침 | MIT. 묶음 파일 맨 앞과 페이지 출처 영역에 고지 |
| NASA, Cosmic History / Solar System Facts | 1초 뒤 100억 도, 몇 분 만의 수소·헬륨, 38만 년, 2억 년, 138억 년, 태양 약 46억 년 전, 팽창 | 수치 인용 |
| Planck Collaboration, Planck 2018 results. VI (arXiv:1807.06209) | 지금도 커지는 우주(허블 상수) | 수치 인용 |
| BBC Science Focus / PBS NOVA | 몸의 수소는 빅뱅에서 왔다 | 내용 인용 |
| Noto Serif KR, Copyright 2012 Google Inc., SIL Open Font License 1.1 | 이 페이지에 쓰는 글자만 추린 글꼴 파일(약 177KB)을 함께 배포. 라이선스 전문은 `public/OFL-NotoSerifKR.txt` | OFL 1.1 |

- 전시 정보(마지막 구역): 국립과천과학관 누리집, 서대문자연사박물관 누리집(2026-12-01 확인). 두 기관과 관계없는 개인 출품작이며, 페이지에는 새 창으로 여는 외부 링크가 네 개 있다(안내 둘, 카카오·네이버 지도 검색 링크 둘).
- 이미지·음원 파일: 없음. 화면은 캔버스, 소리는 Web Audio로 전부 코드에서 만든다. 링크 미리보기 그림 `public/og.png`은 이 페이지의 실제 화면 캡처이다.
- AI 생성 이미지·음원: 없음.
- 수집함은 이 기기에만 저장되고 어디로도 보내지 않는다.
