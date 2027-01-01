# road graph + bridge heights + smoothed DEM
from common import *; import json, heapq, collections
from scipy.ndimage import gaussian_filter, sobel
d=np.load(RAW+"../dem16.npy"); sm=gaussian_filter(d,7); gx,gz=sobel(sm,1)/128,sobel(sm,0)/128; sl=np.hypot(gx,gz)
WS=np.clip((sl-.07)/.12,0,1); WS=gaussian_filter(WS,4); D=(sm*(1-WS)+gaussian_filter(d,2)*WS)[::2,::2]
F=np.load(RAW+"../far.npy"); (np.clip(F*10,0,65535)).astype("<u2").tofile(OUT+"far.bin")
CL=["motorway","trunk","primary","secondary","tertiary","unclassified","residential","living_street","service","track","pedestrian","footway","cycleway","path","steps","rail"]
W2={0:12,1:12,2:16,3:13,4:9.5,5:7,6:7,7:6,8:4.5,9:3.5,10:5,11:2.2,12:2.5,13:1.6,14:2.5,15:3.2}; W1={0:11.5,1:11.5,2:11,3:10,4:8,5:5.5,6:5.5,7:5,8:4}
T,G=load("segment"); R=T.to_pylist()
names=[["",""]]; nid={}
def name(n):
    if not n or not n["primary"]: return 0
    c=dict(n["common"] or []); k=(c.get("kk") or n["primary"], c.get("ru") or n["primary"])
    if k not in nid: nid[k]=len(names); names.append(list(k))
    return nid[k]
edges=[]; conn={}; lines=[]
def inside(rs,key,val,t):
    for r in rs or []:
        ok=(val in r["values"]) if key=="values" else True
        if ok and (r["between"] is None or r["between"][0]-1e-6<=t<=r["between"][1]+1e-6): return r.get("value",1)
    return 0
for r,g in zip(R,G):
    c="rail" if r["subtype"]=="rail" and r["class"] in("standard_gauge","tram","narrow_gauge") else r["class"]
    if c=="unknown": c="service"
    if c not in CL or (r["subtype"]=="rail" and c!="rail"): continue
    c=CL.index(c); p=shapely.get_coordinates(g); L=shapely.length(g)
    if L<.5: continue
    d=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]/L
    ow=0
    for a in r["access_restrictions"] or []:
        w=a["when"] or {}
        if a["access_type"]=="denied" and w.get("heading") and not w.get("mode") and not w.get("vehicle") and not w.get("using"): ow=1 if w["heading"]=="backward" else -1
    br=[x for x in (r["road_flags"] or [])+(r["rail_flags"] or []) if "is_bridge" in x["values"]]
    cs=sorted((k["at"],k["connector_id"]) for k in r["connectors"])
    cuts={k[0] for k in cs}|{b for x in br if x["between"] for b in x["between"]}|{0.,1.}
    t=np.array(sorted(set(d.tolist())|cuts)); t=t[np.r_[True,np.diff(t)>1e-7]]
    P=np.column_stack([np.interp(t,d,p[:,0]),np.interp(t,d,p[:,1])])
    B=np.array([1 if br and inside(br,"values","is_bridge",(t[i]+t[i+1])/2) else 0 for i in range(len(t)-1)],int) if br else np.zeros(len(t)-1,int)
    lv=max(1,int(max([x["value"] or 0 for x in r["level_rules"] or []]+[1]))) if br else 0
    unp=any((x["value"] or "") in("unpaved","gravel","dirt") for x in r["road_surface"] or [])
    fl=(4 if r["subclass"]=="link" else 0)|(8 if unp else 0)
    wd=(W1.get(c) if ow else None) or W2[c]
    if fl&4: wd=6.5
    if r["subclass"] in("alley","parking_aisle","driveway"): wd=3.6
    idx=[int(np.argmin(abs(t-k[0]))) for k in cs]
    for (i,j,a,b) in zip(idx,idx[1:],cs,cs[1:]):
        if j<=i: continue
        q=P[i:j+1]; 
        if not((q[:,0]>X0+5)&(q[:,0]<X0+SIZE-5)&(q[:,1]>Z0+5)&(q[:,1]<Z0+SIZE-5)).all(): continue
        bb=B[i:j]; A,Bn=a[1],b[1]
        conn.setdefault(A,q[0]); conn.setdefault(Bn,q[-1])
        e=dict(c=c,f=fl|(1 if ow else 0),w=wd,n=name(r["names"]),p=q,b=bb*lv,A=A,B=Bn)
        if ow<0: e["p"]=q[::-1]; e["b"]=e["b"][::-1]; e["A"],e["B"]=Bn,A
        edges.append(e)
print("edges",len(edges))
# grade hillside roads: terrain next to the carriageway takes the road's own height, so lanes are level across
from scipy.ndimage import map_coordinates; from scipy.spatial import cKDTree
RP=[];RH=[]
for e in edges:
    if e["c"]>7: continue
    p=e["p"]; l=np.r_[0,np.cumsum(np.hypot(*np.diff(p,axis=0).T))]; t=np.linspace(0,l[-1],max(2,int(l[-1]/8)+1)); q=np.column_stack([np.interp(t,l,p[:,0]),np.interp(t,l,p[:,1])]); RP.append(q)
RP=np.concatenate(RP); RH=map_coordinates(D,[(RP[:,1]-Z0)/32,(RP[:,0]-X0)/32],order=1,mode="nearest")
kt=cKDTree(RP); gj,gi=np.nonzero(WS[::2,::2]>.02); gp=np.column_stack([X0+gi*32.,Z0+gj*32.]); dd,nn=kt.query(gp,k=6,distance_upper_bound=75)
ok=np.isfinite(dd[:,0]); wt=np.where(np.isfinite(dd),1/(dd+4)**3,0); hh=(wt*np.r_[RH,0][np.minimum(nn,len(RH))]).sum(1)/np.maximum(wt.sum(1),1e-12); k=np.clip((72-dd[:,0])/34,0,1)*np.clip(WS[::2,::2][gj,gi]*3,0,1); k=np.where(ok,k,0)
D[gj,gi]=D[gj,gi]*(1-k)+np.where(ok,hh,0)*k
print("graded cells",int((k>.5).sum())); np.save(RAW+"../dem_s.npy",D); (np.clip(D*10,0,65535)).astype("<u2").tofile(OUT+"dem.bin")
# which bridge runs really pass over another road/rail
LS=[shapely.LineString(e["p"]) for e in edges]; tree=shapely.STRtree(LS); nb=0
for i,e in enumerate(edges):
    e["o"]=np.zeros(len(e["p"]))
    if not e["b"].any(): continue
    k=0; n=len(e["b"])
    while k<n:
        if not e["b"][k]: k+=1; continue
        m=k
        while m<n and e["b"][m]: m+=1
        sub=shapely.LineString(e["p"][k:m+1]); lev=e["b"][k:m].max(); over=0
        for j in tree.query(sub,predicate="intersects"):
            o=edges[j]
            if j==i or {o["A"],o["B"]}&{e["A"],e["B"]} or (o["c"]>=11 and o["c"]!=15 and e["c"]<9): continue
            ob=o["b"].max() if len(o["b"]) else 0
            if ob<lev: over=max(over,lev-0)
        e["over"]=over
        k=m
    if e.get("over"): nb+=1
# connect bridge runs: a bridge edge adjacent to an "over" bridge edge is lifted too
adj=collections.defaultdict(list)
for i,e in enumerate(edges): adj[e["A"]].append(i); adj[e["B"]].append(i)
st=[i for i,e in enumerate(edges) if e.get("over")]
while st:
    i=st.pop()
    for c in(edges[i]["A"],edges[i]["B"]):
        for j in adj[c]:
            o=edges[j]
            if o["b"].any() and not o.get("over") and (o["c"]<=10)==(edges[i]["c"]<=10): o["over"]=edges[i]["over"]; st.append(j)
print("overpasses",nb)
# densify near bridges, then relax a 6.5% ramp through the graph
bt=shapely.STRtree([LS[i] for i,e in enumerate(edges) if e.get("over")]); near=set(bt.query(LS,predicate="dwithin",distance=230)[0].tolist())
def dens(e,s=10.):
    p=e["p"];b=e["b"];P=[p[0]];B=[]
    for k in range(len(b)):
        m=max(1,int(np.ceil(np.hypot(*(p[k+1]-p[k]))/s)))
        for q in range(1,m+1): P.append(p[k]+(p[k+1]-p[k])*q/m); B.append(b[k])
    e["p"]=np.array(P);e["b"]=np.array(B)
for i in near: dens(edges[i])
for grp in(lambda c:c<=10,lambda c:c in(11,12,13,14),lambda c:c==15):
    H={};q=[];V={};nbm=collections.defaultdict(list); S=.065 if grp(0) else (.3 if grp(11) else .03)
    for i in near:
        e=edges[i]
        if not grp(e["c"]): continue
        n=len(e["p"]); ids=[e["A"]]+[(i,k) for k in range(1,n-1)]+[e["B"]]; V[i]=ids; l=np.hypot(*np.diff(e["p"],axis=0).T)
        for k in range(n-1): nbm[ids[k]].append((ids[k+1],l[k])); nbm[ids[k+1]].append((ids[k],l[k]))
        if e.get("over"):
            for k in range(n-1):
                if e["b"][k]:
                    h=6.3*min(3,e["b"][k])
                    for v in(ids[k],ids[k+1]):
                        if h>H.get(v,0): H[v]=h
    q=[(-h,str(v),v) for v,h in H.items()]; heapq.heapify(q)
    while q:
        h,_,v=heapq.heappop(q)
        if -h<H[v]-1e-9: continue
        for u,l in nbm[v]:
            n=-h-l*S
            if n>.05 and n>H.get(u,0): H[u]=n; heapq.heappush(q,(-n,str(u),u))
    for i,ids in V.items(): edges[i]["o"]=np.array([H.get(v,0) for v in ids])
for e in edges:
    if len(e["o"])!=len(e["p"]): e["o"]=np.zeros(len(e["p"]))
    if not e.get("over"): e["b"]=np.zeros(len(e["b"]),int)
# edges at a node end up with one shared height (foot/motor mixes stay separate)
cid={k:i for i,k in enumerate(conn)}
N=np.array([conn[k] for k in cid]); ne=len(edges)
s=np.cumsum([0]+[len(e["p"]) for e in edges])
with open(OUT+"roads.bin","wb") as f:
    np.array([0x52,ne,len(N),s[-1]],"<u4").tofile(f)
    (N*10).round().astype("<i4").tofile(f)
    np.array([[cid[e["A"]],cid[e["B"]]] for e in edges],"<u4").tofile(f)
    s.astype("<u4").tofile(f); (np.concatenate([e["p"] for e in edges])*10).round().astype("<i4").tofile(f)
    np.array([e["n"] for e in edges],"<u2").tofile(f)
    for k in "c","f": np.array([e[k] for e in edges],"u1").tofile(f)
    np.array([e["w"]*10 for e in edges]).round().astype("u1").tofile(f)
    np.concatenate([e["o"]*10 for e in edges]).clip(0,255).round().astype("u1").tofile(f)
    np.concatenate([np.r_[e["b"]>0,0] for e in edges]).astype("u1").tofile(f)
json.dump(names,open(OUT+"names.json","w"),ensure_ascii=False,separators=(",",":"))
import pickle; pickle.dump([(e["c"],e["f"],e["w"],e["p"],e["o"]) for e in edges],open(RAW+"../edges.pkl","wb"))
print("nodes",len(N),"pts",s[-1],"names",len(names),"maxoff",max(e["o"].max() for e in edges))
