import re,sqlite3,unicodedata,sys,collections
sys.stdout.reconfigure(encoding='utf8')
def strip(s): return ''.join(c for c in unicodedata.normalize('NFKD',s) if not unicodedata.combining(c))
def norm(s):
    s=strip(s.lower()); s=re.sub(r"[^\w\s]","",s); return re.sub(r"\s+"," ",s).strip()
names=[];sec=None
for l in open('../500_cantores_bandas_mundiais_com_brasileiros.md',encoding='utf8'):
    if l.startswith('## '): sec=l[3:].strip()
    m=re.match(r'\d+\.\s+(.*)',l)
    if m: names.append((sec,m.group(1).strip()))
db=sqlite3.connect('catalog.sqlite3')
agg=collections.Counter(); variants=collections.defaultdict(list)
for a,n in db.execute("select a,n from artist_counts"):
    k=norm(a or ''); agg[k]+=n
res=[];miss=[]
for s,n in names:
    k=norm(n); (res if agg[k] else miss).append((s,n,agg[k]))
print('found',len(res),'missing',len(miss)); print('missing:',[n for _,n,_ in miss])
print('lowest:',sorted(res,key=lambda x:x[2])[:12]); print('top:',sorted(res,key=lambda x:-x[2])[:12])
print('total tracks of found artists:',sum(x[2] for x in res))
