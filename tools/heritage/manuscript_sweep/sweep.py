#!/usr/bin/env python3
"""مكنسة المخطوطات — تسحب فهرس أي مكتبة (الأسماء والأوصاف فقط، مش الصور) وتفرز المسيحي.

  python sweep.py check  libraries_1000.csv          # يفحص كل المكتبات ويقول أنهي ينفع
  python sweep.py pull   https://mmfc.be             # يسحب مكتبة كاملة من غير حد ويفرزها
  python sweep.py pull   https://dpul.princeton.edu --query coptic
  python sweep.py sort   results/mmfc.be             # يعيد الفرز من غير سحب

الأنظمة المدعومة: Blacklight (/catalog.json) · Omeka S (/api/items) · OAI-PMH.
بيكمّل من مكانه لو النت قطع. Python 3.9+ فقط، من غير مكتبات إضافية.
"""
import argparse, csv, html, json, re, sys, time, urllib.parse, urllib.request, xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).resolve().parent
TERMS_FILE = HERE / 'search_terms_all_languages_REV02.csv'
UA = {'User-Agent': 'manuscript-sweep/1.0 (public catalogue metadata; research)'}
CHRISTIAN_PREFIXES = ('church','chapel','liturg','gospel','evangel','psalter','psalm','missal','breviar','bible','biblia',
 'testament','lectionar','homil','saint','sanct','martyr','monaster','abbey','abbaye','abbazia','kloster','convent',
 'bishop','episcop','patriarch','christ','jesus','apostle','apostol','hymn','antiphon','gradual','sacrament',
 'horae','synaxar','menaion','euchologion','katameros','coptic','copte','koptisch','copto','syriac','ethiopic','geez',
 'armenian','georgian','kirche','église','eglise','chiesa','iglesia','igreja','كنيس','انجيل','قداس','قديس','رهبان',
 'مزامير','سنكسار','قطمارس','ⲉⲩⲁⲅⲅⲉⲗ','ⲡⲓϫⲱⲙ')
STRONG_CATS = ('كتب ونصوص','أديرة مصر','مرادفات المكنسة','لهجات ولغات المخطوطات','معرّفات مجموعات المخطوطات')
OAI_PATHS = ('/oai', '/oai/request', '/oai-pmh', '/oai2', '/server/oai/request', '/cgi-bin/oai.exe', '/oai/oai.php')

# ---------------------------------------------------------------- text and terms
def norm(s):
    s = html.unescape(re.sub(r'<[^>]+>', ' ', str(s or ''))).casefold()
    s = re.sub('[ً-ْـ]', '', s)
    for a, b in (('أ','ا'),('إ','ا'),('آ','ا'),('ى','ي'),('ة','ه')): s = s.replace(a, b)
    return re.sub(r'\s+', ' ', s).strip()

WORD = re.compile(r'\w+')
class Terms:
    def __init__(self, path):
        self.strong, self.weak, self.maxn = {}, {}, 1
        for r in csv.DictReader(open(path, encoding='utf-8-sig')):
            words = tuple(WORD.findall(norm(r['الكلمة'])))
            if not words or len(''.join(words)) < 4: continue
            cats = r['التصنيف']
            target = self.strong if (any(c in cats for c in STRONG_CATS) or
                                     (len(words) > 1 and 'كلمات مساعدة' not in cats)) else self.weak
            target[words] = r['الكلمة']; self.maxn = max(self.maxn, len(words))
    def classify(self, text):
        toks = WORD.findall(norm(text)); strong, weak = set(), set()
        for i in range(len(toks)):
            if toks[i].startswith(CHRISTIAN_PREFIXES): strong.add(toks[i])
            for n in range(1, self.maxn + 1):
                g = tuple(toks[i:i + n])
                if len(g) < n: break
                if g in self.strong: strong.add(' '.join(g))
                elif g in self.weak: weak.add(' '.join(g))
        return ('christian' if strong else 'review' if weak else 'other'), sorted(strong), sorted(weak)

# ---------------------------------------------------------------- network
def get(url, kind='json', tries=10):
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                b = r.read()
            return json.loads(b) if kind == 'json' else b
        except Exception as e:
            if k == tries - 1: raise
            wait = min(10 * (k + 1), 90); print(f'  ! {type(e).__name__} — retry in {wait}s', file=sys.stderr); time.sleep(wait)

def detect(url):
    p = urllib.parse.urlparse(url); base = f'{p.scheme}://{p.netloc}'
    if 'verb=' in url: return 'oai', url.split('?')[0]
    for path in (p.path.rstrip('/'), ''):
        try:
            d = get(f'{base}{path}/catalog.json?q=&per_page=1', tries=1)
            if isinstance(d, dict) and ('data' in d or 'response' in d): return 'blacklight', base + path
        except Exception: pass
    try:
        d = get(f'{base}/api/items?per_page=1', tries=1)
        if isinstance(d, list): return 'omeka', base
    except Exception: pass
    for path in OAI_PATHS:
        try:
            b = get(f'{base}{path}?verb=Identify', 'xml', tries=1)
            if b and b'OAI-PMH' in b and b'<Identify' in b: return 'oai', base + path
        except Exception: pass
    return None, base

# ---------------------------------------------------------------- harvesters (start = records already saved)
def blacklight(base, query, start):
    page = start // 100 + 1
    while True:
        d = get(f"{base}/catalog.json?q={urllib.parse.quote(query)}&per_page=100&page={page}")
        docs = d.get('data') or (d.get('response') or {}).get('docs') or []
        if not docs: return
        for doc in docs:
            a = doc.get('attributes', doc)
            vals = [(v.get('attributes', {}).get('value') if isinstance(v, dict) else v) for v in a.values()]
            title = a.get('title') if isinstance(a.get('title'), str) else ''
            yield str(doc.get('id')), (doc.get('links') or {}).get('self', ''), title, ' '.join(str(v) for v in vals if v)
        if not (d.get('links') or {}).get('next') and 'data' in d: return
        page += 1; time.sleep(0.5)

def omeka(base, query, start):
    page = start // 100 + 1
    q = f'&fulltext_search={urllib.parse.quote(query)}' if query else ''
    while True:
        items = get(f'{base}/api/items?per_page=100&page={page}{q}')
        if not items: return
        for it in items:
            vals = [x.get('@value') or x.get('o:label') or '' for v in it.values() if isinstance(v, list) for x in v if isinstance(x, dict)]
            yield str(it.get('o:id')), it.get('@id', ''), it.get('o:title') or '', ' '.join(filter(None, vals))
        page += 1; time.sleep(0.5)

def oai(base, query, start, state):
    ns = {'o': 'http://www.openarchives.org/OAI/2.0/'}
    url = state.get('next') or f'{base}?verb=ListRecords&metadataPrefix=oai_dc'
    while url:
        root = ET.fromstring(get(url, 'xml'))
        for rec in root.iterfind('.//o:record', ns):
            md = rec.find('o:metadata', ns); els = list(md.iter()) if md is not None else []
            hid = rec.findtext('o:header/o:identifier', '', ns)
            title = next((e.text for e in els if e.tag.endswith('}title') and e.text), '')
            yield hid, hid, title, ' '.join(e.text.strip() for e in els if e.text and e.text.strip())
        tok = root.findtext('.//o:resumptionToken', None, ns)
        url = f'{base}?verb=ListRecords&resumptionToken={urllib.parse.quote(tok)}' if tok else None
        state['next'] = url; time.sleep(0.5)

# ---------------------------------------------------------------- commands
def sort_folder(folder, terms):
    folder = Path(folder); seen = set(); counts = {'christian': 0, 'review': 0, 'other': 0}
    files = {k: open(folder / f'{k}.csv', 'w', encoding='utf-8-sig', newline='') for k in counts}
    W = {k: csv.writer(f) for k, f in files.items()}
    for w in W.values(): w.writerow(['id', 'link', 'title', 'strong_evidence', 'weak_evidence'])
    for line in open(folder / 'raw.jsonl', encoding='utf-8'):
        r = json.loads(line)
        if r['id'] in seen: continue
        seen.add(r['id']); label, s, w = terms.classify(f"{r['title']} {r['text']}")
        W[label].writerow([r['id'], r['link'], norm(r['title'])[:200], ' | '.join(s)[:400], ' | '.join(w)[:200]]); counts[label] += 1
    for f in files.values(): f.close()
    return counts

def pull(url, query, out, terms, max_minutes):
    platform, base = detect(url)
    if not platform: print(f'✗ {url}: no open catalogue found (Blacklight / Omeka S / OAI-PMH)'); return
    folder = Path(out) / urllib.parse.urlparse(base).netloc; folder.mkdir(parents=True, exist_ok=True)
    stf = folder / 'state.json'; state = json.loads(stf.read_text()) if stf.exists() else {}
    if state.get('complete'): print(f'✓ already complete: {folder}')
    else:
        raw = folder / 'raw.jsonl'; done = sum(1 for _ in open(raw, encoding='utf-8')) if raw.exists() else 0
        if platform != 'oai':
            done = done // 100 * 100
            if raw.exists(): raw.write_text(''.join(open(raw, encoding='utf-8').readlines()[:done]), encoding='utf-8')
        print(f'→ {base} [{platform}] resuming after {done} records')
        gen = {'blacklight': lambda: blacklight(base, query, done), 'omeka': lambda: omeka(base, query, done),
               'oai': lambda: oai(base, query, done, state)}[platform]()
        t0 = time.time(); n = done; complete = True
        with open(raw, 'a', encoding='utf-8') as fh:
            for rid, link, title, text in gen:
                fh.write(json.dumps({'id': rid, 'link': link, 'title': title, 'text': text}, ensure_ascii=False) + '\n'); n += 1
                if n % 500 == 0:
                    fh.flush(); stf.write_text(json.dumps(state)); print(f'  {n} records ({time.time()-t0:.0f}s)')
                if max_minutes and time.time() - t0 > max_minutes * 60: complete = False; break
        state.update(complete=complete, platform=platform, base=base, records=n); stf.write_text(json.dumps(state))
        print(f"{'✓ complete' if complete else '⏸ paused (time limit) — run again to continue'}: {n} records")
    counts = sort_folder(folder, terms)
    print(f'  christian={counts["christian"]}  review={counts["review"]}  other={counts["other"]}  → {folder}')

def check(libfile, out):
    rows = list(csv.DictReader(open(libfile, encoding='utf-8-sig')))
    res = Path(out) / 'libraries_check.csv'; res.parent.mkdir(parents=True, exist_ok=True)
    with open(res, 'w', encoding='utf-8-sig', newline='') as fh:
        w = csv.writer(fh); w.writerow(['library', 'country', 'url', 'status', 'platform', 'api_base'])
        for i, r in enumerate(rows, 1):
            url = (r.get('الرابط') or '').strip()
            try:
                platform, base = detect(url); status = 'OPEN' if platform else 'no open catalogue'
            except Exception as e:
                platform, base, status = '', '', f'error {type(e).__name__}'
            w.writerow([r.get('المكتبة'), r.get('الدولة'), url, status, platform or '', base if platform else '']); fh.flush()
            print(f'[{i}/{len(rows)}] {status:18} {platform or "":10} {r.get("المكتبة")}')
    print(f'✓ {res}')

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    c = sub.add_parser('check'); c.add_argument('libraries'); c.add_argument('--out', default='results')
    p = sub.add_parser('pull'); p.add_argument('url'); p.add_argument('--query', default='')
    p.add_argument('--out', default='results'); p.add_argument('--max-minutes', type=float, default=0)
    s = sub.add_parser('sort'); s.add_argument('folder')
    a = ap.parse_args()
    if a.cmd == 'check': check(a.libraries, a.out)
    elif a.cmd == 'pull': pull(a.url, a.query, a.out, Terms(TERMS_FILE), a.max_minutes)
    else: print(sort_folder(a.folder, Terms(TERMS_FILE)))

if __name__ == '__main__':
    main()
