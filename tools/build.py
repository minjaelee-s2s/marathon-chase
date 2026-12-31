"""GenRank API 응답을 정리한 data/answers.json과 공식 접수일 data/races.json으로 docs/의 페이지를 만든다. 사용: python3 tools/build.py"""
import calendar
import json
import re
import shutil
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from html import escape as h
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
DOCS, SITE = ROOT / "docs", "https://minjaelee-s2s.github.io/marathon-chase"
GR = "https://www.genrank.com/ko-kr"
info = json.loads((ROOT / "data/races.json").read_text(encoding="utf-8"))
questions = json.loads((ROOT / "data/answers.json").read_text(encoding="utf-8"))["questions"]
for w in (w for q in questions for w in q["weeks"].values()):
    w["found"] = defaultdict(list, w["found"])  # 이름이 안 나온 대회는 적혀 있지 않다
NAME = "걸어도 완주"  # 작품 이름. 화면, 공유 글, 배번 그림이 모두 이 값을 쓴다
ans = questions[0]  # 추격에 쓰는 질문
update = json.loads((ROOT / "data/update.json").read_text(encoding="utf-8"))
races, weeks = info["races"], ans["weeks"]
# 방문자가 고르는 AI. GenRank가 잰 모델을 서비스별로 묶는다
GROUPS = [("claude", "Claude", ("Claude",)), ("gpt", "GPT", ("GPT",)), ("gemini", "Gemini", ("Gemini",)),
          ("google", "구글 검색", ("Google AI",)), ("naver", "네이버", ("Naver",)), ("copilot", "Copilot", ("Microsoft Copilot",)),
          ("grok", "Grok", ("Grok",)), ("perplexity", "Perplexity", ("Perplexity",))]  # 뒤의 둘은 한국에서 2027-01-10 주부터 잰다
GROUPS = [g for g in GROUPS if any(m.startswith(g[2]) for w in weeks.values() for m in w["models"])]
W = list(weeks)
total = sum(len(w["models"]) for w in weeks.values())
Q_URL = f"{GR}/q/{ans['slug']}"
CATEGORY = f"{GR}/c/events-sports"


def day(iso):
    _, m, d = iso[:10].split("-")
    return f"{int(m)}월 {int(d)}일"


def full(iso):
    return f"{iso[:4]}년 {day(iso)}"


def before(iso, months):
    """대회 날짜에서 몇 달 앞선 날."""
    y, m, d = map(int, iso.split("-"))
    y, m = (y, m - months) if m > months else (y - 1, m + 12 - months)
    return date(y, m, min(d, calendar.monthrange(y, m)[1]))


# 마감이 지난 대회는 끝난 대회로 옮긴다. 정규 접수일을 따로 적지 않은 대회는 마감일로 견준다
for r in races:
    if r.get("deadline"):
        r.setdefault("reg", dict(race=r["date"], open=None, end=r["deadline"][:10], url=r["official"]))
        if datetime.fromisoformat(r["deadline"]) <= datetime.now(timezone.utc):
            r.update(state="closed", closed=r["deadline"][:10], note=f"{day(r.pop('deadline'))}에 접수 기간이 끝났습니다.")

    if r.get("start") and r["state"] == "open" and datetime.fromisoformat(r["start"]) > datetime.now(timezone.utc):
        r["state"] = "notyet"  # 접수가 아직 열리지 않았다. 여는 시각이 되면 화면(game.js)이 스스로 신청되는 대회로 바꾼다

# API 답변이 말한 접수 여는 시기를 모으고, 공식 접수 기간과 날짜로 맞댄다
everything = sum(len(w["models"]) for q in questions for w in q["weeks"].values())
told = [dict(t, week=w, who=v["models"][t["i"]], q=q["slug"]) for q in questions for w, v in q["weeks"].items() for t in v["timing"]]
bands = Counter((t["min"], t["max"]) for t in told)
(lo, hi), top = bands.most_common(1)[0] if bands else ((0, 0), 0)
top_rows = [t for t in told if (t["min"], t["max"]) == (lo, hi)]
months_before = lambda race, d: (date.fromisoformat(race) - date.fromisoformat(d)).days / 30.44
known = sorted((r for r in races if r.get("reg")), key=lambda r: -months_before(r["reg"]["race"], r["reg"]["end"]))
for r in known:
    r["opens"] = months_before(r["reg"]["race"], r["reg"]["open"]) if r["reg"]["open"] else None
opened = sorted((r for r in known if r["opens"]), key=lambda r: -r["opens"])  # 여는 날까지 확인한 대회
for r in known:
    g = r["reg"]
    r["go"] = before(g["race"], hi)
    r["over"] = (r["go"] - date.fromisoformat(g["end"])).days
missed = [r for r in known if r["over"] > 0]
early = max(t["max"] for t in told) if told else 0
for r in races:
    r["said"] = [(w, weeks[w]["models"][i], d) for w in W for i, d in weeks[w]["said"].get(r["id"], [])]

# AI가 인용한 페이지 가운데 대회 공식 홈페이지가 몇 개인지 센다
cites = [c for q in questions for w in q["weeks"].values() for c in w["cites"]]
pages_n, home_n, blog_n = (sum(c.get(k, 0) for c in cites) for k in ("n", "home", "blog"))
for r in races:
    seen = [r["id"] in w["cites"][i].get("races", []) for q in questions for w in q["weeks"].values() for i in w["found"][r["id"]]]
    r["named"], r["looked"] = len(seen), sum(seen)
    r["told"] = sum(len(w["limits"].get(r["id"], [])) for q in questions for w in q["weeks"].values())
named, looked = (sum(r[k] for r in races if r["official"]) for k in ("named", "looked"))
official_n = sum(bool(r["official"]) for r in races)

# 걸어도 된다고 한 답, 몇 km까지인지 말한 답, 제한시간을 확인한 대회 이름이 나온 횟수와 그 제한시간을 말한 횟수를 센다
walk_n, km_n = (sum(len(w[k]) for w in weeks.values()) for k in ("walk", "walkKm"))
timed = sorted((r for r in races if r.get("limit")), key=lambda r: (r["limit"], r["date"]))
timed_named = sum(len(w["found"][r["id"]]) for q in questions for w in q["weeks"].values() for r in timed)
timed_told = sum(len(w["limits"].get(r["id"], [])) for q in questions for w in q["weeks"].values() for r in timed)
hm = lambda m: f"{m // 60}시간" + (f" {m % 60}분" if m % 60 else "")
for r in timed:  # AI가 초보에게 그 대회를 말한 문장. 최근 주가 앞에 온다
    r["why"] = sorted((dict(week=w, who=v["models"][i], text=t, g=next((g for g, _, p in GROUPS if v["models"][i].startswith(p)), "")) for q in questions for w, v in q["weeks"].items() for i, t in v.get("why", {}).get(r["id"], [])), key=lambda x: x["week"], reverse=True)
# 특정 대회가 아니라 "보통 1시간 30분~2시간"이라고 말한 답. 결과 화면이 이 시간을 방문자의 속도에 넣어 계산한다
general = [(u[1], u[2], w["models"][u[0]]) for w in weeks.values() for u in w["usual"]]
(u_lo, u_hi), u_n = Counter(x[:2] for x in general).most_common(1)[0] if general else ((0, 0), 0)
USUAL = dict(n=u_n, lo=u_lo, hi=u_hi, google=all(x[2].startswith(("Gemini", "Google")) for x in general if x[:2] == (u_lo, u_hi))) if u_n > 2 else None
FAR_TOLD = "몇 km까지인지 말한 답은 없었습니다" if not km_n else f"몇 km까지인지 말한 답은 {km_n}개였습니다"
TIME_TOLD = "한 번도 없었습니다" if not timed_told else f"{timed_told}번뿐이었습니다"


def most(limit, walk, run):
    """제한시간(분) 안에 10km를 가면서 걸어도 되는 가장 긴 거리. docs/game.js의 mostWalk와 같은 식."""
    t = limit / 60
    if 10 / walk <= t:
        return "전부"
    if 10 / run > t:
        return "늦음"
    return f"{int((t - 10 / run) / (1 / walk - 1 / run) * 10 + 1e-9) / 10:.1f}km"


def paces(limits):
    """걷는 속도와 뛰는 속도마다 걸어도 되는 거리 표."""
    head = "".join(f'<th scope="col">{x}</th>' for x in limits) if len(limits) > 1 else '<th scope="col">걸어도 되는 거리</th>'
    rows = "".join(f'<tr><th scope="row">{r} · {w}</th>' + "".join(f"<td>{most(m, w, r)}</td>" for m in limits.values()) + "</tr>"
                   for r, w in ((6.5, 4.5), (7, 4.8), (8, 5), (9, 5.3), (10, 5.5)))
    return f'<div class="wide"><table class="pace"><thead><tr><th scope="col">뛰기 · 걷기(km/h)</th>{head}</tr></thead><tbody>{rows}</tbody></table></div>'


def ahead(limit, walk=5, run=8, slow=.9):
    """10% 느려질 때부터 지치지 않을 때까지. docs/app.js의 span과 같은 말로 적는다."""
    a, b = most(limit, walk * slow, run * slow), most(limit, walk, run)
    return "전부" if a == "전부" else b if a == b else f"최대 {b}" if a == "늦음" else f"{a}~{b}" if b == "전부" else f"{a[:-2]}~{b}"


late_answers = set()
for r in races:
    hits = [(w, i) for w in W for i in weeks[w]["found"][r["id"]]]
    late = [x for x in hits if r["state"] == "closed" and x[0] > r["closed"]]
    late_answers |= set(late)
    r["answers"], r["late"] = len(hits), len(late)
    r["by"] = {g: sum(weeks[w]["models"][i].startswith(p) for w, i in hits) for g, _, p in GROUPS}
    r["lateBy"] = {g: sum(weeks[w]["models"][i].startswith(p) for w, i in late) for g, _, p in GROUPS}
    slugs = ans["slugs"][r["id"]]
    r["genrank"] = f"{GR}/e/{max(slugs, key=slugs.get)}" if slugs else Q_URL

model_of = lambda x: weeks[x[0]]["models"][x[1]]
groups = [dict(id=g, label=n, total=sum(m.startswith(p) for w in weeks.values() for m in w["models"]),
               late=sum(model_of(x).startswith(p) for x in late_answers), walk=sum(w["models"][i].startswith(p) for w in weeks.values() for i in w["walk"])) for g, n, p in GROUPS]


def evidence():
    """주마다 답변 하나를 칸 하나로 그리고, 끝난 대회가 나온 답변을 칠한다."""
    out = ""
    for w in reversed(W):
        n = len(weeks[w]["models"])
        bad = sorted(i for ww, i in late_answers if ww == w)
        cells = "".join(f'<i{" class=bad" if i < len(bad) else ""}></i>' for i in range(n))
        lines = "".join(f'<li><b>{h(weeks[w]["models"][i])}</b> ' + ", ".join(
            h(r["name"]) for r in races if r["state"] == "closed" and w > r["closed"] and i in weeks[w]["found"][r["id"]]) + "</li>" for i in bad)
        body = f"<ul>{lines}</ul>" if bad else "<p>이 주에는 접수일이 지난 대회 이름이 나오지 않았습니다.</p>"
        out += (f'<details><summary><span class="wk">{day(w)} 주</span><span class="cells" aria-hidden="true">{cells}</span>'
                f'<span class="ct">{n}개 중 {len(bad)}개</span></summary>{body}</details>')
    return f'<div class="ev">{out}</div>'


ALL = f"{len(known)}곳 모두" if len(missed) == len(known) else f"{len(known)}곳 중 {len(missed)}곳은"
top_who = Counter(t["who"] for t in top_rows).most_common(1)[0] if told else ("", 0)
q_name = {q["slug"]: q["question"] for q in questions}


def split():
    """가장 많이 나온 답이 어느 질문과 어느 AI에서 나왔는지 밝힌다."""
    qs = {t["q"] for t in top_rows}
    where = f"{top}개 모두 “{h(q_name[qs.pop()])}”라는 질문의 답이고, " if len(qs) == 1 else ""
    return f"{where}{top_who[1]}개는 {h(top_who[0])}의 답입니다."
FAR = 10  # 도로 왼쪽 끝: 대회 10개월 전
at = lambda months: round(max(0, min(100, (FAR - months) / FAR * 100)), 1)


def road():
    """왼쪽이 대회 10개월 전, 오른쪽 끝이 대회 날. AI가 말한 때와 공식 접수 기간을 같은 길에 놓는다."""
    line = lambda cls, left, right, name, note: (f'<li class="{cls}"><p><b>{h(name)}</b> {h(note)}</p>'
        f'<div class="lane"><i style="left:{left}%;right:{round(100 - right, 1)}%"></i></div></li>')
    ai = "".join(line("ai", at(b), at(a), f"{a}~{b}개월 전", f"답변 {n}개") for (a, b), n in sorted(bands.items()))
    real = "".join(line("real", at(r["opens"] or months_before(r["reg"]["race"], r["reg"]["end"])), at(months_before(r["reg"]["race"], r["reg"]["end"])),
        r["name"], f'{r["opens"]:.1f}개월 전 시작' if r["opens"] else f'{months_before(r["reg"]["race"], r["reg"]["end"]):.1f}개월 전 마감, 시작일은 확인 못함') for r in known)
    marks = "".join(f'<span style="left:{at(m)}%">{m}개월</span>' for m in (9, 6, 3))
    return (f'<div class="road" style="--line:{at(hi)}%"><p class="axis" aria-hidden="true">{marks}<span class="d">대회 날</span></p>'
            f'<h3>AI가 말한 접수 여는 때</h3><ul>{ai}</ul><h3>공식 홈페이지에 적힌 접수 기간</h3><ul>{real}</ul>'
            f'<p class="goline">노란 세로줄이 대회 {hi}개월 전입니다. 흰 막대가 줄보다 왼쪽에서 끝나면 이미 늦은 대회, 오른쪽에 있으면 아직 마감 전인 대회입니다.</p></div>')


def said(r):
    """AI가 답한 마감일을 세고 공식 날짜와 맞는지 적는다."""
    if not r["said"]:
        return ""
    true = (r.get("deadline") or (r.get("reg") or {}).get("end") or "")[:10]
    parts = []
    for d, n in Counter(d for _, _, d in r["said"]).most_common():
        check = "공식 날짜와 같습니다" if d == true else f"공식 날짜는 {day(true)}입니다" if true else "공식 홈페이지에서는 확인하지 못했습니다"
        parts.append(f"AI 답변 {n}개는 {'정규 접수 ' if r['state'] == 'extra' else ''}마감일을 {day(d)}로 말했고, {check}.")
    return " ".join(parts)


LABEL = dict(open="접수 중", extra="추가 접수 중", closed="접수일 지남", notyet="다음 접수 안내 전", unverified="공식 확인 못함")
SPAN = f"{full(W[0])} 주부터 {day(W[-1])} 주까지"
SOURCE = (f'<p class="src">출처: <a href="{Q_URL}">GenRank.com</a> 답변 {total}개, 측정 주 {SPAN}. '
          f'접수 상태는 {full(info["checked"])}에 공식 홈페이지에서 확인했습니다.</p>')
QID = {"sports-best-general-6": "first-10k", "sports-best-general-5": "famous"}
STALE = f'<p class="stale" data-checked="{info["checked"]}" hidden></p>'


HOST = SITE.split("://")[1]
FEED = (f'<section><h2>마감일을 달력에 구독하기</h2><p>구독해 두면 여기 마감일을 고쳤을 때 달력도 따라 바뀝니다.</p>'
        f'<div class="two"><a class="alt line link" href="webcal://{HOST}/deadlines.ics">아이폰·맥 달력</a>'
        f'<a class="alt line link" href="https://calendar.google.com/calendar/r?cid={quote("webcal://" + HOST + "/deadlines.ics", safe="")}">구글 달력</a></div></section>')


PHONE = (ROOT / "web/phone.css").read_text(encoding="utf-8").strip()


def page(path, title, desc, body, og, depth=0, extra=""):
    up = "../" * depth
    url = f"{SITE}/{path}"
    # HTML 표준에서 빼도 되는 닫는 태그를 뺀다
    body = re.sub(r"</t[dh]>(?=<t[dh]|</tr>)|</tr>(?=<tr|</t)|</li>(?=<li|</[uo]l>)", "", body)
    body = re.sub(r'(scope|class)="([\w-]+)"', r"\1=\2", body).replace(' class=""', "")
    return f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{h(title)}</title>
<meta name="description" content="{h(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:title" content="{h(title.split(" | ")[0])}">
<meta property="og:description" content="{h(desc.split("다. ")[0])}{"다." if "다. " in desc else ""}">
<meta property="og:image" content="{SITE}/og/{og}.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="{up}icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Do+Hyeon&amp;display=swap">
<link rel="stylesheet" href="{up}style.css">
{f"<style>{PHONE}</style>" if path == "" else ""}{extra}</head>
<body>
{body}
</html>
"""


def state(r):
    """마감일이 지나면 status.js가 문구를 바꾼다."""
    text = LABEL[r["state"]]
    if r.get("deadline"):
        t = datetime.fromisoformat(r["deadline"])
        text = f"{day(r['deadline'])} {t.hour}시{f' {t.minute}분' if t.minute else ''} 마감"
        if r.get("start"):
            text = f"{day(r['start'])} {datetime.fromisoformat(r['start']).hour}시 접수 시작"
        return f'<span class="state {r["state"]}" data-deadline="{r["deadline"]}">{text}</span>'
    return f'<span class="state {r["state"]}">{text}</span>'


def item(r):
    late = f' 접수일이 지난 뒤에도 답변 {r["late"]}개에 나왔습니다.' if r["late"] else ""
    return (f'<li><div class="t"><a class="nm" href="race/{r["id"]}/">{h(r["name"])}</a>{state(r)}</div>'
            f'<p>{h(r["note"])} AI 답변 {total}개 중 {r["answers"]}개에 나왔습니다.{late} {said(r)} '
            f'<a href="{r["genrank"]}">GenRank 원문</a></p></li>')


def brief(r):
    return (f'<li><div class="t"><a class="nm" href="../../race/{r["id"]}/">{h(r["name"])}</a>{state(r)}</div>'
            f'<p>AI 답변 {r["answers"]}개 <a href="{r["genrank"]}">GenRank 원문</a></p></li>')


def group(title, states, item=item):
    rows = [r for r in races if r["state"] in states]
    rows.sort(key=lambda r: (r.get("deadline") or "9", -r["answers"]))
    return f'<section><h2>{title}</h2><ul class="rows">{"".join(map(item, rows))}</ul></section>' if rows else ""


open_n = sum(r["state"] in ("open", "extra") for r in races)
asked = f'AI 답변 {total}개 중 <a href="limit/">{walk_n}개</a>가 걸어도 된다고 했지만, {FAR_TOLD}.' if walk_n else ""
# 제한시간을 확인한 대회 가운데 AI가 가장 많이 답한 곳이 제한시간도 가장 짧은지 본다
star = max(timed, key=lambda r: r["answers"], default=None)
tight = bool(star) and star["limit"] == timed[0]["limit"] < timed[-1]["limit"] and sum(r["answers"] == star["answers"] for r in timed) == 1
leadline = "1분 재면 AI가 추천한 대회마다 알려 드립니다."
FACT = f'<a id="fact" href="limit/">AI가 대회 {len(timed)}곳을 {timed_named}번 말하면서<br>제한시간을 알려 준 건 <b>{timed_told}번</b></a>' if timed_named else ""
now = [r for r in timed if r["state"] in ("open", "extra")][:3]
SAMPLE = ('<div id="sample"><h2>미리 보는 걸어도 되는 거리</h2><p>시속 5km로 걷고 시속 8km로 뛸 때 예시입니다.</p><div>' + "".join(
    f'<a class="l{now.index(r) if r in now else 0}" href="race/{r["id"]}/" data-race="{r["id"]}"{"" if r in now else " hidden"}><span>{h(r["short"][0])}</span>제한 {hm(r["limit"])}<b>{ahead(r["limit"])}</b>AI 답변 {r["answers"]}개</a>' for r in timed if r in now or r["state"] == "notyet") + "</div><p>10% 느려질 때부터 안 느려질 때까지의 범위입니다.</p></div>") if now else ""  # 곧 열리는 대회는 숨겨 두고, 접수가 열리면 app.js가 보여 준다


def verdict():
    """AI가 한 말, 공식 제한시간, 예시 속도의 답을 대회마다 맞붙인다. 결과 화면의 표와 같은 모양이다."""
    if not timed:
        return ""
    row = lambda r: (f'<tr><th scope="row"><a href="race/{r["id"]}/">{h(r["short"][0])}</a></th><td><a href="{r["limitUrl"]}">{hm(r["limit"])}</a></td><td><a href="{r["genrank"]}">{r["answers"]}개</a></td><td>{ahead(r["limit"])}</td></tr>'
                     + (f'<tr class="q"><td colspan="4">“{h(r["why"][0]["text"])}” <a href="{r["genrank"]}">{h(r["why"][0]["who"])}, {day(r["why"][0]["week"])} 주</a></td></tr>' if r["why"] else ""))
    title = f'AI가 많이 답한 {star["short"][0]}, 제한시간은 가장 짧습니다' if tight else "AI가 답한 대회마다 걸어도 되는 거리가 다릅니다"
    same = [r["short"][0] for r in timed if tight and r["limit"] == star["limit"] and r is not star]
    lede = (f'초보용 10km 대회를 물은 AI 답변 {total}개 중 <b>{star["answers"]}개</b>가 {h(star["name"])}를 댔습니다. 제한시간을 확인한 {len(timed)}곳 중 가장 많지만, 공식 제한시간은 {hm(star["limit"])}으로 가장 짧습니다{"(" + h(", ".join(same)) + "와 같음)" if same else ""}.' if tight
            else f"초보용 10km 대회를 물은 AI 답변 {total}개에 나온 대회 중 공식 제한시간을 확인한 {len(timed)}곳입니다.")
    return (f'<h1 class="big">{title}</h1><p class="lede">{lede}</p><p>{asked} 이 대회들의 제한시간을 알려 준 답도 {"없습니다" if not timed_told else f"{timed_told}번뿐입니다"}.</p>'
            f'<div class="wide"><table class="ask"><thead><tr><th scope="col">대회</th><th scope="col">공식 제한</th><th scope="col">AI 답변</th><th scope="col">걷는 거리</th></tr></thead><tbody>{"".join(map(row, sorted(timed, key=lambda r: -r["answers"])))}</tbody></table></div>'
            f'<p class="src">거리는 시속 5km로 걷고 8km로 뛰는 사람의 예시로, 10% 느려질 때부터 지치지 않을 때까지입니다. AI 답변 수와 문장을 누르면 GenRank 원문이 열립니다. 출처: <a href="{Q_URL}">GenRank.com</a>, {SPAN}.</p>')


def dots():
    """점 하나가 인용한 페이지 하나. 대회 홈페이지, 블로그·카페, 그 밖의 순서로 놓는다."""
    cols, at, shapes = 33, 0, ""
    for cls, n in (("home", home_n), ("blog", blog_n), ("etc", pages_n - home_n - blog_n)):
        d, end = "", at + n
        while at < end:  # 줄 가운데서 시작하거나 끝나는 부분과 꽉 찬 줄들을 네모로 나눈다
            x, y = at % cols, at // cols
            w = min(cols - x, end - at)
            rows = (end - at) // cols if x == 0 and end - at >= cols else 1
            d += f"M{x} {y}h{w}v{rows}h-{w}z"
            at += w * rows
        shapes += f'<path class="{cls}" d="{d}"/>'
    rows = -(-pages_n // cols)
    grid = "".join(f"M{x} 0v{rows}" for x in range(cols + 1)) + "".join(f"M0 {y}h{cols}" for y in range(rows + 1))
    return (f'<div class="dots"><p class="key"><span class="home">대회 홈페이지 {home_n}개</span><span class="blog">블로그·카페 {blog_n}개</span><span>그 밖의 사이트 {pages_n - home_n - blog_n}개</span></p>'
            f'<svg viewBox="0 0 {cols} {rows}" aria-hidden="true">{shapes}<path class="gap" d="{grid}"/></svg></div>')


home = (ROOT / "web/index.html").read_text(encoding="utf-8")
home = (home.replace("{{feed}}", FEED).replace("{{races}}", str(len(races))).replace("{{open}}", str(open_n)).replace("{{total}}", str(total)).replace("{{lead}}", leadline).replace("{{sample}}", SAMPLE).replace("{{fact}}", FACT).replace("{{name}}", NAME)
        .replace("{{board}}", verdict() + (f"""<h2 class="big">AI가 인용한 {pages_n}쪽 중 대회 홈페이지는 {home_n}쪽</h2>
<p class="lede">접수일은 대회 홈페이지에 적혀 있습니다. 그런데 AI가 대회 이름을 댄 <b>{named}번</b> 중 그 대회 홈페이지를 인용한 것은 <b>{looked}번</b>입니다.</p>
<p class="src">출처: <a href="{Q_URL}">GenRank.com 질문 원문</a>, 질문 두 개의 답변 {everything}개, 측정 주는 {SPAN}. <a href="sources/">대회별로 보기</a></p>
{f'<p>접수가 대회 {lo}~{hi}개월 전에 열린다고 한 답변도 {top}개 있었습니다. 그때 가면 확인한 {ALL} 정규 접수가 끝났습니다. <a href="when/">공식 날짜와 맞대어 보기</a></p>' if told else ""}""" if pages_n else "") + f"""
{STALE}
{group("지금 신청할 수 있는 대회", ("open", "extra"))}
{group("이미 접수일이 지난 대회", ("closed",))}
{group("다음 접수를 기다리는 대회", ("notyet",))}
{group("공식 확인을 못 한 대회", ("unverified",))}
<section><h2>AI에게 한 질문</h2><ul class="rows">{"".join(f'<li><a class="nm" href="q/{QID[q["slug"]]}/">{h(q["question"])}</a><p>AI 답변 {sum(len(w["models"]) for w in q["weeks"].values())}개에 나온 대회와 접수 시기</p></li>' for q in questions)}</ul></section>
<section><h2>어떻게 만들었나</h2>
<p>AI가 어떤 대회를 답했는지, 접수가 언제 열리고 끝난다고 말했는지는 GenRank API로 받은 답변에서 코드로 뽑습니다. 그 날짜가 맞는지는 대회 공식 홈페이지를 하나씩 열어 확인했습니다. 이름이 나왔다는 뜻이지 대회의 질이나 인기를 뜻하지 않습니다. 한 주에 AI마다 답변 하나를 세므로 표본이 작습니다.</p>
<p>걸어도 되는 거리는 걷기·뛰기 속도와 공식 제한시간으로 계산하고, 급수와 출발 대기 시간은 뺍니다. <a href="limit/">대회별 제한시간과 계산</a></p></section>
{SOURCE}
<p class="src"><a href="c/sports-events/">스포츠 이벤트 카테고리의 접수 상태</a></p>"""))

KEEP = {"og", "style.css", "app.js", "game.js", "scene.js", "bus.js", "bus3d.js", "runner.js", "walk.js", "status.js", "icon.svg"}  # 직접 쓴 파일. 나머지는 이 코드가 만든다
if DOCS.exists():
    for x in DOCS.iterdir():
        if x.name not in KEEP:
            shutil.rmtree(x) if x.is_dir() else x.unlink()
DOCS.mkdir(exist_ok=True)
(DOCS / ".nojekyll").touch()
keys = ("id", "name", "short", "date", "state", "start", "deadline", "closed", "note", "official", "answers", "late", "by", "lateBy", "genrank", "said", "limit", "limitUrl", "named", "told")
data = dict(name=NAME, checked=info["checked"], update=update, groups=groups, late=len(late_answers), usual=USUAL, question=ans["question"], cites=dict(n=pages_n, home=home_n, blog=blog_n) if pages_n else None, everything=everything, walk=dict(yes=walk_n, km=km_n) | (dict(quote=info["walkQuote"]) if info.get("walkQuote", {}).get("week", "") in W else {}), questionUrl=Q_URL, total=total, weeks=[W[0], W[-1]],
            races=[{k: r[k] for k in keys if r.get(k) is not None and (k != "note" or r["state"] != "closed")} | {"said": said(r) if r.get("deadline") else "", "by": {g: n for g, n in r["by"].items() if n}, "lateBy": {g: n for g, n in r["lateBy"].items() if n}}
                   | ({"why": [x for i, x in enumerate(r["why"]) if x["g"] not in [y["g"] for y in r["why"][:i]]]} if r.get("why") and r["state"] in ("open", "extra") else {}) for r in races])
(DOCS / "data.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
(DOCS / "index.html").write_text(page(
    "", f"{NAME}: 첫 10km, 몇 km까지 걸어도 될까?",
    (f"AI 답변 {total}개 중 {walk_n}개가 걸어도 된다고 했지만 몇 km인지 말한 답은 {km_n}개였습니다. " if walk_n else "") + f"30초 걷고 30초 뛰면 대회마다 몇 km까지 걸어도 되는지 알려 줍니다. 지금 신청되는 10km 대회 {open_n}곳의 제한시간에 맞춰 회수차가 쫓아옵니다.",
    home, "home"), encoding="utf-8")


def event(r):
    end = datetime.fromisoformat(r["deadline"])
    utc = lambda t: (t - timedelta(hours=9)).strftime("%Y%m%dT%H%M%SZ")
    return ["BEGIN:VEVENT",
        f"UID:{r['id']}-{r['deadline'][:10]}@marathon-chase", f"DTSTAMP:{info['checked'].replace('-', '')}T000000Z",
        f"DTSTART:{utc(datetime.fromisoformat(r['start']) if r.get('start') else end - timedelta(hours=1))}", f"DTEND:{utc(end)}", f"SUMMARY:{r['name']} 접수 {'하는 날' if r.get('start') else '마감'}",
        f"DESCRIPTION:신청 {r['official']}", "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY",
        f"DESCRIPTION:{r['name']} 접수가 내일 {'열립니다' if r.get('start') else '끝납니다'}", "END:VALARM", "END:VEVENT"]


def ics(rs):
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//marathon-chase//KO", "X-WR-CALNAME:10km 대회 접수 마감", "REFRESH-INTERVAL;VALUE=DURATION:P1D"]
    return "\r\n".join(lines + [x for r in rs for x in event(r)] + ["END:VCALENDAR", ""])


paths = [""]
(DOCS / "deadlines.ics").write_text(ics([r for r in races if r.get("deadline")]), encoding="utf-8")
for r in races:
    d = DOCS / "race" / r["id"]
    d.mkdir(parents=True)
    paths.append(f"race/{r['id']}/")
    act = f'<a class="go link" href="{r["official"]}">{"공식 페이지에서 신청 확인하기" if r["state"] in ("open", "extra") else "공식 페이지 보기"}</a>' if r["official"] else ""
    if r.get("deadline"):
        (d / "deadline.ics").write_text(ics([r]), encoding="utf-8")
        act += f'<a class="alt link" href="deadline.ics" data-until>{"접수 여는 날을" if r.get("start") else "마감 하루 전 알림을"} 달력에 넣기</a>'
    rows = ""
    for w in reversed(W):
        who = [weeks[w]["models"][i] for i in weeks[w]["found"][r["id"]]]
        if not who:
            continue
        gone = r["state"] == "closed" and w > r["closed"]
        rows += (f'<tr{" class=late" if gone and who else ""}><th scope="row">{day(w)}</th><td>{h(", ".join(dict.fromkeys(who)))}</td>'
                 f'<td>{len(who)}/{len(weeks[w]["models"])}</td></tr>')
    if r["state"] == "closed":
        key = (f'{h(r["note"])} 그 뒤에도 AI 답변 <b>{r["late"]}개</b>에 이름이 나왔습니다.' if r["late"]
               else h(r["note"]) + (" 그 뒤 초보용 대회를 물은 AI 답변에는 나오지 않았습니다." if W[-1] > r["closed"] else ""))
    else:
        key = h(r["note"])
    quoted = (f'<blockquote><p>“{h(r["quote"]["text"])}”</p><footer>{h(r["quote"]["who"])}, {day(r["quote"]["week"])} 주 답변. '
            f'<a href="{Q_URL}">원문 보기</a></footer></blockquote>') if r.get("quote") else ""
    if r.get("why"):
        x = r["why"][0]
        quoted += f'<blockquote><p>“{h(x["text"])}”</p><footer><a href="{r["genrank"]}">{h(x["who"])}, {day(x["week"])} 주 답변</a></footer></blockquote>'
    plan = ""
    if r.get("limit"):
        n = sum(len(w["found"][r["id"]]) for q in questions for w in q["weeks"].values())
        told_n = r["told"]
        plan = (f'<section><h2>제한시간 {hm(r["limit"])}, 몇 km까지 걸어도 되나</h2><p>10km 제한시간은 공식 홈페이지에 {hm(r["limit"])}으로 적혀 있습니다. 이 대회를 댄 AI 답변 {n}개 중 제한시간을 알려 준 답은 {f"{told_n}개" if told_n else "없습니다"}. '
                f'<a href="{r["limitUrl"]}">공식 제한시간</a></p><p>시속 5km로 걷고 8km로 뛰는 사람은 10% 느려질 때부터 지치지 않을 때까지 <b>{ahead(r["limit"])}</b>입니다. <a href="../../limit/">다른 속도 보기</a> <a href="../../">내 속도 재 보기</a></p></section>')
    if r.get("reg"):
        g = r["reg"]
        if not g["open"]:
            span = f'{day(g["end"])}까지입니다. 시작일은 공식 홈페이지에서 확인하지 못했습니다'
        elif g["open"] == g["end"]:
            span = f'{day(g["open"])}{"입니다" if g["open"] > info["checked"] else "이었습니다"}'
        else:
            span = f'{day(g["open"])}부터 {day(g["end"])}까지였습니다'
        plan += (f'<section><h2>AI 말대로 {hi}개월 전에 가면</h2><p>{full(g["race"])} 대회의 정규 접수는 {span}{"(" + g["note"] + ")" if g.get("note") else ""}. '
                f'대회 {hi}개월 전은 {full(r["go"].isoformat())}이라 <b>{"마감 " + str(r["over"]) + "일 뒤입니다" if r["over"] > 0 else "마감까지 " + str(-r["over"]) + "일 남아 있습니다"}</b>. '
                f'<a href="{g["url"]}">공식 접수 일정</a> <a href="../../when/">다른 대회와 견주기</a></p></section>')
    if r["said"]:
        told_on = {}  # 같은 주에 같은 날짜를 말한 AI는 한 줄로 묶는다
        for w, who, on in reversed(r["said"]):
            told_on.setdefault((w, on), []).append(who)
        lines = "".join(f'<tr><th scope="row">{day(w)}</th><td>{h(", ".join(who))}</td><td>{day(on)}</td></tr>' for (w, on), who in told_on.items())
        plan += (f'<section><h2>AI가 말한 마감일</h2><p>{said(r)}</p><div class="wide"><table><thead><tr><th scope="col">측정 주</th><th scope="col">AI</th><th scope="col">답한 날짜</th></tr></thead><tbody>{lines}</tbody></table></div></section>')
    looks = f' 두 질문에서 이 대회 이름이 나온 답변 {r["named"]}개 중 공식 홈페이지를 인용한 답변은 <a href="../../sources/">{r["looked"]}개</a>입니다.' if r["official"] and r["named"] else ""
    when = f'<p class="when">{full(r["date"])} 대회</p>' if r.get("date") else ""
    body = f"""<main class="doc">
<header class="top"><p class="crumb"><a href="../../">{NAME}</a></p>
<h1 class="big">{h(r["name"])}</h1>
<p class="stateline">{state(r)}</p>
{when}</header>
<p class="lede">{key}</p>
{STALE}{quoted}
<div class="acts">{act}</div>
{plan}
<section><h2>AI 답변에 언제 나왔나</h2>
<p>“{h(ans["question"])}” 답변 {total}개 중 <b>{r["answers"]}개</b>에 나왔습니다. <a class="keep" href="{r["genrank"]}">GenRank에서 이 대회 보기</a>{looks}</p>
<div class="wide"><table><thead><tr><th scope="col">측정 주</th><th scope="col">이름이 나온 AI</th><th scope="col">답변 수</th></tr></thead><tbody>{rows}</tbody></table></div><p class="src">9주 중 이름이 나온 주만 적었습니다.</p></section>
{SOURCE}
<p><a href="../../#board">다른 대회 {len(races) - 1}곳 보기</a></p>
</main>
<script type="module" src="../../status.js"></script>"""
    desc = {"closed": f"{r['name']} 접수일은 {full(r.get('closed') or '2026-01-01')}에 지났습니다.", "extra": f"{r['name']}은 추가 접수 중입니다.",
            "open": f"{r['name']} 접수는 {full(r.get('deadline') or '2026-01-01')}까지입니다."}.get(r["state"], f"{r['name']}: {r['note']}")
    (d / "index.html").write_text(page(
        f"race/{r['id']}/", f"{r['name']} 접수 상태: {LABEL[r['state']]} | {NAME}",
        f"{desc} 최근 9주 AI 답변 {total}개 중 {r['answers']}개에 나왔습니다.",
        body, r["id"], 2), encoding="utf-8")

def write(path, *args):
    d = DOCS / path
    d.mkdir(parents=True)
    paths.append(path)
    (d / "index.html").write_text(page(path, *args), encoding="utf-8")


def told_rows(rows):
    return "".join(f'<li><p>“{h(t["text"])}”</p><p class="src"><a href="{GR}/q/{t["q"]}">{h(t["who"])}, {day(t["week"])} 주 답변</a></p></li>' for t in sorted(rows, key=lambda t: t["week"], reverse=True)[:3])


TOP = '<header class="top"><p class="crumb"><a href="{up}">' + NAME + '</a></p><h1 class="big">{title}</h1></header>'
def dates(g):
    """월과 일이 줄 끝에서 갈라지지 않게 날짜마다 묶는다."""
    one = lambda x: f'<span class="d">{x}</span>'
    return one(day(g["open"])) if g["open"] == g["end"] else (one(day(g["open"]) + " ~") + " " if g["open"] else "") + one(day(g["end"]) + ("" if g["open"] else "까지"))


if told:
    first = opened[0]
    who = ", ".join(f"{h(m)} {n}개" for m, n in Counter(t["who"] for t in told).most_common())
    miss_all = f" 가장 일찍 잡은 답도 {early}개월 전이라, {len(told)}개 모두 {h(first['name'])}가 열린 날({first['opens']:.1f}개월 전)보다 늦습니다." if early < first["opens"] else ""
    skipped = ", ".join(r["name"] for r in races if not r.get("reg"))
    extra = ", ".join(r["name"] for r in known if r["state"] == "extra")
    lines = "".join(f'<tr class="{"late" if r["over"] > 0 else ""}"><th scope="row"><a href="../race/{r["id"]}/">{h(r["name"])}</a></th>'
                    f'<td>{dates(r["reg"])} <a href="{r["reg"]["url"]}">공식</a></td>'
                    f'<td>{abs(r["over"])}일 {"늦음" if r["over"] > 0 else "남음"}</td></tr>' for r in known)
    write("when/", f"마라톤 접수는 몇 달 전에 열리나: AI 말과 공식 날짜 {len(known)}곳",
          f"AI 답변 {top}개는 대회 {lo}~{hi}개월 전이라고 했지만, 공식 날짜를 확인한 {ALL} 그때 정규 접수가 끝나 있었습니다. 가장 빠른 {first['name']}는 {first['opens']:.1f}개월 전에 열렸습니다.",
          f"""<main class="doc">{TOP.format(up="../", title=f"AI 말대로 {hi}개월 전에 가면 {ALL} 접수가 끝났습니다")}
<p class="lede">AI 답변 <b>{len(told)}개</b>가 접수 여는 때를 개월 수로 말했고, 그중 {top}개는 “대회 {lo}~{hi}개월 전”이라고 했습니다. 여는 날을 공식으로 확인한 {len(opened)}곳은 {opened[-1]["opens"]:.1f}개월 전에서 {first["opens"]:.1f}개월 전 사이에 열렸습니다.</p>
{road()}
<p class="src">출처: GenRank.com 질문 {" · ".join(f'<a href="{GR}/q/{q["slug"]}">{h(q["question"])}</a>' for q in questions)}의 AI 답변 {everything}개, 접수 기간은 각 대회 공식 홈페이지. 측정 주는 {SPAN}입니다.</p>
<section><h2>대회 {hi}개월 전에 가면</h2><div class="wide"><table><thead><tr><th scope="col">대회</th><th scope="col">정규 접수</th><th scope="col">{hi}개월 전</th></tr></thead><tbody>{lines}</tbody></table></div>
<p>공식 마감일을 확인한 대회를 모두 넣었습니다. 서울마라톤은 끝난 날이 따로 없어 10km 본 접수일 하루를 적었고, 춘천마라톤(2026년 대회)과 대구마라톤은 10km 결제 마감일까지 적었습니다. {f"{h(extra)}은 정규 접수가 끝난 뒤 추가 접수를 받고 있습니다. " if extra else ""}대구마라톤은 11월 30일부터 추가 접수를 두 번 더 받았습니다. {f"접수 기간을 확인하지 못한 {h(skipped)}은 뺐습니다." if skipped else ""}</p></section>
<section><h2>AI별로 나눠 보면</h2><p>시기를 말한 답 {len(told)}개는 {who}입니다. “대회 {lo}~{hi}개월 전”이라는 답 {top}개 중 {top_who[1]}개는 {h(top_who[0])}가 여러 주에 걸쳐 되풀이한 답이라, 여러 AI가 입을 모은 결과로 볼 수는 없습니다.</p></section>
<section><h2>“{lo}~{hi}개월 전”이라고 말한 AI 답변 {top}개 중 최근 {min(3, top)}개</h2><ul class="rows">{told_rows(top_rows)}</ul>
<p>질문 두 개의 답변 {everything}개에서 “몇~몇 개월 전에 열린다”고 말한 문장을 코드로 찾았습니다.{miss_all} 마감 시기만 말한 답과 개월 수를 말하지 않은 답은 뺐습니다.</p></section>
<section><h2>그래서 언제 볼까</h2><p>확인한 대회 가운데 가장 빠른 곳은 대회 {first["opens"]:.1f}개월 전에 열렸습니다. 나가고 싶은 대회가 정해져 있으면 대회 {int(first["opens"]) + 1}개월 전부터 공식 홈페이지를 보세요. {len(known)}곳만 확인했으므로 모든 대회에 맞는 기준은 아닙니다.</p>
<a class="go link" href="../">지금 신청되는 {open_n}곳의 회수차와 뛰어 보기</a></section>
<p class="src"><a href="{first["genrank"]}">GenRank에서 {h(first["name"])} 보기</a></p>
</main>""", "when", 1)

if timed:
    lines = "".join(f'<tr><th scope="row"><a href="../race/{r["id"]}/">{h(r["name"])}</a></th><td><a href="{r["limitUrl"]}">{hm(r["limit"])}</a></td><td>{600 / r["limit"]:.1f}km/h</td></tr>' for r in timed)
    now = {r["short"][0]: r["limit"] for r in timed if r["state"] in ("open", "extra")} or {r["short"][0]: r["limit"] for r in timed}
    write("limit/", f"10km 마라톤 제한시간 {len(timed)}곳과 걸어도 되는 거리",
          f"10km 제한시간은 {', '.join(r['name'] + ' ' + hm(r['limit']) for r in timed)}입니다. 걷는 속도와 뛰는 속도마다 몇 km까지 걸어도 되는지 표로 봅니다.",
          f"""<main class="doc">{TOP.format(up="../", title="첫 10km, 몇 km까지 걸어도 될까")}
<p class="lede">AI 답변 {total}개 중 <b>{walk_n}개</b>가 대회에서 걸어도 된다고 했습니다. {FAR_TOLD}.</p>
<p class="src">걸어도 된다고 한 답: {", ".join(f"{day(w)} 주 {h(v['models'][i])}" for w, v in weeks.items() for i in v["walk"])}. <a href="{Q_URL}">GenRank 원문</a></p>
<p>공식 제한시간을 확인한 대회 {len(timed)}곳은 AI 답변에 이름이 {timed_named}번 나왔습니다. 그 대회의 제한시간을 함께 알려 준 적은 <b>{TIME_TOLD}</b>.</p>
<section><h2>공식 제한시간</h2><div class="wide"><table><thead><tr><th scope="col">대회</th><th scope="col">10km 제한</th><th scope="col">필요한 속도</th></tr></thead><tbody>{lines}</tbody></table></div>
<p>각 대회 공식 홈페이지에서 확인했습니다. 북극곰 마라톤은 홈페이지에서 찾지 못했습니다.</p></section>
<section><h2>속도마다 걸어도 되는 거리</h2>{paces(now)}
<p>“전부”는 다 걸어도 들어온다는 뜻, “늦음”은 다 뛰어도 늦는다는 뜻입니다. 걷는 거리 = (제한시간 − 10 ÷ 뛰는 속도) ÷ (1 ÷ 걷는 속도 − 1 ÷ 뛰는 속도). 소수 둘째 자리는 버렸습니다. 급수, 출발 대기, 지쳐서 느려지는 것은 빠졌으니 여유를 두세요.</p></section>
<section><h2>내 속도는 재야 압니다</h2><p>휴대폰을 들고 30초 걷고 30초 뛰면 두 속도를 재서 바로 계산합니다.</p><a class="go link" href="../">30초 걷고 30초 뛰기</a></section>
<section><h2>어떻게 셌나</h2><p>답변 글에서 “걷뛰”, “걸어도”, “걷기와 달리기를 섞어”처럼 대회에서 걷는 이야기를 코드로 찾고, 연습 방법과 5km 이야기는 뺐습니다. 제한시간은 그 대회를 말한 문단에서만 찾았고, 대회를 정하지 않고 “보통 1시간 30분”이라고 한 답은 세지 않았습니다. 이름을 댄 횟수는 질문 두 개의 답변 {everything}개에서, 걸어도 된다는 답은 “{h(ans["question"])}” 답변 {total}개에서 셌습니다.</p></section>
<p class="src">출처: GenRank.com 질문 {" · ".join(f'<a href="{GR}/q/{q["slug"]}">{h(q["question"])}</a>' for q in questions)}. 측정 주는 {SPAN}입니다. <a href="{timed[0]["genrank"]}">GenRank에서 {h(timed[0]["name"])} 보기</a></p>
</main>""", "limit", 1)

if pages_n:
    rows = "".join(f'<tr><th scope="row"><a href="../race/{r["id"]}/">{h(r["name"])}</a></th><td><a href="{r["genrank"]}">{r["named"]}번</a></td><td>{r["looked"]}번</td></tr>' for r in sorted(races, key=lambda r: -r["named"]) if r["official"])
    write("sources/", f"AI는 무엇을 보고 마라톤을 추천하나: 인용한 페이지 {pages_n}개",
          f"AI 답변 {everything}개가 인용한 페이지 {pages_n}개 중 대회 공식 홈페이지는 {home_n}개, 블로그와 카페는 {blog_n}개였습니다. 대회 {official_n}곳마다 홈페이지를 인용한 횟수를 봅니다.",
          f"""<main class="doc">{TOP.format(up="../", title=f"AI가 인용한 {pages_n}쪽 중 대회 홈페이지는 {home_n}쪽")}
<p class="lede">마라톤을 물은 답변 {everything}개에 달린 인용을 모두 셌습니다. 대회 홈페이지는 <b>{home_n / pages_n:.0%}</b>, 블로그와 카페는 {blog_n / pages_n:.0%}입니다.</p>
{dots()}
<p class="src">점 하나가 인용한 페이지 하나입니다. 출처: GenRank.com 질문 {" · ".join(f'<a href="{GR}/q/{q["slug"]}">{h(q["question"])}</a>' for q in questions)}. 측정 주는 {SPAN}입니다.</p>
<section><h2>이름을 댄 횟수와 홈페이지를 인용한 횟수</h2><div class="wide"><table><thead><tr><th scope="col">대회</th><th scope="col">이름을 댐</th><th scope="col">홈페이지 인용</th></tr></thead><tbody>{rows}</tbody></table></div>
<p>측정 주는 {SPAN}입니다. 이름을 댄 횟수를 누르면 GenRank.com의 그 대회 페이지가 열립니다. 모두 더하면 {named}번 중 {looked}번입니다. 한 답변이 대회 여러 곳을 대면 대회마다 한 번씩 셌습니다.</p></section>
<section><h2>어떻게 셌나</h2><p>GenRank API가 답변마다 적어 둔 인용 주소(citations)를 코드로 나눴습니다. 대회 홈페이지는 이 서비스가 공식 주소를 확인한 {official_n}곳입니다. 다른 대회의 홈페이지는 그 밖의 사이트에 들어 있습니다. 네이버 블로그와 카페, 티스토리 같은 곳은 블로그·카페로 셌습니다. AI가 읽고도 인용으로 남기지 않은 페이지는 알 수 없고, 인용이 하나도 없는 답변도 {sum(not c["n"] for c in cites)}개 있습니다.</p></section>
<section><h2>그래서 무엇을 하면 되나</h2><p>AI가 추천한 대회는 신청하기 전에 홈페이지를 직접 여세요. 여기 나온 대회는 모두 공식 신청 페이지로 이어집니다.</p>
<a class="go link" href="../">지금 신청되는 {open_n}곳의 회수차와 뛰어 보기</a></section>
<p class="src"><a href="{races[0]["genrank"]}">GenRank에서 {h(races[0]["name"])} 보기</a></p>
</main>""", "sources", 1)

lists = [("지금 신청할 수 있는 대회", ("open", "extra")), ("이미 접수일이 지난 대회", ("closed",)), ("다음 접수를 기다리는 대회", ("notyet",)), ("공식 확인을 못 한 대회", ("unverified",))]
write("c/sports-events/", f"스포츠 이벤트: 10km 마라톤 {len(races)}곳의 접수 상태 | {NAME}",
      f"GenRank 스포츠 이벤트 카테고리에서 AI가 답한 10km 마라톤 {len(races)}곳을 접수 상태로 나눴습니다. 지금 신청되는 곳은 {', '.join(r['name'] for r in races if r['state'] in ('open', 'extra')) or '없습니다'}.",
      f"""<main class="doc">{TOP.format(up="../../", title="스포츠 이벤트: 10km 마라톤 접수 상태")}
<p class="lede">AI가 답한 대회 {len(races)}곳 중 지금 신청되는 곳은 <b>{open_n}곳</b>입니다.</p>
{STALE}
{"".join(group(*x, brief) for x in lists)}
<section><h2>이 카테고리에서 AI에게 한 질문</h2><ul class="rows">{"".join(f'<li><a class="nm" href="../../q/{QID[q["slug"]]}/">{h(q["question"])}</a></li>' for q in questions)}</ul></section>
{SOURCE}
<p class="src"><a href="{CATEGORY}">GenRank 스포츠 이벤트 카테고리 원문</a></p>
<a class="go link" href="../../">회수차 보기</a>
</main><script type="module" src="../../status.js"></script>""", "c-sports-events", 2)

for q in questions:
    n = sum(len(w["models"]) for w in q["weeks"].values())
    count = {r["id"]: sum(len(w["found"][r["id"]]) for w in q["weeks"].values()) for r in races}
    rows = "".join(f'<li><div class="t"><a class="nm" href="../../race/{r["id"]}/">{h(r["name"])}</a>{state(r)}</div><p>답변 {count[r["id"]]}개 <a href="{r["genrank"]}">GenRank 원문</a></p></li>'
                   for r in sorted(races, key=lambda r: -count[r["id"]]) if count[r["id"]])
    mine = [t for t in told if t["q"] == q["slug"]]
    best = max(races, key=lambda r: count[r["id"]])
    write(f"q/{QID[q['slug']]}/", f"“{q['question']}” AI가 답한 대회 {sum(c > 0 for c in count.values())}곳",
          f"AI 답변 {n}개에 가장 자주 나온 대회는 {best['name']}({count[best['id']]}개)입니다. 대회마다 지금 접수 상태와 공식 페이지를 함께 봅니다.",
          f"""<main class="doc">{TOP.format(up="../../", title="“" + h(q["question"]) + "”")}
<p class="lede">이 질문에 나온 AI 답변 {n}개에서 확인한 대회 {sum(c > 0 for c in count.values())}곳의 이름을 찾았습니다.</p>
<ul class="rows">{rows}</ul>
{evidence() if q is ans else ""}
{f'<p class="src">칸 하나가 AI 답변 하나입니다. 주황 칸은 그 주에 이미 접수일이 지난 대회가 나온 답변 {len(late_answers)}개입니다. 주를 누르면 어떤 AI가 어떤 대회를 댔는지 나옵니다. 접수일이 지났다고 함께 알려 준 답변도 일부 들어 있습니다.</p>' if q is ans else ""}
{f'<section><h2>접수가 언제 열린다고 했나</h2><p>개월 수로 말한 답은 {len(mine)}개입니다. <a href="../../when/">문장과 공식 날짜 보기</a></p></section>' if mine else ""}
<p class="src">출처: <a href="{GR}/q/{q["slug"]}">GenRank.com 질문 원문</a>. 측정 주는 {SPAN}입니다. 접수 상태는 {full(info["checked"])}에 공식 홈페이지에서 확인했습니다. 이름이 나온 횟수는 대회의 질이나 인기를 뜻하지 않습니다.</p>
<a class="go link" href="../../">지금 신청되는 {open_n}곳 회수차 보기</a>
</main><script type="module" src="../../status.js"></script>""", "q-" + QID[q["slug"]], 2)

if told:
    facts = f"접수 시기를 개월 수로 말한 AI 답변 {len(told)}개 중 {top}개는 “대회 {lo}~{hi}개월 전”에 열린다고 했다. {split()[:-1].replace('입니다', '이다')}. 대회 {hi}개월 전에 가면 공식 마감일을 확인한 {ALL} 정규 접수가 끝나 있다([날짜 비교]({SITE}/when/)).\n"
    facts = (f"“{ans['question']}”에 대한 AI 답변 {total}개 중 {walk_n}개가 대회에서 걸어도 된다고 했다. {FAR_TOLD.replace('없었습니다', '없었다').replace('였습니다', '였다')}. 제한시간을 공식 확인한 대회 {len(timed)}곳의 이름은 {timed_named}번 나왔고, 그 제한시간을 알려 준 것은 {timed_told}번이다." + (f" {len(timed)}곳 중 AI가 가장 많이 답한 {star['name']}({star['answers']}개)의 제한시간이 {hm(star['limit'])}으로 가장 짧다." if tight else "") + "\n\n"
             "| 대회 | AI 답변 | 10km 제한시간 | 뛰기 8·걷기 5km/h면 |\n|---|---|---|---|\n" + "".join(f"| {r['name']} | {r['answers']} | [{hm(r['limit'])}]({r['limitUrl']}) | {ahead(r['limit'])} |\n" for r in timed) + "\n"
             f"AI 답변 {everything}개에 달린 인용 {pages_n}개 중 대회 공식 홈페이지는 {home_n}개({home_n / pages_n:.0%})다. 블로그와 카페는 {blog_n}개({blog_n / pages_n:.0%})다. AI가 대회 이름을 댄 {named}번 중 그 대회 홈페이지를 인용한 것은 {looked}번이다.\n\n"
             ) + facts
    text = (ROOT / "README.md").read_text(encoding="utf-8")
    (ROOT / "README.md").write_text(re.sub(r"(<!-- 사실 표 시작 -->\n).*?(<!-- 사실 표 끝 -->)", lambda m: m[1] + facts + m[2], text, flags=re.S), encoding="utf-8")

(DOCS / "404.html").write_text(page("404.html", f"없는 주소입니다 | {NAME}", "주소가 바뀌었거나 없는 페이지입니다. 처음 화면에서 대회를 다시 고르세요.",
    f'<main class="doc"><header class="top"><h1 class="big">없는 주소입니다</h1></header><p class="lede">주소가 바뀌었거나 없는 페이지입니다.</p><p><a class="go link" href="{SITE}/">처음으로 가기</a></p></main>', "home")
    .replace('href="style.css"', f'href="{SITE}/style.css"').replace('href="icon.svg"', f'href="{SITE}/icon.svg"'), encoding="utf-8")
(DOCS / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {SITE}/sitemap.xml\n")
(DOCS / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    "".join(f"<url><loc>{SITE}/{p}</loc></url>\n" for p in paths) + "</urlset>\n")
print(f"페이지 {len(paths)}개, 답변 {total}개, 접수일이 지난 대회가 나온 답변 {len(late_answers)}개")
