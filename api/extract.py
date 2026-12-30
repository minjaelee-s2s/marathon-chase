"""AI 답변 글에서 접수 시기와 마감일을 뽑는다. 사람이 고르거나 고쳐 적지 않는다."""
import re
from urllib.parse import urlparse

DATE = r"(?:(20\d\d)\s*[년.]\s*|(2\d)\.)?(\d{1,2})(?:월\s*|[./])(\d{1,2})일?"
UNTIL = re.compile(rf"(?:접수|마감)[^\n]{{0,60}}?(?:[~∼]\s*{DATE}|{DATE}(?:\s*오[전후]\s*\d+시)?(?:까지|입니다))")
MONTHS = re.compile(r"(\d+)\s*[~∼–-]\s*(\d+)\s*개월\s*(?:전|일찍)")
VERB = re.compile(r"((?:열리|열림|시작|접수하|진행되는 신청)\w*)|(마감|확인)")
BLOCK = re.compile(r"\s*(#|\*\*\d|\d+\.\s|-{3})")  # 다음 대회 이야기로 넘어가는 줄
LIMIT = re.compile(r"(?:제한\s*시간|컷오프)[^\n\d]{0,20}(?:(\d)\s*시간(?:\s*(\d+)\s*분)?|(\d{2,3})\s*분)")
MIX = re.compile(r"걷뛰|걷기와\s*(?:뛰기|달리기)|(?:뛰기|달리기)와\s*걷기|걷기·달리기|걷기를 섞|걸어도|걷더라도|걷다 뛰다")
DRILL = re.compile(r"연습 때|마치는 연습|훈련은|(?<!\d)5km|시작하세요")
WALK_KM = re.compile(r"\d\s*(?:km|킬로)\s*(?:까지|정도|쯤|만|는|를|은)?\s*(?:걷(?!거나)|걸어|걸을)")
plain = lambda s: re.sub(r"[*\\]", "", s)


def timing(text):
    """"대회 2~3개월 전에 접수가 열린다"처럼 여는 시기를 개월 수로 말한 곳. 마감 시기나 확인하라는 말은 뺀다."""
    for line in re.split(r"\n|(?<=[.!?])\s", plain(text)):
        for m in MONTHS.finditer(line):
            verb = VERB.search(line[m.end():m.end() + 45])
            if verb and verb[1] and re.search("접수|신청", line):
                words = line[max(0, m.start() - 12):m.end() + verb.end()]
                return dict(min=int(m[1]), max=int(m[2]), text=words[words.find(" ") + 1:].strip()[:60])


def about(text, race, races):
    """그 대회를 말한 문단들. 다음 대회 이야기가 나오면 끊는다."""
    lines = text.split("\n")
    others = [re.compile(r["text"]) for r in races if r["id"] != race["id"]]
    for i, line in enumerate(lines):
        if not re.search(race["text"], line):
            continue
        end = i + 1
        while end < min(len(lines), i + 7) and not BLOCK.match(lines[end]) and not any(o.search(lines[end]) for o in others):
            end += 1
        yield plain("\n".join(lines[i:end]))


def deadline(text, race, races, week):
    """그 대회를 말한 문단에서 "○월 ○일까지"를 찾는다. 연도가 없으면 측정 주 뒤에 처음 오는 날로 읽는다."""
    for part in about(text, race, races):
        for m in UNTIL.finditer(part):
            if re.search(r"건강달리기[^.\n]{0,8}$", part[:m.start()]) or "건강달리기" in m[0]:  # 10km가 아닌 종목의 날짜
                continue
            y, yy, mo, d = m.groups()[:4] if m[3] else m.groups()[4:]
            year = int(y or (f"20{yy}" if yy else week[:4]))
            iso = f"{year}-{int(mo):02}-{int(d):02}"
            return iso if y or yy or iso >= week else f"{year + 1}{iso[4:]}"


def limit(text, race, races):
    """그 대회를 말한 문단에서 제한시간을 찾아 분으로 돌려준다."""
    for part in about(text, race, races):
        if m := LIMIT.search(part):
            return int(m[1] or 0) * 60 + int(m[2] or 0) if m[1] else int(m[3])


PITCH = re.compile(r"(?=.*(?:초보|입문|처음|첫 (?:10km|대회)))(?=.*(?:추천|좋|알맞|적합|가능|편리|높음))")


def pitch(text, race, races):
    """초보가 나갈 만하다며 그 대회를 말한 문장 하나. 대회 이름이 든 문장을 먼저 고르고, 없으면 그 대회 항목 아래에서 다른 대회를 말하지 않은 문장을 쓴다."""
    under = []
    for part in about(text, race, races):
        part = re.sub(r"\s*\(?\[[^\]]*\](?:\([^)]*\))*\)?", "", part)
        for n, line in enumerate(part.split("\n")):
            for s in re.split(r"(?<=[.!?])\s|\|", line):
                s = re.sub(r"^\s*(?:(?:[-#]+|\d+\.)\s+)*", "", s)
                if PITCH.search(s) and len(s) <= 90:
                    if re.search(race["text"], s):
                        return s.strip()
                    if n and BLOCK.match(part) and not re.search("마라톤|레이스|런 ", s):
                        under.append(s.strip())
    return under[0] if under else None


def walking(text):
    """대회에서 걸어도 된다고 말했는지, 그때 몇 km를 걸을지도 말했는지. 연습 방법과 5km 이야기는 뺀다."""
    lines = re.split(r"\n|(?<=[.!?])\s", plain(text))
    return any(MIX.search(s) and not DRILL.search(s) for s in lines), any(WALK_KM.search(s) for s in lines)


USUAL = re.compile(r"(\d)\s*시간(?:\s*(\d+)\s*분)?\s*[~∼–-]\s*(\d)\s*시간(?:\s*(\d+)\s*분)?")


def usual(text):
    """특정 대회가 아니라 "10km 제한시간은 보통 1시간 30분~2시간"이라고 말한 범위(분)."""
    for s in re.split(r"\n|(?<=[.!?])\s", plain(text)):
        if re.search(r"제한\s*시간|컷오프", s) and re.search("보통|통상", s) and (m := USUAL.search(s)):
            a, b, c, d = (int(x or 0) for x in m.groups())
            return [a * 60 + b, c * 60 + d]


host = lambda url: re.sub(r"^(www|m)\.", "", urlparse(url or "").netloc)
BLOG = re.compile(r"(^|\.)(blog\.\w+|tistory|cafe\.naver|cafe\.daum|brunch|velog|blogspot|wordpress)\b")


def sources(citations, races):
    """답변 하나가 인용한 페이지 수, 그중 블로그·카페 수, 홈페이지를 인용한 대회들."""
    hosts = [host(u) for u in {c["url"] for c in citations or []}]
    official = {r["id"]: host(r["official"]) for r in races if r["official"]}
    got = dict(n=len(hosts), blog=sum(bool(BLOG.search(x)) for x in hosts), home=sum(x in official.values() for x in hosts), races=[i for i, x in official.items() if x in hosts])
    return {k: v for k, v in got.items() if v or k == "n"}  # 0과 빈 목록은 적지 않는다
