import numpy as np, math, io, requests, concurrent.futures as cf, os
from PIL import Image
import rasterio; from rasterio.warp import reproject, Resampling; from rasterio.transform import from_origin
LAT0,LON0=43.2385,76.9455
KY=111132.954-559.822*math.cos(2*math.radians(LAT0))+1.175*math.cos(4*math.radians(LAT0)); KX=111412.84*math.cos(math.radians(LAT0))-93.5*math.cos(3*math.radians(LAT0))
# DEM mosaic
Z=12; n=2**Z
def tx(lon): return (lon+180)/360*n
def ty(lat): r=math.radians(lat); return (1-math.asinh(math.tan(r))/math.pi)/2*n
W=(LON0-49500/KX,LON0+49500/KX,LAT0-49500/KY,LAT0+49500/KY)
x0,x1=int(tx(W[0])),int(tx(W[1])); y0,y1=int(ty(W[3])),int(ty(W[2]))
M=np.zeros(((y1-y0+1)*256,(x1-x0+1)*256),np.float32)
def g(a):
    x,y=a; r=requests.get(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png"); r.raise_for_status()
    p=np.asarray(Image.open(io.BytesIO(r.content)).convert("RGB")).astype(np.float32); M[(y-y0)*256:(y-y0+1)*256,(x-x0)*256:(x-x0+1)*256]=p[...,0]*256+p[...,1]+p[...,2]/256-32768
with cf.ThreadPoolExecutor(16) as ex: list(ex.map(g,[(x,y) for x in range(x0,x1+1) for y in range(y0,y1+1)]))
from scipy.ndimage import map_coordinates
def dem(x,z): # local metres
    lon=LON0+x/KX; lat=LAT0-z/KY
    return map_coordinates(M,[((1-np.arcsinh(np.tan(np.radians(lat)))/np.pi)/2*n-y0)*256-.5,((lon+180)/360*n-x0)*256-.5],order=1,mode="nearest")
X,Zz=np.meshgrid(-17400+np.arange(0,1025*2-1)*16.,-16400+np.arange(0,1025*2-1)*16.)
np.save("dem16.npy",dem(X,Zz)); 
X,Zz=np.meshgrid(-48000+np.arange(513)*187.5,-48000+np.arange(513)*187.5); np.save("far.npy",dem(X,Zz))
X,Zz=np.meshgrid(-48000+(np.arange(2048)+.5)*46.875,-48000+(np.arange(2048)+.5)*46.875); np.save("far2k.npy",dem(X,Zz))
print("dem",M.min(),M.max(),M.shape)
b="/vsicurl/https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/43/T/"
src=[b+"FJ/2025/7/S2C_43TFJ_20250703_0_L2A/TCI.tif",b+"FH/2025/7/S2C_43TFH_20250723_0_L2A/TCI.tif"]
from rasterio.transform import Affine
from rasterio.vrt import WarpedVRT
def sat(name,x,z,size,px):
    dst=np.zeros((3,px,px),np.uint8); s=size/px
    T=Affine(s/KX,0,LON0+x/KX,0,-s/KY,LAT0-z/KY)
    for f in src:
        with rasterio.open(f) as r, WarpedVRT(r,crs="EPSG:4326",transform=T,width=px,height=px,resampling=Resampling.bilinear,src_nodata=0,nodata=0) as v:
            d=v.read(); m=d.max(0)>0; dst[:,m]=d[:,m]
    Image.fromarray(dst.transpose(1,2,0)).save(name); print(name,(dst.max(0)==0).mean())
sat("satnear.png",-17400,-16400,32768,4096); sat("satfar.png",-48000,-48000,96000,4096)
