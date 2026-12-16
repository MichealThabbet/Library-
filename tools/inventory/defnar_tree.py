import csv,os,sys,collections
S=sys.argv[1]; ROOT='/home/user/defnar'
rows=list(csv.DictReader(open(S+'/DEFNAR_FILES.csv',encoding='utf-8-sig')))
byf=collections.defaultdict(list)
for r in rows: byf[r['folder']].append(r)
alldirs=[]
for dp,dn,fn in os.walk(ROOT):
    dn[:]=sorted(d for d in dn if d!='.git')
    alldirs.append(os.path.relpath(dp,ROOT))
def agg(d):
    fs=[r for k,v in byf.items() if (k==d or k.startswith(d+'/') or d=='.') for r in v]
    return len(fs), sum(int(r['units']) for r in fs)
L=['# حصر ريبو الدفنار (MichealThabbet/defnar) — كل فولدر وكل ملف','',
   f'اتعمل آلياً من قراءة محتوى كل ملف. فولدرات: {len(alldirs)} (منها الجذر)، ملفات: {len(rows)}.','',
   'كل سطر فولدر: (الملفات تحته كلها | وحدات النص: سطور TXT/CSV أو مقاطع Text في XML). كل ملف: النوع، الحجم، العنوان، اللغات، ملاحظة.','',
   'ملاحظات: POINTER = ملف تحويلة بيشاور على نص تاني (طبيعي في Coptic Reader). EMPTY = فاضي فعلاً. cop-legacy = قبطي بخط قديم محتاج تحويل.','']
for d in alldirs:
    depth=0 if d=='.' else d.count('/')+1
    n,u=agg(d)
    L.append(f"{'  '*depth}- **{os.path.basename(d) if d!='.' else 'defnar/'}/** ({n} ملف | {u} وحدة)")
    for r in byf.get('' if d=='.' else d,[]):
        extra=' | '.join(x for x in [r['title'],r['langs'],r['note']] if x)
        L.append(f"{'  '*(depth+1)}- `{r['file']}` · {r['kind']} · {int(r['bytes']):,}B · {r['units']} · {extra}")
open(S+'/DEFNAR_TREE.md','w',encoding='utf-8').write('\n'.join(L)+'\n')
print(len(L),'lines')
