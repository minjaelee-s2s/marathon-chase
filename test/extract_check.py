"""접수 시기와 마감일을 뽑는 규칙 검사. 사용: python3 test/extract_check.py"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "api"))
from extract import deadline, limit, pitch, sources, timing, usual, walking  # noqa: E402

months = lambda s: (t["min"], t["max"]) if (t := timing(s)) else None
assert months("접수는 보통 대회일 2~3개월 전에 열리고 빠르게 마감됨") == (2, 3)
assert months("개최일보다 **4\\~8개월** 일찍 접수를 시작하므로") == (4, 8)
assert months("대회일보다 4~8개월 전에 접수가 마감되는 경우가 많으므로") is None  # 마감 시기
assert months("최소 3~5개월 전부터 공식 홈페이지를 확인해 두는 것이 좋습니다. 접수는 선착순") is None  # 확인하라는 말
assert months("당장 3~5개월 내 출전을 원하신다면 접수 중인 대회를") is None

races = json.loads((ROOT / "data/races.json").read_text(encoding="utf-8"))["races"]
race = {r["id"]: r for r in races}
until = lambda s, id, week="2026-12-13": deadline(s, race[id], races, week)
assert until("**부천국제10km**\n- 접수는 **2027년 1월 6일 오후 4시까지**예요.", "bucheon") == "2027-01-06"
assert until("부천국제10km로드레이스\n- 접수는 1월 6일까지예요.", "bucheon") == "2027-01-06"  # 연도가 없으면 다음 해
assert until("2027 초코런 | 접수 중 (~27.01.27)", "choco") == "2027-01-27"
assert until("부천국제10km\n좋은 대회\n초코런\n접수는 1월 27일까지", "bucheon") is None  # 다른 대회의 날짜
assert until("대구마라톤\n건강달리기 종목은 접수가 2026.10.26~11.01 선착순", "daegu") is None  # 10km가 아닌 종목
cut = lambda s, id: limit(s, race[id], races)
assert cut("부산 다대포 마라톤\n- 10km 제한시간은 **2시간**이에요", "dadaepo") == 120
assert cut("부천국제10km\n제한 시간 1시간 30분", "bucheon") == 90 and cut("부천국제10km\n평탄한 코스\n초코런\n제한시간이 2시간", "bucheon") is None
assert walking("힘들면 걸어도 괜찮습니다.") == (True, False)
assert walking("평소 연습 때 걷뛰로 10km를 채워 보세요.") == (False, False) and walking("걷기와 달리기를 병행하며 5km에 익숙해진 뒤") == (False, False)
assert walking("걷기와 달리기를 섞어 10km를 제한시간 안에 마치는 연습을 해두면 부담이 덜해요.") == (False, False)
assert walking("10km 중 3km까지 걸어도 완주할 수 있습니다.") == (True, True) and walking("5km를 걷거나 뛰어 완주하기 어렵다면")[1] is False
assert usual("10km 대회의 제한시간은 보통 **1시간 30분 ~ 2시간**입니다.") == [90, 120] and usual("부천국제10km의 제한시간은 1시간 30분이에요.") is None
c = lambda *us: [dict(url=u) for u in us]
assert sources(c("https://www.bskrun.co.kr/a", "https://m.blog.naver.com/x/1", "https://a.tistory.com/2", "https://kormarathon.com/", "https://kormarathon.com/"), races) == dict(n=4, blog=2, home=1, races=["bucheon"])
assert sources(c("https://notbskrun.co.kr/", "https://blogger-run.kr/"), races) == dict(n=2)  # 비슷한 주소를 공식이나 블로그로 세지 않는다
assert sources(None, races) == dict(n=0)
say = lambda s, id: pitch(s, race[id], races)
assert say("첫 10km 대회로는 2027 부천국제 10km 로드레이스를 추천해요. [1, 2]", "bucheon") == "첫 10km 대회로는 2027 부천국제 10km 로드레이스를 추천해요."
assert say("1. 인천 K-마라톤\n- 추천 이유: 초보에게 우선 추천해요. ([k.kr](https://k.kr/a))", "incheon") == "추천 이유: 초보에게 우선 추천해요."
assert say("부천국제10km도 있어요.\n초보라면 밤섬 마라톤을 추천해요.", "bucheon") is None  # 다른 대회를 권한 문장
print("ok")
