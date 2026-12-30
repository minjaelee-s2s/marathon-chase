"""GenRank.com API를 부르는 곳. 화면의 AI 답변 자료(data/answers.json)는 모두 여기서 받은 응답으로 만든다.

사용: GENRANK_API_KEY=... python3 api/genrank.py
GET https://www.genrank.com/api/v2/runs                       확정된 측정 주
GET https://www.genrank.com/api/v2/questions/{slug}/results   그 주의 AI 답변(entities, citations, response_text)
새 측정 주가 확정됐을 때만 받고, 받은 주는 저장해 두고 다시 부르지 않는다. 매주 월요일 .github/workflows/update.yml이 실행한다.
답변 원문은 저장하지 않는다. 확인한 대회가 어느 AI 답변에 나왔는지, 그 답변이 말한 접수 시기·마감일·제한시간, 걸어도 된다고 했는지, 초보에게 권한 문장 하나, 인용한 페이지 수만 남긴다.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from extract import deadline, limit, pitch, sources, timing, usual, walking

ROOT = Path(__file__).resolve().parents[1]
BASE = os.environ.get("GENRANK_BASE", "https://www.genrank.com/api/v2")
PAUSE = float(os.environ.get("GENRANK_PAUSE", "7"))  # 일요일 한도(분당 10건)에도 맞는 간격
QUESTIONS, WEEKS = ("sports-best-general-6", "sports-best-general-5"), 9  # 첫 번째가 추격에 쓰는 질문


class Stop(Exception):
    """이번에는 갱신하지 않고 지난 데이터를 그대로 쓴다."""


def get(path, **params):
    """GenRank API에 GET 요청 하나를 보낸다. 한도(429)와 점검(503)은 Retry-After만큼 기다렸다 다시 부른다."""
    url = f"{BASE}{path}?{urllib.parse.urlencode({'language': 'ko', **params})}"
    req = urllib.request.Request(url, headers={"Authorization": f"Bearer {os.environ['GENRANK_API_KEY']}"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                if r.headers.get("X-GenRank-Stale"):
                    raise Stop("GenRank가 이전 응답을 보냈습니다")
                time.sleep(PAUSE)
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code not in (429, 503):
                raise Stop(f"{path}: HTTP {e.code}")
            wait = int(e.headers.get("Retry-After") or 30)
            if wait > 90:
                raise Stop(f"{path}: 한도를 다 썼습니다({wait}초 뒤 가능)")
            time.sleep(wait + (0 if wait == 0 else 1))
        except (urllib.error.URLError, TimeoutError):
            time.sleep(PAUSE)
    raise Stop(f"{path}: 세 번 시도했지만 받지 못했습니다")


def summarize(d, races):
    """주 하나의 답변에서 대회별로 이름이 나온 AI를 찾는다."""
    names = {m["model_id"]: m["name"] for m in d["models"]}
    ok = [r for r in d["responses"] if r["status"] == "ok" and r["response_text"]]
    if not ok:
        raise Stop(f"{d['week_start']} 주 답변이 비어 있습니다")
    slugs, found = {}, {}
    for race in races:
        rx = re.compile(race["match"])
        hits = [(i, e) for i, r in enumerate(ok) for e in r["entities"] if rx.search(e["name"])]
        found[race["id"]] = sorted({i for i, _ in hits})
        slugs[race["id"]] = Counter(e["slug"] for _, e in hits)
    said = {x["id"]: [[i, t] for i in found[x["id"]] if (t := deadline(ok[i]["response_text"], x, races, d["week_start"]))] for x in races}
    when = [dict(i=i, **t) for i, r in enumerate(ok) if (t := timing(r["response_text"]))]
    limits = {x["id"]: [[i, m] for i in found[x["id"]] if (m := limit(ok[i]["response_text"], x, races))] for x in races if x.get("limit")}
    why = {x["id"]: [[i, t] for i in found[x["id"]] if (t := pitch(ok[i]["response_text"], x, races))] for x in races if x.get("limit")}
    found, said, limits, why = ({k: v for k, v in x.items() if v} for x in (found, said, limits, why))  # 빈 대회는 적지 않는다
    walk = [walking(r["response_text"]) for r in ok]
    general = [[i, *u] for i, r in enumerate(ok) if (u := usual(r["response_text"]))]
    return dict(models=[names.get(r["model_id"], r["model_id"]) for r in ok], found=found, said=said, timing=when, limits=limits, why=why, walk=[i for i, (yes, _) in enumerate(walk) if yes], walkKm=[i for i, (_, km) in enumerate(walk) if km], usual=general, cites=[sources(r.get("citations"), races) for r in ok]), slugs


def save(dest, questions):
    """주 하나를 한 줄로 적는다. 어느 요청으로 받은 자료인지도 함께 남긴다."""
    line = lambda x: json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    body = ",\n".join(f'{{"slug":{line(q["slug"])},"question":{line(q["question"])},"slugs":{line(q["slugs"])},"weeks":{{\n'
                      + ",\n".join(f"{line(w)}:{line(x)}" for w, x in q["weeks"].items()) + "\n}}" for q in questions)
    api = [f"GET https://www.genrank.com/api/v2/questions/{s}/results?language=ko&week=" for s in QUESTIONS]
    dest.write_text(f'{{"api":{line(api)},"questions":[\n{body}\n]}}\n', encoding="utf-8")


def main():
    if not os.environ.get("GENRANK_API_KEY"):
        sys.exit("GENRANK_API_KEY 환경 변수가 필요합니다.")
    races = json.loads((ROOT / "data/races.json").read_text(encoding="utf-8"))["races"]
    dest = ROOT / "data/answers.json"
    old = json.loads(dest.read_text(encoding="utf-8")) if dest.exists() else {}
    done = [r["week_start"] for r in get("/runs", weeks=12)["runs"] if r["status"] == "completed"]
    if not done:
        raise Stop("확정된 측정 주가 없습니다")
    last = date.fromisoformat(max(done))
    want = [(last - timedelta(weeks=n)).isoformat() for n in range(WEEKS)][::-1]
    new, got = [], 0
    for slug in QUESTIONS:
        before = next((q for q in old.get("questions", []) if q["slug"] == slug), {"weeks": {}, "slugs": {}})
        weeks, slugs, question = dict(before["weeks"]), {k: Counter(v) for k, v in before["slugs"].items()}, before.get("question")
        for w in want:
            if w in weeks:
                continue
            d = get(f"/questions/{slug}/results", week=w)
            weeks[w], s = summarize(d, races)
            question, got = d["question"]["text"], got + 1
            for k, c in s.items():
                slugs[k] = slugs.get(k, Counter()) + c
            print("받음:", slug, w)
        new.append(dict(slug=slug, question=question, weeks={w: weeks[w] for w in want}, slugs=slugs))
    if not got:
        print("새 측정 주 없음:", last)
        return
    save(dest, new)


def note(ok, reason=""):
    """화면이 읽을 마지막 갱신 결과. 실패하면 방문자에게 지난 자료라고 알린다."""
    now = datetime.now(timezone(timedelta(hours=9))).date().isoformat()
    (ROOT / "data/update.json").write_text(json.dumps(dict(tried=now, ok=ok, reason=reason), ensure_ascii=False) + "\n", encoding="utf-8")


if __name__ == "__main__":
    try:
        main()
        note(True)
    except Stop as e:
        note(False, str(e))
        print("갱신하지 않음:", e, "- 지난 데이터를 그대로 씁니다.")
