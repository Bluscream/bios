#!/usr/bin/env -S uv run -q --script
# /// script
# dependencies = ["pymupdf==1.27.2"]
# ///
"""Indexes the manuals in manuals/: a picture and the text of every page, all sections with their place on the page,
and for every board which section explains which setting, menu or step.

To add a manual, put <id>.pdf into manuals/ and next to it <id>.json with title, languages, board, boardCode, version,
date, source, firmwares (ids of the BIOS guides), parts (first page of each language) and chapters. Then run this.

  tools/index-manuals.py            everything
  tools/index-manuals.py --links    only the links between boards and sections

Adds size, sections and pages to manuals/<id>.json and writes manuals/<id>/<page>.webp, manuals/index.json (the list of
all manuals, made from their files) and <firmware>/manual.json. manual-hints.json helps where names differ; ^ starts a pattern.
"""
import json, pathlib, re, subprocess, sys
import pymupdf

ROOT = pathlib.Path(__file__).resolve().parent.parent
MANUALS = [json.loads(p.read_text()) for p in sorted((ROOT / 'manuals').glob('*.json')) if p.name != 'index.json']
MADE = ('size', 'sections')
WIDTH = 840


def clean(text): return re.sub(r'\s+', ' ', text.replace('\u25b6', '').replace('\u2219', '').replace('\u25aa', '')).strip()
def key(text): return re.sub(r'[^a-z0-9]', '', re.sub(r'\[[^\]]*\]|\*|sub-?menu|\bmenu\b|untermen\u00fc|men\u00fc|sous-menu|\u043f\u043e\u0434\u043c\u0435\u043d\u044e|\u043c\u0435\u043d\u044e', '', text.lower()))


def headings(page):
    """(y, title, level) of the bold lines that start a section; the maker marks them by size or with an arrow or dots"""
    found = []
    for block in page.get_text('dict')['blocks']:
        for line in block.get('lines', []):
            spans = [s for s in line['spans'] if s['text'].strip()]
            if not spans or 'Bold' not in spans[0]['font'] or line['bbox'][1] > page.rect.height * 0.93: continue
            text, size, y = ''.join(s['text'] for s in line['spans']), spans[0]['size'], line['bbox'][1]
            title = clean(text)
            if '\u26a0' in text or '.....' in text or len(title) < 2: continue
            if size > 10.5 and size < 18: found.append((y, title, 1))
            elif size > 8.6 and size < 10.5 and not title.isdigit(): found.append((y, title, 2))
            elif '\u25b6' in text: found.append((y, title, 3))
            elif '\u2219' in text and re.search(r' [-\u2013] ', title): found.append((y, re.split(r' [-\u2013] ', title)[0], 3))
    return sorted(set(found))


def index(manual):
    pdf = pymupdf.open(ROOT / f'manuals/{manual["id"]}.pdf')
    out = ROOT / 'manuals' / manual['id']; out.mkdir(exist_ok=True)
    text, sections = [], []
    for number, page in enumerate(pdf, 1):
        h = page.rect.height
        text.append(re.sub(r'\s+|\.{4,}', ' ', page.get_text()).replace('\u25b6', '').replace('\u2219', '').strip())
        marks = headings(page)
        for n, (y, title, level) in enumerate(marks):
            end = next((m[0] for m in marks[n + 1:] if m[2] <= level or level == 3), h * 0.93)
            lang = next((p['lang'] for p in reversed(manual['parts']) if number >= p['page']), manual['parts'][0]['lang'])
            sections.append(dict(title=title, page=number, top=round(max(0, y - 4) / h, 4), bottom=round(max(end - 3, y + 12) / h, 4), lang=lang, level=level))
        png = page.get_pixmap(matrix=pymupdf.Matrix(WIDTH / page.rect.width, WIDTH / page.rect.width)).tobytes('png')
        subprocess.run(['convert', 'png:-', '-strip', '-quality', '55', '-define', 'webp:method=6', out / f'{number:03}.webp'], input=png, check=True)
    size = [WIDTH, round(WIDTH * pdf[0].rect.height / pdf[0].rect.width)]
    file = ROOT / f'manuals/{manual["id"]}.pdf'
    manual.update(pages=len(text), bytes=file.stat().st_size, size=size, sections=sections, text=text)
    write(ROOT / f'manuals/{manual["id"]}.json', manual)
    print(manual['id'], len(text), 'pages', len(sections), 'sections')


def write(path, data): path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('{"title"', '\n{"title"').replace('"text":[', '\n"text":[') + '\n')


def link(firmware):
    board = json.loads((ROOT / firmware['id'] / 'data.json').read_text())
    hints = json.loads((ROOT / 'tools/manual-hints.json').read_text())
    topics, report = {}, {}
    def add(topic, manual, s):
        have = topics.setdefault(topic, [])
        if any(r['lang'] == s['lang'] for r in have): return  # the first manual by file name wins, so name the best one first
        have.append(dict(manual=manual['id'], lang=s['lang'], page=s['page'], title=s['title'], top=s['top'], bottom=s['bottom']))
    for manual in MANUALS:
        if firmware['id'] not in manual['firmwares']: continue
        sections = manual['sections']
        by_lang = {p['lang']: [s for s in sections if s['lang'] == p['lang']] for p in manual['parts']}
        def everywhere(topic, titles):
            """the first fitting section in every language"""
            wanted = [key(t) for t in titles if t[0] != '^']
            patterns = [re.compile(t) for t in titles if t[0] == '^']
            for lang, own in by_lang.items():
                hit = next((s for w in wanted for s in own if w and key(s['title']) == w), None) or next((s for p in patterns for s in own if p.search(s['title'])), None)
                if hit: add(topic, manual, hit)
        report[manual['id']] = {k: len(v) for k, v in by_lang.items()}
        for topic, titles in hints.items(): everywhere(topic, titles)
        for id_, menu in board['menus'].items():
            if f'menu:{id_}' not in hints: everywhere(f'menu:{id_}', [menu['name']])
        for s in board['settings']:
            if f'setting:{s["id"]}' not in hints: everywhere(f'setting:{s["id"]}', [s['name'], *[a for a in s.get('aliases', []) if len(key(a)) > 5]])
    known = {f'menu:{m}' for m in board['menus']} | {f'setting:{s["id"]}' for s in board['settings']}
    wrong = [t for t in hints if ':' in t and t not in known]
    if wrong: sys.exit(f'manual-hints.json names unknown topics: {wrong}')
    missing = [t for t in hints if t not in topics and hints[t]]
    if missing: sys.exit(f'no section found for {missing}')
    (ROOT / firmware['id'] / 'manual.json').write_text(json.dumps(topics, ensure_ascii=False, separators=(',', ':')).replace('],"', '],\n"') + '\n')
    print(firmware['id'], len(topics), 'topics', report)
    for t, r in topics.items(): print(' ', t, ' | '.join(f"{x['lang']} {x['page']} {x['title'][:45]}" for x in r))


if '--links' not in sys.argv:
    for m in MANUALS: index(m)
write(ROOT / 'manuals/index.json', [{k: v for k, v in m.items() if k not in (*MADE, 'text')} for m in MANUALS])
for f in json.loads((ROOT / 'firmwares.json').read_text()): link(f)
