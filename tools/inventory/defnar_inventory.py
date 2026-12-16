import os, re, csv, sys, json, collections, xml.etree.ElementTree as ET
ROOT=sys.argv[1]; OUT=sys.argv[2]
NS='{http://www.suscopts.org/CopticReader}'
LEG=re.compile(r"`[a-zA-Z]|[a-z]>|\\[a-z]|[a-z]\][a-z ]|[a-z][2-5][a-z]")
def first_line(t):
    for l in t.splitlines():
        l=l.strip(' ﻿|')
        if l: return l[:120]
    return ''
rows=[]
for dp,dn,fn in os.walk(ROOT):
    dn.sort()
    if '/.git' in dp or dp.endswith('/.git'): continue
    for f in sorted(fn):
        p=os.path.join(dp,f); rel=os.path.relpath(p,ROOT); ext=os.path.splitext(f)[1].lower()
        size=os.path.getsize(p); title=''; units=0; langs=''; kind=ext.lstrip('.') or 'none'; note=''
        try:
            if ext in ('.txt','.csv','.md'):
                t=open(p,encoding='utf-8-sig').read()
                title=first_line(t); units=sum(1 for l in t.splitlines() if l.strip())
                L=[]
                if re.search('[؀-ۿ]',t): L.append('ar')
                if re.search('[Ⲁ-⳿]',t): L.append('cop')
                if any(LEG.search(l) and not re.search(r'[\u0600-\u06ff/_#=:]{1}http|[/_]|\.(txt|csv|md|json|py)', l) and not re.search('[\u0600-\u06ff]', l) for l in (c for line in t.splitlines() for c in line.split('|'))): L.append('cop-legacy')
                if re.search(r'\b(the|and|of|Lord)\b',t): L.append('en')
                langs='+'.join(L)
                if units==0: note='EMPTY'
            elif ext=='.xml':
                r=ET.parse(p).getroot()
                for e in r.iter():
                    if '}' in e.tag: e.tag=e.tag.split('}',1)[1]
                NS=''
                tt=r.find(f'.//{NS}Title')
                if tt is not None:
                    d={l.get('id'):(l.text or '').strip() for l in tt.findall(f'{NS}Language')}
                    title=(d.get('Arabic') or d.get('English') or '')[:120]
                c=collections.Counter(l.get('id') for l in r.iter(f'{NS}Language'))
                units=sum(1 for _ in r.iter('Text')) or sum(1 for e in r if True)
                langs='+'.join(f'{k}:{v}' for k,v in c.most_common())
                refs=[e.get('reference') or e.get('path') for e in r.iter() if e.tag in (NS+'KatamerosReference',NS+'BibleReference',NS+'InsertDocument')]
                if not c and refs: note='POINTER: '+'; '.join(x for x in refs[:3] if x)
                elif not c and not refs: note='NO-TEXT'
                if not title and r.tag!='Document': title=r.tag+' '+' '.join(f'{k}={v}' for k,v in list(r.attrib.items())[:2])
            elif ext=='.json':
                note='json'
        except Exception as e:
            note='ERROR '+type(e).__name__
        rows.append(dict(path=rel,folder=os.path.dirname(rel),file=f,kind=kind,bytes=size,title=title,units=units,langs=langs,note=note))
with open(OUT+'.csv','w',encoding='utf-8-sig',newline='') as fh:
    w=csv.DictWriter(fh,fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
# per-folder summary
fold=collections.OrderedDict()
for r in rows:
    f=fold.setdefault(r['folder'],dict(files=0,units=0,kinds=collections.Counter(),langs=collections.Counter(),notes=collections.Counter(),titles=[]))
    f['files']+=1; f['units']+=r['units']; f['kinds'][r['kind']]+=1
    for l in r['langs'].split('+'):
        if l: f['langs'][l.split(':')[0]]+=1
    if r['note']: f['notes'][r['note'].split(':')[0]]+=1
    if r['title'] and len(f['titles'])<3 and r['title'] not in f['titles']: f['titles'].append(r['title'])
with open(OUT+'_folders.csv','w',encoding='utf-8-sig',newline='') as fh:
    w=csv.writer(fh); w.writerow(['folder','files','text_units','types','languages','flags','sample_titles'])
    for k,f in fold.items():
        w.writerow([k or '.',f['files'],f['units'],' '.join(f'{a}:{b}' for a,b in f['kinds'].items()),' '.join(f'{a}:{b}' for a,b in f['langs'].items()),' '.join(f'{a}:{b}' for a,b in f['notes'].items()),' / '.join(f['titles'])])
print(len(rows),'files;',len(fold),'folders with files')
