from common import *; import pickle, struct, io, json
from rasterio.features import rasterize; from rasterio.transform import Affine; from PIL import Image
from scipy.ndimage import zoom, gaussian_filter
AF=Affine(MP,0,X0,0,MP,Z0); rb=np.load(RAW+"../rb.npy"); E=pickle.load(open(RAW+"../edges.pkl","rb")); dem=dem_sampler()
def rs(sh,dt="uint8"): 
    sh=[s for s in sh if not s[0].is_empty]
    return rasterize(sh,out_shape=(MASK,MASK),transform=AF,dtype=dt) if sh else np.zeros((MASK,MASK),dt)
LU,gl=load("land_use",["geometry","class","subtype"]); LA,ga=load("land",["geometry","class","subtype"]); WA,gw=load("water",["geometry","class","subtype"]); IN,gi=load("infrastructure",["geometry","class","subtype"])
lc=LU["class"].to_pylist(); ac=LA["class"].to_pylist(); wc=WA["class"].to_pylist(); ic=IN["class"].to_pylist()
poly=lambda g:g.geom_type in("Polygon","MultiPolygon")
gv={"grass":215,"park":225,"garden":225,"flowerbed":235,"cemetery":200,"meadow":200,"orchard":210,"golf_course":230,"farmland":150,"allotments":150,"residential":110,"school":130,"kindergarten":150,"playground":120,"village_green":220}
big=sorted([(g,gv[c]) for g,c in zip(gl,lc) if c in gv and poly(g)],key=lambda s:-s[0].area)
big+=[(g,{"wood":250,"forest":250,"grassland":205,"scrub":225,"shrub":225,"wetland":220,"heath":200}[c]) for g,c in zip(ga,ac) if c in("wood","forest","grassland","scrub","shrub","wetland","heath") and poly(g)]
GR=rs(big)
pv={"retail","commercial","industrial","pedestrian","plaza","garages","parking","construction","railway","military"}
PV=rs([(g,170) for g,c in zip(gl,lc) if c in pv and poly(g)]+[(g,220) for g,c in zip(gi,ic) if c in("parking","runway","taxiway","apron","helipad") and poly(g)]+[(g.buffer(22 if c=="runway" else 11),220) for g,c in zip(gi,ic) if c in("runway","taxiway") and g.geom_type=="LineString"]+[(g,240) for g,c in zip(gl,lc) if c in("pitch","track") and poly(g)])
ww={"river":6,"canal":4,"stream":2.2,"drain":1.6,"ditch":1.2}
WT=rs([(g,255) for g,c in zip(gw,wc) if poly(g) and c not in("spring",)]+[(g.buffer(ww[c]/2+.6),255) for g,c in zip(gw,wc) if c in ww and g.geom_type=="LineString"])
# satellite greenness fills whatever OSM leaves blank
sat=np.asarray(Image.open(RAW+"../satnear.png")).astype(np.float32); gn=np.clip((sat[...,1]*2-sat[...,0]-sat[...,2])*5+60,0,210)*(sat.mean(2)<150)
gn=np.repeat(np.repeat(gn.astype("uint8"),4,0),4,1)
GR=np.where(GR==0,gn,GR); GR=np.where((PV>0)&(GR<215),30,GR)
rx=np.zeros_like(rb); 
M=np.dstack([GR,WT,PV]); print("mask ready",M.nbytes>>20)
import concurrent.futures as cf
pad=np.pad(M,((2,2),(2,2),(0,0)),mode="edge"); k=MASK//NC
def enc(i):
    z,x=divmod(i,NC); b=io.BytesIO(); a=pad[z*k:z*k+k+4,x*k:x*k+k+4]; Image.fromarray(a).save(b,"WEBP",quality=72,method=2); return b.getvalue()
with cf.ThreadPoolExecutor(4) as ex: L=list(ex.map(enc,range(NC*NC)))
off=np.cumsum([0]+[len(b) for b in L]).astype("<u4")
with open(OUT+"mask.bin","wb") as f: off.tofile(f); [f.write(b) for b in L]
# ---- props: type,x,z,angle/scale
rng=np.random.default_rng(3); PR=[]
def free(x,z,bad=(1,2),water=True):
    iy,ix=px(x,z); m=~np.isin(rb[iy,ix],bad); return m&(WT[iy,ix]==0) if water else m
def add(t,x,z,a=None,chk=True):
    x,z=np.asarray(x,float),np.asarray(z,float); a=rng.integers(0,256,len(x)) if a is None else np.broadcast_to(a,x.shape)
    m=(x>X0+2)&(x<X0+SIZE-2)&(z>Z0+2)&(z<Z0+SIZE-2)
    if chk: m&=free(x,z)
    t=np.broadcast_to(t,x.shape); PR.append(np.column_stack([t,x,z,a])[m])
def along(p,step,off,side,start=None):
    l=np.hypot(*np.diff(p,axis=0).T); s=np.r_[0,np.cumsum(l)]; t=np.arange(step*.5 if start is None else start,s[-1],step)
    if not len(t): return [np.zeros(0)]*3
    i=np.clip(np.searchsorted(s,t,"right")-1,0,len(l)-1); f=(t-s[i])/np.maximum(l[i],1e-6); d=(p[i+1]-p[i])/np.maximum(l[i],1e-6)[:,None]; q=p[i]+(p[i+1]-p[i])*f[:,None]
    return q[:,0]-d[:,1]*off*side,q[:,1]+d[:,0]*off*side,np.degrees(np.arctan2(d[:,0]*side,-d[:,1]*-side*-1))*0+np.arctan2(d[:,0],d[:,1])
ang=lambda h:((h/(2*np.pi))%1*256).astype(int)%256
for c,f,w,p,o in E:
    if o.max()>0 or c>8 or c==8: continue
    for sd in(1,-1):
        if c in(2,3,4,5,6,7) and not f&4:
            st={2:10,3:9,4:9,5:17,6:14,7:16}[c]; x,z,h=along(p,st,w/2+(3.2 if c<=4 else 2.2),sd)
            if len(x): x=x+rng.normal(0,.4,len(x)); z=z+rng.normal(0,.4,len(x)); keep=rng.random(len(x))<(.85 if c<=4 else .6); hi=dem(x,z); tt=np.where(rng.random(len(x))<.16,1,0); tt=np.where(hi>1450,2,tt); add(tt[keep],x[keep],z[keep])
        if c<=4 and (sd==1 or c<=3): x,z,h=along(p,36,w/2+1.0,sd,18); add(4,x,z,ang(h+(0 if sd==1 else np.pi)))
        if c in(6,7,4): 
            x,z,h=along(p,7.5,w/2+.95,sd,13); k=(rng.random(len(x))<(.13 if c!=4 else .08))
            if len(x)>3: k[-2:]=False; 
            add(7,x[k],z[k],ang(h[k]+(0 if sd==1 else np.pi)))
c=LA["class"].to_pylist()
tp=[g for g,k in zip(ga,ac) if k=="tree" and g.geom_type=="Point"]; add(0,[g.x for g in tp],[g.y for g in tp])
for g,k in zip(ga,ac):
    if k=="tree_row" and g.geom_type=="LineString": x,z,h=along(shapely.get_coordinates(g),6.5,0,1); add(np.where(rng.random()<.3,1,0),x,z)
def fill(g,dens,cap):
    a,b,c,d=g.bounds; A=(c-a)*(d-b); n=int(min(A*dens,cap*max(1,A/g.area)))
    if n<1: return None
    x,z=rng.uniform(a,c,n),rng.uniform(b,d,n); m=shapely.contains_xy(g,x,z); return x[m],z[m]
for g,k in list(zip(ga,ac))+list(zip(gl,lc)):
    if not poly(g): continue
    dn={"wood":1/110,"forest":1/110,"park":1/260,"garden":1/300,"cemetery":1/300,"orchard":1/70,"scrub":1/300,"grass":1/420,"allotments":1/900}.get(k)
    if not dn: continue
    g=g.intersection(shapely.box(X0,Z0,X0+SIZE,Z0+SIZE))
    if g.is_empty or not poly(g): continue
    big_=g.area>4e6
    r=fill(g,dn*(.45 if big_ else 1),60000)
    if r is None or not len(r[0]): continue
    x,z=r; hi=dem(x,z); t=np.where(hi+rng.normal(0,120,len(x))>1650,2,np.where(rng.random(len(x))<.1,1,0))
    if k=="scrub": t=np.full(len(x),3)
    m=hi<2850; add(t[m],x[m],z[m])
# private yards: fruit trees between houses
yd=[g for g,k in zip(gl,lc) if k=="residential" and poly(g)]
n=420000; x,z=rng.uniform(X0,X0+SIZE,n),rng.uniform(Z0,Z0+SIZE,n); iy,ix=px(x,z); near=np.zeros(n,bool)
for dx,dz in((9,0),(-9,0),(0,9),(0,-9)): a,b=px(x+dx,z+dz); near|=rb[a,b]==2
m=near&(GR[iy,ix]>75)&(PV[iy,ix]==0); add(0,x[m],z[m])
mt=shapely.STRtree([shapely.LineString(p) for c_,f,w,p,o in E if c_<=7]); ML=[(w,p) for c_,f,w,p,o in E if c_<=7]
for cls,t in(("traffic_signals",5),("bus_stop",6)):
    q=[g for g,k in zip(gi,ic) if k==cls and g.geom_type=="Point"]; j=mt.nearest(q)
    for g,a in zip(q,j):
        w,p=ML[a]; ls=shapely.LineString(p); s=ls.project(g); u=ls.interpolate(s); v=ls.interpolate(min(s+1,ls.length)); u0=ls.interpolate(max(0,min(s+1,ls.length)-1)); h=math.atan2(v.x-u0.x,v.y-u0.y); dx,dz=math.sin(h),math.cos(h)
        sd=1 if (-dz*(g.x-u.x)+dx*(g.y-u.y))>=0 or t==5 else -1; of=w/2+(1. if t==5 else 2.6)
        add(t,[u.x-dz*of*sd],[u.y+dx*of*sd],ang(np.array([h+(0 if sd==1 else math.pi)])),t==6)
P=np.concatenate(PR); ce=((P[:,2]-Z0)//CH*NC+(P[:,1]-X0)//CH).astype(int); o=np.lexsort((P[:,0],ce)); P,ce=P[o],ce[o]
off=np.r_[0,np.cumsum(np.bincount(ce,minlength=NC*NC))].astype("<u4"); rec=np.zeros(len(P),dtype=[("x","<u2"),("z","<u2"),("t","u1"),("a","u1")])
rec["x"]=((P[:,1]-X0)%CH*100).clip(0,65535); rec["z"]=((P[:,2]-Z0)%CH*100).clip(0,65535); rec["t"]=P[:,0]; rec["a"]=P[:,3]
with open(OUT+"props.bin","wb") as f: off.tofile(f); rec.tofile(f)
print("props",np.bincount(P[:,0].astype(int)),"max/chunk",np.diff(off).max())
for a,b,q in(("satnear","near.jpg",84),("satfar","far.jpg",84)): Image.open(RAW+f"../{a}.png").convert("RGB").save(OUT+b,quality=q)
# overview map for UI: 4096 px, class colours
lo=lambda a:a[::4,::4]; im=np.zeros((4096,4096,3),np.float32)+[38,42,48]; g=lo(GR)[...,None]/255.; im=im*(1-g*.55)+np.array([46,92,58])*g*.55; im[lo(rb)==2]=[74,80,90]; im[lo(WT)>0]=[40,110,170]
from PIL import ImageDraw
I=Image.fromarray(im.clip(0,255).astype("uint8")); dr=ImageDraw.Draw(I); C={0:((255,190,80),4),1:((255,190,80),4),2:((250,205,110),4),3:((225,215,180),3),4:((190,192,198),2),5:((150,154,162),1),6:((132,137,146),1),7:((120,124,132),1),8:((98,102,110),1),15:((150,90,160),1)}
for cc in(15,8,7,6,5,4,3,2,1,0):
    for c_,f,w,p,o in E:
        if c_==cc: dr.line([tuple(q) for q in (p-[X0,Z0])/8],fill=C[cc][0],width=C[cc][1])
I.save(OUT+"map.jpg",quality=86)
