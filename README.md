# 접수 마감 추격전

첫 10km 마라톤을 고르는 사람이 신청하기 직전에 쓰는 서비스다. 휴대폰을 들고 30초 걷고 30초 뛰면, AI가 추천한 대회 중 지금 신청되는 곳마다 **몇 km까지 걸어도 제한시간 안에 들어오는지** 지치지 않을 때와 느려질 때로 나눠 알려 준다. GenRank.com API로 받은 AI 답변을 대회 공식 홈페이지의 접수일·제한시간과 맞대어 만든다.

**써 보기:** https://minjaelee-s2s.github.io/marathon-chase/

데이터 출처: [GenRank.com](https://www.genrank.com/ko-kr/q/sports-best-general-6)

## GenRank.com API

호출 코드는 [`api/genrank.py`](api/genrank.py)에 있다. 기본 주소는 `https://www.genrank.com/api/v2`이고, 키는 환경 변수 `GENRANK_API_KEY`에서 읽어 `Authorization: Bearer` 헤더로 보낸다.

| 부르는 경로 | 쓰는 값 | 화면에서 되는 것 |
|---|---|---|
| `GET /runs` | `status`, `week_start` | 확정된 측정 주. 새 주가 있을 때만 다음 경로를 부른다 |
| `GET /questions/{slug}/results?week=` | `entities` | 어느 AI가 어느 대회를 댔나, AI별로 달리는 대회 |
| 〃 | `citations` | AI가 인용한 페이지 중 대회 홈페이지 수 |
| 〃 | `response_text` | AI가 말한 접수 시기·마감일·제한시간, 걸어도 된다고 한 답([`api/extract.py`](api/extract.py)가 뽑는다) |

질문은 두 개(`sports-best-general-6`, `sports-best-general-5`), 최근 9주다.

GenRank API → `api/genrank.py` → `data/answers.json` → `tools/build.py` → `docs/`(배포되는 페이지)

방문자가 열 때마다 부르지 않고 응답을 정리해 저장해 둔다. [`update.yml`](.github/workflows/update.yml)이 매주 월요일에 `/runs`를 확인해 새 주가 확정됐으면 받아서 페이지를 다시 만든다. 한도(429)나 점검(503), 빈 응답이면 지난 자료를 그대로 쓰고, 화면에 어느 주 자료인지 알린다.

## 실행

Python 3.9 이상과 Node 22 이상만 있으면 된다. 설치할 패키지는 없다.

```bash
GENRANK_API_KEY=키 python3 api/genrank.py   # GenRank API에서 새 측정 주 받기 → data/answers.json
python3 tools/build.py                     # data/ → docs/
python3 -m http.server 8000 -d docs        # http://localhost:8000
node --test test/*.mjs                     # 규칙과 페이지 검사
```

키가 없어도 저장해 둔 자료로 둘째 줄부터 실행할 수 있다. 흔들림 센서는 HTTPS에서만 동작한다.

## 찾은 사실

<!-- 사실 표 시작 -->
“러닝 초보가 나가기 좋은 10km 대회 추천해 줘”에 대한 AI 답변 63개 중 13개가 대회에서 걸어도 된다고 했다. 몇 km까지인지 말한 답은 없었다. 제한시간을 공식 확인한 대회 4곳의 이름은 84번 나왔고, 그 제한시간을 알려 준 것은 0번이다.

| 대회 | 10km 제한시간 | 뛰기 8·걷기 5km/h면 |
|---|---|---|
| 대구마라톤 10km | [1시간 30분](https://daegumarathon.daegu.go.kr/kor/index.do?menu_id=00001809) | 3.3km |
| 부천국제10km | [1시간 30분](https://www.bskrun.co.kr/faq.php) | 3.3km |
| 인천 K-마라톤 | [1시간 40분](https://k-player.or.kr/incheon2027/rules) | 5.5km |
| 부산 다대포 마라톤 | [2시간](https://dadaeporun.kr/sub02/sub02_14.php) | 전부 |

AI 답변 129개에 달린 인용 659개 중 대회 공식 홈페이지는 28개(4%)다. 블로그와 카페는 276개(42%)다. AI가 대회 이름을 댄 345번 중 그 대회 홈페이지를 인용한 것은 27번이다.

| 대회 | 이름을 댄 횟수 | 홈페이지를 인용한 횟수 |
|---|---|---|
| 서울마라톤 10km | 83 | 5 |
| JTBC 서울마라톤 | 82 | 9 |
| 춘천마라톤 | 67 | 4 |
| 대구마라톤 10km | 65 | 1 |
| 경주벚꽃마라톤 | 23 | 0 |
| 부천국제10km | 15 | 6 |
| 기장바다마라톤 | 3 | 1 |
| 북극곰 마라톤 | 3 | 0 |
| 인천 K-마라톤 | 2 | 1 |
| 부산 다대포 마라톤 | 2 | 0 |

접수 시기를 개월 수로 말한 AI 답변 12개 중 6개는 “대회 2~3개월 전”에 열린다고 했다. 6개 모두 “러닝 초보가 나가기 좋은 10km 대회 추천해 줘”라는 질문의 답이고, 4개는 Microsoft Copilot의 답이다. 대회 3개월 전에 가면 공식 마감일을 확인한 8곳 중 6곳은 정규 접수가 끝나 있다([날짜 비교](https://minjaelee-s2s.github.io/marathon-chase/when/)).
<!-- 사실 표 끝 -->

숫자는 모두 API 응답에서 코드로 센다. 대회 홈페이지는 공식 주소를 확인한 10곳만 셌고, AI가 읽고도 인용으로 남기지 않은 페이지는 알 수 없다. 접수 시기를 말한 답은 적어서 모든 마라톤에 해당한다고 볼 수 없다.

## 무엇을 하나

1. 첫 화면에서 AI가 인용한 페이지 659쪽이 주자가 되어 출발하고, 대회 홈페이지로 28쪽만 간다([`docs/crowd.js`](docs/crowd.js)).
2. 30초 걷고 30초 뛴다. 제자리에서는 걸음 박자에 걸음 길이를 곱해 추정하고, 밖에서는 위치(GPS)로 잰다. 제한시간에 맞는 속도로 뛰어야 그 대회의 주자를 따라잡는다.
3. 같은 사람도 대회마다 답이 다르다. 뛰기 8km/h, 걷기 5km/h면 부천은 3.3km, 인천은 5.5km까지 걸어도 되고 부산 다대포는 다 걸어도 된다. 30초는 지치기 전 속도라, 10km 평균이 5·10·15% 느려질 때의 답을 함께 보여 준다(10%면 1.3km, 3.3km, 7.3km). 예측이 아니라 비교다. 식은 [`docs/game.js`](docs/game.js)의 `mostWalk`다.
4. 걷는 거리를 끌면 여러 대회를 동시에 뛰는 내가 완주하거나 못 미치고([`docs/walk.js`](docs/walk.js)), 나머지를 뛰어야 하는 속도가 나온다. 그 아래에서 AI가 말한 “조금”을 공식 제한시간, 내 답과 맞댄다. 결과는 배번 그림으로 보낸다.
5. 평소 묻는 AI를 고르면 그 AI가 댄 대회로 바뀐다. 잡은 대회는 공식 신청 페이지와 마감 알림으로 이어지고, 다시 열면 남은 날짜를 먼저 보여 준다. 뛰기 어려우면 버튼으로 하고 예시 속도로 답을 본다.

공식 접수일과 제한시간은 GenRank에 없어 각 대회 홈페이지를 열어 확인하고 [`data/races.json`](data/races.json)에 주소와 확인일을 적었다. 확인한 지 7일이 지나면 화면에 알린다.

## 휴대폰 화면

| 첫 화면 | 추격 | 결과 | 배번 그림 | 인용한 페이지 |
|---|---|---|---|---|
| ![](screenshots/first-390.png) | ![](screenshots/chase-390.png) | ![](screenshots/result-top-390.png) | ![](screenshots/card.png) | ![](screenshots/sources-390.png) |

- 기본 배치는 390px 휴대폰이다([`docs/style.css`](docs/style.css)). 폭 359px 이하, 높이 700px 이하, 폭 900px 이상에서 바뀌는 배치는 [`web/phone.css`](web/phone.css)에 있다. 320, 360, 390, 430, 1280px에서 가로 넘침이 없는 것을 확인했다.
- 시작 버튼 높이는 72px, 끄는 손잡이는 48px, 누르는 곳은 모두 44px 이상이다. 아이폰 노치와 홈 막대는 `env(safe-area-inset-*)`로 피한다.
- 색은 도로표지판의 초록, 아스팔트의 먹색, 표지판의 노란 글씨에서 가져왔다. 제목은 도로 글씨처럼 굵은 Do Hyeon이다. 결과는 카드 대신 가로줄로 나눈 기록표다. 주자와 길은 [`docs/scene.js`](docs/scene.js)가 코드로 그린다.
- 느린 연결, 서버 오류, 인터넷 끊김, 빈 결과, 접수 중인 대회가 없을 때마다 이유와 다시 불러오기를 보여 준다.

## 주소마다 다른 제목과 설명

모든 페이지에 title, description, canonical, og:image가 따로 있고 첫 HTML에 본문이 들어 있다. 하나라도 빠지거나 겹치면 `test/site.test.mjs`가 실패한다.

| 주소 | 내용 |
|---|---|
| `/race/seoul/`, `/race/bucheon/` 등 11개 | 대회마다 접수 상태, 어느 주에 어느 AI가 이름을 댔나 |
| `/q/first-10k/`, `/q/famous/` | 질문마다 AI가 답한 대회 |
| `/c/sports-events/` | 카테고리의 대회를 접수 상태로 나눈 목록 |
| `/sources/` | AI가 인용한 페이지 |
| `/limit/` | 공식 제한시간과 속도마다 걸어도 되는 거리 |
| `/when/` | AI가 말한 접수 시기와 공식 날짜 |

## 파일

`api/` GenRank API 호출과 정리, `data/` 저장한 자료, `docs/` 배포되는 페이지(`app.js`, `game.js`, `scene.js`, `crowd.js`, `walk.js`, `status.js`, `style.css`는 직접 쓴 파일이고 HTML은 `tools/build.py`가 만든다), `web/` 첫 화면 틀, `test/` 검사.

저장소에는 대회 11곳이 어느 답변에 나왔는지와 60자 이내의 인용만 둔다. 답변 원문과 전체 지수는 넣지 않는다. 이름이 나온 횟수는 대회의 질이나 인기를 뜻하지 않고, 걸어도 되는 거리는 1분 잰 속도로 한 계산이라 완주를 보장하지 않는다. 움직임과 위치는 기기 밖으로 보내지 않는다.

## 만든 방법

소재와 방향(마라톤, 흔들림, 뛰어야만 알 수 있는 결과)은 만든 사람이 정했다. 조사, 코드, 그림, 문구, 시험은 Claude Code(Claude Opus 5.6)로 만들었다. 공고 정리에 Codex, 디자인 의견에 Gemini와 Codex를 썼다. 글꼴은 [Do Hyeon](https://fonts.google.com/specimen/Do+Hyeon)(SIL Open Font License), 디자인 참고는 [1972년 뮌헨 올림픽 달리기 포스터](https://www.sfmoma.org/artwork/2009.5/)(오틀 아이허)다.
