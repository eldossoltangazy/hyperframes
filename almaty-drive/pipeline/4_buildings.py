from common import *; import pickle, struct, zlib
from rasterio.features import rasterize; from rasterio.transform import from_origin, Affine
E=pickle.load(open(RAW+"../edges.pkl","rb")); AF=Affine(MP,0,X0,0,MP,Z0)
rl=[shapely.LineString(p) for c,f,w,p,o in E if c<=8]; rw=np.array([w for c,f,w,p,o in E if c<=8]); rc=np.array([c for c,f,w,p,o in E if c<=8])
road=rasterize(((g.buffer(w/2+.3,quad_segs=2),1) for g,w in zip(rl,rw)),out_shape=(MASK,MASK),transform=AF,dtype="uint8")
T,G=load("building",["geometry","names","class","subtype","height","num_floors","sources","is_underground","min_height"])
col={k:T[k].to_pylist() for k in T.column_names if k!="geometry"}; osm=np.array([s[0]["dataset"]=="OpenStreetMap" for s in col["sources"]])
c0=shapely.centroid(G); X,Z=shapely.get_x(c0),shapely.get_y(c0); A=shapely.area(G)
ok=(X>X0+30)&(X<X0+SIZE-30)&(Z>Z0+30)&(Z<Z0+SIZE-30)&(A>12)&~np.array([bool(u) for u in col["is_underground"]])&~np.array([c in("roof","carport","shelter") for c in col["class"]])&(shapely.get_type_id(G)==3)
t=shapely.STRtree(rl); bi,ri=t.query(G,predicate="intersects"); cross=np.zeros(len(G),bool); major=np.zeros(len(G),bool); cross[bi]=1; major[bi[rc[ri]<=7]]=1
ok&=~(cross&~osm); ok&=~(major&(A<700))
# ML footprints whose centre lies on asphalt are misregistered
iy,ix=px(X,Z); ok&=~((road[iy,ix]>0)&~osm)
rect=shapely.oriented_envelope(shapely.simplify(G,.3)); rp=np.array([ (lambda q:(math.dist(q[0],q[1]),math.dist(q[1],q[2])) if len(q)>3 else (1,1))(shapely.get_coordinates(r)) for r in rect]); wd=rp.min(1); ln=rp.max(1)
nf=np.array([f or 0 for f in col["num_floors"]]); H=np.array([h or 0. for h in col["height"]],float); cl=col["class"]; st=col["subtype"]
apt=np.array([c=="apartments" for c in cl]); 
from scipy.spatial import cKDTree
kn=np.where((apt|(nf>=4))&(nf>0)&(A>250))[0]; kt=cKDTree(np.column_stack([X[kn],Z[kn],ln[kn]*3])); dd,nn=kt.query(np.column_stack([X,Z,ln*3]),distance_upper_bound=450)
rng=np.random.default_rng(7); rnd=rng.random(len(G))
style=np.zeros(len(G),int)
for i in np.where(ok)[0]:
    c,s,a=cl[i],st[i],A[i]; f=nf[i]; h=H[i]; near=nf[kn[nn[i]]] if nn[i]<len(kn) else 0
    slab=ln[i]>32 and 9<wd[i]<19 and a>380
    if c=="apartments" or (c in("residential","dormitory") and a>300) or (c is None and slab and near and s is None and osm[i]):
        f=f or near or 5; style[i]=1 if f<=5 else 2 if f<=10 else 3; fh=3.05
    elif c in("school","kindergarten","college","university","hospital","public","government","library") or s in("education","medical","civic"): f=f or (2 if c=="kindergarten" else 3 if c=="school" else 4); style[i]=7; fh=3.6
    elif c in("office","hotel") or (c=="commercial" and f>=5): f=f or (5 if a>500 else 3); style[i]=4; fh=3.6
    elif c in("industrial","warehouse","hangar","garages","storage_tank","service","garage") or s in("industrial","transportation","agricultural"): f=f or (1 if a<400 else 2); style[i]=5; fh=3.2 if a<400 else 4.5
    elif c in("retail","commercial","supermarket","kiosk") or s=="commercial": f=f or (1 if a<250 else 2); style[i]=6; fh=4.2
    elif a<330: f=f or (2 if a>120 and rnd[i]<.38 else 1); style[i]=0; fh=3.0
    elif f>=12: style[i]=3; fh=3.1
    elif f>=4: style[i]=2 if f>5 else 1; fh=3.05
    elif a<1200: f=f or 2; style[i]=6 if rnd[i]<.5 else 7; fh=3.5
    else: f=f or 2; style[i]=5 if rnd[i]<.6 else 6; fh=4.3
    if h<=0 or (h<4 and nf[i]>=3): H[i]=f*fh+.6+(rnd[i]*.5)
    if style[i]==0 and H[i]>9: style[i]=6
    if H[i]>38 and style[i] not in(4,): style[i]=3
# hand-checked heights for well-known buildings
def near(lat,lon): x,z=(lon-LON0)*KX,(LAT0-lat)*KY; d=np.hypot(X-x,Z-z); d[~ok]=1e9; return int(np.argmin(d))
def put(lat,lon,h,s): i=near(lat,lon); H[i]=h; style[i]=s; return i
for a in[(43.21925,76.92936,162,4),(43.23721,76.91533,100,4),(43.21856,76.92791,22,6),(43.23632,76.94572,38,7),(43.24866,76.94579,24,7),(43.24583,76.95315,26,7),(43.24323,76.95940,20,7),(43.23588,76.95074,22,7),(43.23344,76.95674,28,6),(43.20173,76.89212,22,6),(43.26229,76.94140,24,6),(43.34102,76.94895,17,7),(43.27377,76.93918,17,7),(43.34852,77.01212,24,4),(43.34660,77.01209,18,7),(43.24143,76.94313,20,7),(43.24167,76.91789,24,7),(43.28716,76.99019,26,4),(43.26377,76.81755,24,4),(43.23337,76.94563,24,7)]: put(*a)
for a in[(43.24473,76.95774),(43.25878,76.95316),(43.26831,76.95310),(43.15754,77.05900)]: put(*a,12,8)  # replaced by hand-made models
idx=np.where(ok)[0]; cell=((Z[idx]-Z0)//CH*NC+(X[idx]-X0)//CH).astype(int)
buf=[bytearray() for _ in range(NC*NC)]; cnt=np.zeros(NC*NC,int); polys=[]
def parts(g):
    g=shapely.simplify(g,.45)
    if g.is_empty or g.geom_type!="Polygon": return []
    holes=[h for h in g.interiors if shapely.Polygon(h).area>60]
    if not holes: return [shapely.Polygon(g.exterior)]
    g=shapely.Polygon(g.exterior,holes); out=[g]
    for h in holes:
        x=h.centroid.x; n=[]
        for q in out:
            a,b,c,d=q.bounds
            for bx in(shapely.box(a-1,b-1,x,d+1),shapely.box(x,b-1,c+1,d+1)) if a<x<c else (shapely.box(a-1,b-1,c+1,d+1),):
                r=q.intersection(bx); n+= [u for u in getattr(r,"geoms",[r]) if u.geom_type=="Polygon" and u.area>4]
        out=n
    return [shapely.Polygon(q.exterior) for q in out]
for i,c in zip(idx,cell):
    ox,oz=X0+(c%NC)*CH,Z0+(c//NC)*CH; polys.append((G[i],1))
    for q in parts(G[i]):
        p=shapely.get_coordinates(q)[:-1]
        if len(p)<3 or len(p)>250: continue
        if shapely.Polygon(p).exterior.is_ccw is False: p=p[::-1]
        d=np.clip(((p-[ox,oz])*10).round(),-32768,32767).astype("<i2")
        buf[c]+=struct.pack("<BBHBB",len(p),style[i],int(min(H[i],400)*10),int(rnd[i]*255),1 if major[i] or cross[i] else 0)+d.tobytes(); cnt[c]+=1
off=np.cumsum([0]+[len(b) for b in buf]).astype("<u4")
with open(OUT+"buildings.bin","wb") as f: off.tofile(f); [f.write(b) for b in buf]
bm=rasterize(polys,out_shape=(MASK,MASK),transform=AF,dtype="uint8",all_touched=True)
np.save(RAW+"../rb.npy",np.where(bm>0,2,road).astype("uint8"))
print("buildings",len(idx),"bytes",off[-1],"max/chunk",cnt.max(),"styles",np.bincount(style[idx]))
