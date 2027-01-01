import math, os, numpy as np, shapely, pyarrow.parquet as pq
RAW=os.environ.get("RAW","raw/"); OUT=os.environ.get("OUT","../public/data/")
LAT0,LON0=43.2385,76.9455
KY=111132.954-559.822*math.cos(2*math.radians(LAT0))+1.175*math.cos(4*math.radians(LAT0))
KX=111412.84*math.cos(math.radians(LAT0))-93.5*math.cos(3*math.radians(LAT0))
X0,Z0,SIZE=-17400,-16400,32768           # play square, metres (x east, z south)
CH=512; NC=SIZE//CH; MASK=16384; MP=SIZE/MASK
def proj(a): return np.column_stack([(a[:,0]-LON0)*KX,(LAT0-a[:,1])*KY])
def load(t,cols=None):
    T=pq.read_table(RAW+t+".parquet",columns=cols); g=shapely.transform(shapely.from_wkb(T["geometry"].to_numpy(zero_copy_only=False)),proj)
    return T,g
def px(x,z): return np.clip(((z-Z0)/MP).astype(int),0,MASK-1),np.clip(((x-X0)/MP).astype(int),0,MASK-1)
def dem_sampler():
    D=np.load(RAW+"../dem_s.npy")
    from scipy.ndimage import map_coordinates
    return lambda x,z: map_coordinates(D,[(np.asarray(z)-Z0)/32,(np.asarray(x)-X0)/32],order=1,mode="nearest")
