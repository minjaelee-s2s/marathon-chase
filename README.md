# 걸어도 완주

첫 10km 마라톤을 고르는 사람이 신청하기 직전에 쓰는 서비스다. 휴대폰이 뒷거울이 되고, AI가 추천한 대회의 **제한시간에 딱 맞춰 달리는 버스**가 뒤에서 쫓아온다. 30초 걷고 30초 뛰면, AI가 추천한 대회 중 지금 신청되는 곳마다 **몇 km까지 걸어도 제한시간 안에 들어오는지** 지치지 않을 때와 느려질 때로 나눠 알려 준다. GenRank.com API로 받은 AI 답변을 대회 공식 홈페이지의 접수일·제한시간과 맞대어 만든다.

**써 보기:** https://minjaelee-s2s.github.io/marathon-chase/

데이터 출처: [GenRank.com](https://www.genrank.com/ko-kr/q/sports-best-general-6)

## GenRank.com API

호출 코드는 [`api/genrank.py`](api/genrank.py)에 있다. 기본 주소는 `https://www.genrank.com/api/v2`이고, 키는 환경 변수 `GENRANK_API_KEY`에서 읽어 `Authorization: Bearer` 헤더로 보낸다.

| 부르는 경로 | 쓰는 값 | 화면에서 되는 것 |
|---|---|---|
| `GET /runs` | `status`, `week_start` | 확정된 측정 주. 새 주가 있을 때만 다음 경로를 부른다 |
| `GET /questions/{slug}/results?week=` | `entities` | 어느 AI가 어느 대회를 댔나, AI별로 달리는 대회 |
| 〃 | `citations` | AI가 인용한 페이지 중 대회 홈페이지 수 |
| 〃 | `response_text` | AI가 말한 접수 시기·마감일·제한시간, 걸어도 된다고 한 답, 보통 제한시간이라고 한 범위, 결과마다 붙는 “초보에게 권한 문장”([`api/extract.py`](api/extract.py)가 뽑는다) |

질문은 두 개(`sports-best-general-6`, `sports-best-general-5`), 최근 9주다.

GenRank API → `api/genrank.py` → `data/answers.json` → `tools/build.py` → `docs/`(배포되는 페이지)

방문자가 열 때마다 부르지 않고 응답을 정리해 저장해 둔다. [`update.yml`](.github/workflows/update.yml)이 매주 월요일에 `/runs`를 확인해 새 주가 확정됐으면 받아서 페이지를 다시 만든다. 한도(429)나 점검(503), 빈 응답이면 지난 자료를 그대로 쓰고, 화면에 어느 주 자료인지 알린다.

## 실행

Python 3.9 이상과 Node 22 이상만 있으면 된다. 설치할 패키지는 없다. 입체 그림에 쓰는 three.js 0.170.0(MIT)은 브라우저가 jsDelivr에서 받고, 못 받으면 납작한 그림으로 움직인다.

```bash
GENRANK_API_KEY=키 python3 api/genrank.py   # GenRank API에서 새 측정 주 받기 → data/answers.json
python3 tools/build.py                     # data/ → docs/
python3 -m http.server 8000 -d docs        # http://localhost:8000
node --test test/*.mjs                     # 규칙과 페이지 검사
```

키가 없어도 저장해 둔 자료로 둘째 줄부터 실행할 수 있다. 흔들림 센서는 HTTPS에서만 동작한다.

## 찾은 사실

<!-- 사실 표 시작 -->
“러닝 초보가 나가기 좋은 10km 대회 추천해 줘”에 대한 AI 답변 62개 중 13개가 대회에서 걸어도 된다고 했다. 몇 km까지인지 말한 답은 없었다. 제한시간을 공식 확인한 대회 5곳의 이름은 107번 나왔고, 그 제한시간을 알려 준 것은 1번이다. 5곳 중 AI가 가장 많이 답한 부천국제10km(17개)의 제한시간이 1시간 30분으로 가장 짧다.

| 대회 | AI 답변 | 10km 제한시간 | 뛰기 8·걷기 5km/h면 |
|---|---|---|---|
| 대구마라톤 10km | 6 | [1시간 30분](https://daegumarathon.daegu.go.kr/kor/index.do?menu_id=00001809) | 1.3~3.3km |
| 부천국제10km | 17 | [1시간 30분](https://www.bskrun.co.kr/faq.php) | 1.3~3.3km |
| 경주벚꽃마라톤 | 8 | [1시간 30분](https://cherrymarathon.co.kr/info/index05.php) | 1.3~3.3km |
| 인천 K-마라톤 | 2 | [1시간 40분](https://k-player.or.kr/incheon2027/rules) | 3.3~5.5km |
| 부산 다대포 마라톤 | 2 | [2시간](https://dadaeporun.kr/sub02/sub02_14.php) | 7.3km~전부 |

AI 답변 126개에 달린 인용 655개 중 대회 공식 홈페이지는 30개(5%)다. 블로그와 카페는 270개(41%)다. AI가 대회 이름을 댄 339번 중 그 대회 홈페이지를 인용한 것은 29번이다.

접수 시기를 개월 수로 말한 AI 답변 10개 중 6개는 “대회 2~3개월 전”에 열린다고 했다. 6개 모두 “러닝 초보가 나가기 좋은 10km 대회 추천해 줘”라는 질문의 답이고, 4개는 Microsoft Copilot의 답이다. 대회 3개월 전에 가면 공식 마감일을 확인한 9곳 중 6곳은 정규 접수가 끝나 있다([날짜 비교](https://minjaelee-s2s.github.io/marathon-chase/when/)).
<!-- 사실 표 끝 -->

숫자는 모두 API 응답에서 코드로 센다. 대회 홈페이지는 공식 주소를 확인한 10곳만 셌고, AI가 읽고도 인용으로 남기지 않은 페이지는 알 수 없다. 접수 시기를 말한 답은 적어서 모든 마라톤에 해당한다고 볼 수 없다.

## 무엇을 하나

1. 첫 화면은 “AI는 걸어도 된다는데, 몇 km까지?”라고 묻고, 걸어도 된다고 한 답과 몇 km인지 말한 답의 수를 뒷거울 안에 보여 준다. 거울 속 버스는 각 대회의 제한시간에 맞는 실제 속도로 다가온다([`docs/bus.js`](docs/bus.js), [`docs/bus3d.js`](docs/bus3d.js)). 평소 묻는 AI를 고르면 숫자와 대회가 그 AI의 답으로 바뀐다.
2. 30초 걷고 30초 뛴다. 버스와의 거리는 내 속도와 버스 속도의 차이를 실제 m로 센 값이고, 엔진 소리가 가까울수록 커진다. 밖에서는 위치(GPS)로 재고, 제자리에서는 걸음 박자에 한 걸음 길이(걷기 70cm, 뛰기 84cm, 분당 120~145걸음에서 서서히 바뀜)를 곱해 추정한다. 뛰기는 흔들림이 되풀이되는 간격으로 재서, 살살 뛰거나 화면을 보려고 휴대폰을 들어도 덜 세지 않는다(`docs/game.js`의 `Beat`). 84cm는 고른 값이다. [취미로 뛰는 45명](https://pubmed.ncbi.nlm.nih.gov/20581720/)은 시속 10.4km에서 분당 173걸음, 계산하면 한 걸음 1m였고, 초보는 더 느려 짧게 잡았다. 러닝머신에 뜬 속도처럼 아는 속도는 직접 넣고, 잰 값도 결과에서 고칠 수 있다. 뛸 수 없으면 “예시로 보기”를 누른다.
3. 결과 맨 위에는 가장 여유 있는 대회와 가장 빠듯한 대회를 적는다. 30초는 지치기 전 속도라 10% 느려진다고 보고 계산하고, 0·5·15%의 답은 아래 표에 둔다. 예측이 아니라 비교다. 식은 [`docs/game.js`](docs/game.js)의 `mostWalk`다.
4. 신청 전에 대회에 물을 문장을 복사하고 공식 페이지로 간다. 대회마다 AI가 권한 문장(GenRank 링크), 공식 제한시간, 내 답을 한 표에 맞댄다. AI가 말한 “보통 제한시간” 범위도 내 속도에 넣어 몇 km 차이인지 보여 준다. 접수가 끝난 대회는 비교용으로만 남긴다.
5. 다시 열면 지난번 답과 버스를 따돌린 대회의 남은 날짜가 나온다.

공식 접수일과 제한시간은 GenRank에 없어 각 대회 홈페이지를 열어 확인하고 [`data/races.json`](data/races.json)에 주소와 확인일을 적었다. 확인한 지 7일이 지나면 화면에 알린다.

## 휴대폰 화면

| 첫 화면 | 뛰는 중 | 결과 | 배번 그림 | 인용한 페이지 |
|---|---|---|---|---|
| ![](screenshots/first-390.png) | ![](screenshots/chase-390.png) | ![](screenshots/result-top-390.png) | ![](screenshots/card.png) | ![](screenshots/sources-390.png) |

- 누르는 곳은 모두 높이 44px 이상이고, 아이폰 노치와 홈 막대는 `env(safe-area-inset-*)`로 피한다.
- 버스와 비는 코드로 만든 모형이다. 초당 22장보다 느린 휴대폰에서는 스스로 덜 곱게 그리고, 움직임 줄이기를 켜면 멈춘 장면을 보여 준다.
- 느린 연결, 서버 오류, 인터넷 끊김, 빈 결과, 접수 중인 대회가 없을 때마다 이유와 다시 불러오기를 보여 준다.

## 주소마다 다른 제목과 설명

모든 페이지에 title, description, canonical, og:image가 따로 있고 첫 HTML에 본문이 들어 있다. 하나라도 빠지거나 겹치면 `test/site.test.mjs`가 실패한다.

대회(`/race/bucheon/` 등 11개), 질문(`/q/first-10k/`, `/q/famous/`), 카테고리(`/c/sports-events/`), 인용(`/sources/`), 제한시간(`/limit/`), 접수 시기(`/when/`)마다 주소가 따로 있다.

## 자료를 다루는 방법

저장소에는 대회 11곳이 어느 답변에 나왔는지와 60자 이내의 인용만 둔다. 답변 원문과 전체 지수는 넣지 않는다. 이름이 나온 횟수는 대회의 질이나 인기를 뜻하지 않는다. 버스는 제한시간을 그린 것이고 실제 회수차 운행은 대회마다 다르다. 걸어도 되는 거리는 1분 잰 속도로 한 계산이라 완주를 보장하지 않는다. 움직임과 위치는 기기 밖으로 보내지 않는다.

## 만든 방법

소재와 방향(마라톤, 흔들림, 뛰어야만 알 수 있는 결과)은 만든 사람이 정했다. 조사, 코드, 그림, 문구, 시험은 Claude Code(Claude Opus 5.6)로 만들었다. 공고 정리에 Codex, 디자인 의견에 Gemini와 Codex, 첫 화면과 결과 화면의 순서와 글 제안에 Gemini를 썼다. 장면은 [three.js](https://threejs.org/)(MIT)로 그린다. 글꼴은 [Do Hyeon](https://fonts.google.com/specimen/Do+Hyeon)(SIL Open Font License), 배번 그림의 참고는 [1972년 뮌헨 올림픽 달리기 포스터](https://www.sfmoma.org/artwork/2009.5/), 입체 표현의 참고는 인스타그램 릴스 [1](https://www.instagram.com/p/DhiZmLYRT9M/), [2](https://www.instagram.com/p/DhhhdGBIOqr/), [3](https://www.instagram.com/p/DheT3Atqaby/)이다.
