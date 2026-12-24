"""data/*.json과 web/을 읽어 docs/에 정적 사이트를 만든다. 사용: python3 tools/build.py"""
import json
import shutil
from datetime import date, datetime, timedelta
from html import escape as h
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
DOCS, SITE = ROOT / "docs", "https://minjaelee-s2s.github.io/marathon-chase"
GR = "https://www.genrank.com/ko-kr"
info = json.loads((ROOT / "data/races.json").read_text(encoding="utf-8"))
ans = json.loads((ROOT / "data/answers.json").read_text(encoding="utf-8"))
update = json.loads((ROOT / "data/update.json").read_text(encoding="utf-8"))
races, weeks = info["races"], ans["weeks"]
# 방문자가 고르는 AI. GenRank가 잰 모델을 서비스별로 묶는다
GROUPS = [("claude", "Claude", ("Claude",)), ("gpt", "GPT", ("GPT",)), ("gemini", "Gemini", ("Gemini",)),
          ("google", "구글 검색", ("Google AI",)), ("naver", "네이버", ("Naver",))]
W = list(weeks)
total = sum(len(w["models"]) for w in weeks.values())
Q_URL = f"{GR}/q/{ans['slug']}"
CATEGORY = f"{GR}/c/events-sports"


def day(iso):
    _, m, d = iso[:10].split("-")
    return f"{int(m)}월 {int(d)}일"


def full(iso):
    return f"{iso[:4]}년 {day(iso)}"


late_answers = set()
for r in races:
    hits = [(w, i) for w in W for i in weeks[w]["found"][r["id"]]]
    late = [x for x in hits if r["state"] == "closed" and x[0] > r["closed"]]
    late_answers |= set(late)
    r["answers"], r["late"] = len(hits), len(late)
    r["by"] = {g: sum(weeks[w]["models"][i].startswith(p) for w, i in hits) for g, _, p in GROUPS}
    r["lateBy"] = {g: sum(weeks[w]["models"][i].startswith(p) for w, i in late) for g, _, p in GROUPS}
    slugs = ans["slugs"][r["id"]]
    r["genrank"] = f"{GR}/e/{quote(max(slugs, key=slugs.get))}" if slugs else Q_URL

model_of = lambda x: weeks[x[0]]["models"][x[1]]
groups = [dict(id=g, label=n, total=sum(m.startswith(p) for w in weeks.values() for m in w["models"]),
               late=sum(model_of(x).startswith(p) for x in late_answers)) for g, n, p in GROUPS]


def evidence():
    """주마다 답변 하나를 칸 하나로 그리고, 끝난 대회가 나온 답변을 칠한다."""
    out = ""
    for w in reversed(W):
        n = len(weeks[w]["models"])
        bad = sorted(i for ww, i in late_answers if ww == w)
        cells = "".join(f'<i{" class=bad" if i < len(bad) else ""}></i>' for i in range(n))
        lines = "".join(f'<li><b>{h(weeks[w]["models"][i])}</b> ' + ", ".join(
            h(r["name"]) for r in races if r["state"] == "closed" and w > r["closed"] and i in weeks[w]["found"][r["id"]]) + "</li>" for i in bad)
        body = f"<ul>{lines}</ul>" if bad else "<p>이 주에는 접수가 끝난 대회 이름이 나오지 않았습니다.</p>"
        out += (f'<details><summary><span class="wk">{day(w)} 주</span><span class="cells" aria-hidden="true">{cells}</span>'
                f'<span class="ct">{n}개 중 {len(bad)}개</span></summary>{body}</details>')
    return f'<div class="ev">{out}</div>'


LABEL = dict(open="접수 중", extra="추가 접수 중", closed="접수 끝남", notyet="다음 접수 안내 전", unverified="공식 확인 못함")
SPAN = f"{full(W[0])} 주부터 {day(W[-1])} 주까지"
SOURCE = (f'<p class="src">출처: <a href="{Q_URL}">GenRank.com</a>, “{h(ans["question"])}” 질문의 답변 {total}개. '
          f'측정 주는 {SPAN}입니다. 접수 상태는 {full(info["checked"])}에 공식 홈페이지를 열어 확인했고, 확인하지 못한 대회는 따로 표시했습니다.</p>')
STALE = f'<p class="stale" data-checked="{info["checked"]}" hidden></p>'


HOST = SITE.split("://")[1]
FEED = (f'<section><h2>마감일을 달력에 구독하기</h2><p>구독해 두면 여기 마감일을 고쳤을 때 달력도 따라 바뀝니다.</p>'
        f'<div class="two"><a class="alt line link" href="webcal://{HOST}/deadlines.ics">아이폰·맥 달력</a>'
        f'<a class="alt line link" href="https://calendar.google.com/calendar/r?cid={quote("webcal://" + HOST + "/deadlines.ics", safe="")}">구글 달력</a></div></section>')


def page(path, title, desc, body, og, depth=0, extra=""):
    up = "../" * depth
    url = f"{SITE}/{path}"
    return f"""<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>{h(title)}</title>
<meta name="description" content="{h(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:locale" content="ko_KR">
<meta property="og:title" content="{h(title)}">
<meta property="og:description" content="{h(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}/og/{og}.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0b7a48">
<link rel="icon" href="{up}icon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Do+Hyeon&amp;display=swap">
<link rel="stylesheet" href="{up}style.css">
{extra}</head>
<body>
{body}
</body>
</html>
"""


def state(r):
    """마감일이 지나면 status.js가 문구를 바꾼다."""
    text = LABEL[r["state"]]
    if r.get("deadline"):
        t = datetime.fromisoformat(r["deadline"])
        text = f"{day(r['deadline'])} {t.hour}시{f' {t.minute}분' if t.minute else ''} 마감"
        return f'<span class="state {r["state"]}" data-deadline="{r["deadline"]}">{text}</span>'
    return f'<span class="state {r["state"]}">{text}</span>'


def item(r):
    late = f' 접수가 끝난 뒤에도 답변 {r["late"]}개에 나왔습니다.' if r["late"] else ""
    return (f'<li><div class="t"><a class="nm" href="race/{r["id"]}/">{h(r["name"])}</a>{state(r)}</div>'
            f'<p>{h(r["note"])} AI 답변 {total}개 중 {r["answers"]}개에 이름이 나왔습니다.{late} '
            f'<a href="{r["genrank"]}">GenRank 원문</a> <small>{day(W[0])}~{day(W[-1])} 주</small></p></li>')


def group(title, states):
    rows = [r for r in races if r["state"] in states]
    rows.sort(key=lambda r: (r.get("deadline") or "9", -r["answers"]))
    return f'<section><h2>{title}</h2><ul class="rows">{"".join(map(item, rows))}</ul></section>' if rows else ""


open_n = sum(r["state"] in ("open", "extra") for r in races)
home = (ROOT / "web/index.html").read_text(encoding="utf-8")
home = (home.replace("{{feed}}", FEED).replace("{{races}}", str(len(races))).replace("{{open}}", str(open_n)).replace("{{total}}", str(total)).replace("{{late}}", str(len(late_answers)))
        .replace("{{board}}", f"""<h1 class="big">AI가 답한 10km 대회 {len(races)}곳의 접수 상태</h1>
<p class="lede">“{h(ans['question'])}”라고 물었을 때 나온 답변 {total}개 가운데 <b>{len(late_answers)}개</b>에는 그 주에 이미 접수가 끝난 대회 이름이 있었습니다. 접수가 끝났다고 함께 알려 준 답변도 일부 들어 있습니다.</p>
{evidence()}
<p class="src">칸 하나가 AI 답변 하나입니다. 주황 칸은 그 주에 이미 접수가 끝난 대회가 나온 답변입니다. 주를 누르면 어느 AI가 어떤 대회를 댔는지 나옵니다. 출처: <a href="{Q_URL}">GenRank.com 질문 원문</a>, {SPAN}</p>
{STALE}
{group("지금 신청할 수 있는 대회", ("open", "extra"))}
{FEED}
{group("이미 접수가 끝난 대회", ("closed",))}
{group("다음 접수를 기다리는 대회", ("notyet",))}
{group("공식 확인을 못 한 대회", ("unverified",))}
<section><h2>어떻게 만들었나</h2>
<p>AI 답변에 어떤 대회가 나왔는지는 GenRank API로 받고, 접수가 언제 끝나는지는 대회 공식 홈페이지를 하나씩 열어 확인했습니다. 두 가지를 날짜로 맞대어 보면 접수가 끝난 뒤에도 AI가 이름을 댄 대회가 드러납니다. 이름이 나왔다는 뜻이지 대회의 질이나 인기를 뜻하지 않습니다. 한 주에 AI마다 답변 하나를 세므로 표본이 작습니다.</p>
<p>주자는 마감이 가까울수록 빨리 달아나고, 추가 접수 중인 대회가 가장 빠릅니다. 10km를 1시간 30분에 뛰는 박자보다 느리면 따라잡지 못합니다. 1시간 30분은 이 게임이 정한 목표이고 제한시간은 대회마다 다릅니다.</p></section>
{SOURCE}
<p class="src"><a href="{CATEGORY}">GenRank 스포츠 이벤트 카테고리 보기</a></p>"""))

if DOCS.exists():
    for x in DOCS.iterdir():
        if x.name != "og":
            shutil.rmtree(x) if x.is_dir() else x.unlink()
DOCS.mkdir(exist_ok=True)
for f in ("style.css", "app.js", "game.js", "scene.js", "status.js", "icon.svg"):
    shutil.copy(ROOT / "web" / f, DOCS / f)
(DOCS / ".nojekyll").touch()
keys = ("id", "name", "short", "date", "state", "deadline", "closed", "note", "official", "quote", "answers", "late", "by", "lateBy", "genrank")
data = dict(checked=info["checked"], update=update, groups=groups, late=len(late_answers), question=ans["question"], questionUrl=Q_URL, total=total, weeks=[W[0], W[-1]],
            races=[{k: r[k] for k in keys if r.get(k) is not None} for r in races])
(DOCS / "data.json").write_text(json.dumps(data, ensure_ascii=False) + "\n", encoding="utf-8")
(DOCS / "index.html").write_text(page(
    "", "접수 마감 추격전: AI가 답한 10km 마라톤, 지금 신청되나요?",
    f"AI 답변에 나온 10km 대회 {len(races)}곳 중 지금 신청할 수 있는 {open_n}곳을, 휴대폰을 들고 뛰어서 마감 전에 따라잡는 게임입니다. 첫 10km 대회를 고르는 사람을 위해 만들었습니다.",
    home, "home"), encoding="utf-8")


def event(r):
    end = datetime.fromisoformat(r["deadline"])
    utc = lambda t: (t - timedelta(hours=9)).strftime("%Y%m%dT%H%M%SZ")
    return ["BEGIN:VEVENT",
        f"UID:{r['id']}-{r['deadline'][:10]}@marathon-chase", f"DTSTAMP:{info['checked'].replace('-', '')}T000000Z",
        f"DTSTART:{utc(end - timedelta(hours=1))}", f"DTEND:{utc(end)}", f"SUMMARY:{r['name']} 접수 마감",
        f"DESCRIPTION:신청 {r['official']}", "BEGIN:VALARM", "TRIGGER:-P1D", "ACTION:DISPLAY",
        f"DESCRIPTION:{r['name']} 접수가 내일 끝납니다", "END:VALARM", "END:VEVENT"]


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
        act += '<a class="alt link" href="deadline.ics" data-until>마감 하루 전 알림을 달력에 넣기</a>'
    rows = ""
    for w in reversed(W):
        who = [weeks[w]["models"][i] for i in weeks[w]["found"][r["id"]]]
        gone = r["state"] == "closed" and w > r["closed"]
        rows += (f'<tr{" class=late" if gone and who else ""}><th scope="row">{day(w)} 주</th><td>{h(", ".join(dict.fromkeys(who))) or "없음"}</td>'
                 f'<td>{len(who)}/{len(weeks[w]["models"])}</td></tr>')
    if r["state"] == "closed":
        key = (f'{full(r["closed"])}에 접수가 끝났는데, 그 뒤에도 AI 답변 <b>{r["late"]}개</b>에 이름이 나왔습니다.' if r["late"]
               else f'{full(r["closed"])}에 접수가 끝났습니다. 마지막 측정 주인 {day(W[-1])} 주에는 아직 추가 접수 전이었습니다.')
    else:
        key = h(r["note"])
    said = (f'<blockquote><p>“{h(r["quote"]["text"])}”</p><footer>{h(r["quote"]["who"])}, {day(r["quote"]["week"])} 주 답변. '
            f'<a href="{Q_URL}">원문 보기</a></footer></blockquote>') if r.get("quote") else ""
    seoul = '<p>추천한 답변만 읽어 나눠 보니 19개 중 17개가 접수 종료를 알리지 않았습니다. Claude로 문맥을 읽어 한 번 분류했고 따로 검산하지는 않았습니다.</p>' if r["id"] == "seoul" else ""
    when = f'<p class="when">{full(r["date"])} 대회</p>' if r.get("date") else ""
    body = f"""<main class="doc">
<header class="top"><p class="crumb"><a href="../../">접수 마감 추격전</a></p>
<h1 class="big">{h(r["name"])}</h1>
<p class="stateline">{state(r)}</p>
{when}</header>
<p class="lede">{key}</p>
{STALE}{said}{seoul}
<div class="acts">{act}</div>
<section><h2>AI 답변에 언제 나왔나</h2>
<p>“{h(ans["question"])}” 답변 {total}개 중 <b>{r["answers"]}개</b>에 나왔습니다. <a class="keep" href="{r["genrank"]}">GenRank에서 이 대회 보기</a></p>
<div class="wide"><table><thead><tr><th scope="col">측정 주</th><th scope="col">이름이 나온 AI</th><th scope="col">답변 수</th></tr></thead><tbody>{rows}</tbody></table></div></section>
{SOURCE}
<p><a href="../../#board">다른 대회 {len(races) - 1}곳 보기</a></p>
</main>
<script type="module" src="../../status.js"></script>"""
    desc = {"closed": f"{r['name']} 접수는 {full(r.get('closed') or '2026-01-01')}에 끝났습니다.", "extra": f"{r['name']}은 추가 접수 중입니다.",
            "open": f"{r['name']} 접수는 {full(r.get('deadline') or '2026-01-01')}까지입니다."}.get(r["state"], f"{r['name']}: {r['note']}")
    (d / "index.html").write_text(page(
        f"race/{r['id']}/", f"{r['name']} 접수 상태: {LABEL[r['state']]} | 접수 마감 추격전",
        f"{desc} 최근 9주 AI 답변 {total}개 중 {r['answers']}개에 이름이 나왔습니다. 공식 페이지와 주별 기록을 함께 봅니다.",
        body, r["id"], 2), encoding="utf-8")

(DOCS / "404.html").write_text(page("404.html", "없는 주소입니다 | 접수 마감 추격전", "주소가 바뀌었거나 없는 페이지입니다. 처음 화면에서 대회를 다시 고르세요.",
    f'<main class="doc"><header class="top"><h1 class="big">없는 주소입니다</h1></header><p class="lede">주소가 바뀌었거나 없는 페이지입니다.</p><p><a class="go link" href="{SITE}/">처음으로 가기</a></p></main>', "home")
    .replace('href="style.css"', f'href="{SITE}/style.css"').replace('href="icon.svg"', f'href="{SITE}/icon.svg"'), encoding="utf-8")
(DOCS / "robots.txt").write_text(f"User-agent: *\nAllow: /\nSitemap: {SITE}/sitemap.xml\n")
(DOCS / "sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    "".join(f"<url><loc>{SITE}/{p}</loc><lastmod>{info['checked']}</lastmod></url>\n" for p in paths) + "</urlset>\n")
print(f"페이지 {len(paths)}개, 답변 {total}개, 접수 끝난 대회가 나온 답변 {len(late_answers)}개")
