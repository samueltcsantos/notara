import re,sqlite3,unicodedata,sys,collections,csv,time
sys.stdout.reconfigure(encoding='utf8')
K=20
def strip(s): return ''.join(c for c in unicodedata.normalize('NFKD',s) if not unicodedata.combining(c))
def norm(s):
    s=strip((s or '').lower()); s=re.sub(r"[^\w\s]","",s); return re.sub(r"\s+"," ",s).strip()
NOISE=re.compile(r"\b(remaster(ed)?( \d{4})?|\d{4} remaster(ed)?|live|ao vivo|radio edit|single version|album version|mono|stereo|demo|acoustic|acustico|bonus track|deluxe|version|edit|remix|explicit|instrumental|karaoke)\b")
def title_key(t):
    t=NOISE.sub(' ',t); return re.sub(r"\s+"," ",t).strip() or t
names=[];sec=None
for l in open('../500_cantores_bandas_mundiais_com_brasileiros.md',encoding='utf8'):
    if l.startswith('## '): sec=l[3:].strip()
    m=re.match(r'\d+\.\s+(.*)',l)
    if m: names.append((sec,m.group(1).strip()))
cat=sqlite3.connect('catalog.sqlite3')
byn=collections.defaultdict(list)
for a,n in cat.execute("select a,n from artist_counts"): byn[norm(a)].append(a)
db=sqlite3.connect('file:lrclib.sqlite3?mode=ro',uri=True)
out=[];stats=[]
alt={'Parliament-Funkadelic':['parliament','funkadelic','parliamentfunkadelic','parliament funkadelic'],'Tony Bellotto':['tony bellotto','tony belotto','titas']}
t0=time.time()
for i,(sec,name) in enumerate(names):
    cands={norm(name)}
    m=re.match(r'(.*?)\s*\((.*)\)\s*$',name)
    if m: cands|={norm(m.group(1)),norm(m.group(2))}
    cands|={norm(x) for x in alt.get(name,[])} if name in alt else set()
    raws=[r for c in cands if c for r in byn.get(c,[])]
    if not raws: stats.append((sec,name,0,0,0,'NAO_ENCONTRADO'));continue
    ph=','.join('?'*len(raws))
    rows=db.execute(f"select t.id,t.name,t.name_lower,t.album_name,t.duration,l.has_plain_lyrics,l.has_synced_lyrics,l.instrumental from tracks t left join lyrics l on l.id=t.last_lyrics_id where t.artist_name_lower in ({ph})",raws).fetchall()
    g=collections.defaultdict(list)
    for r in rows: g[title_key(r[2])].append(r)
    cand=[]
    for k,rs in g.items():
        if not k: continue
        good=[r for r in rs if (r[5] or r[6]) and not r[7]]
        if not good: continue
        synced=any(r[6] for r in good)
        rep=sorted(good,key=lambda r:(-(r[6] or 0),-(r[5] or 0),len(r[2]),r[0]))[0]
        score=len(rs)+(5 if synced else 0)
        cand.append((score,rep,len(rs),synced))
    cand.sort(key=lambda x:(-x[0],x[1][2]))
    stats.append((sec,name,len(rows),len(g),len(cand),'OK'))
    for rank,(score,r,nv,sy) in enumerate(cand[:K],1):
        out.append((sec,name,rank,r[1],r[3],int(r[4]) if r[4] else '',r[0],nv,int(bool(sy)),int(bool(r[5]))))
    if i%25==0: print(i,name,len(rows),len(cand),round(time.time()-t0),'s',flush=True)
with open('../docs/data-model/artist-shortlist.csv','w',encoding='utf-8-sig',newline='') as f:
    w=csv.writer(f); w.writerow(['grupo','artista','rank','titulo','album','duracao_s','lrclib_track_id','versoes','tem_sincronizada','tem_letra_simples']); w.writerows(out)
with open('../docs/data-model/artist-stats.csv','w',encoding='utf-8-sig',newline='') as f:
    w=csv.writer(f); w.writerow(['grupo','artista','linhas_dump','titulos_distintos','titulos_com_letra','status']); w.writerows(stats)
print('artists ok',sum(1 for s in stats if s[5]=='OK'),'rows',len(out),'under K:',sum(1 for s in stats if s[5]=='OK' and s[4]<K))
