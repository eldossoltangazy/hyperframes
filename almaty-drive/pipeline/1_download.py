import pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.fs as fs, pyarrow.parquet as pq, os, sys, time
REL="overturemaps-us-west-2/release/2026-12-16.0/"
px=os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
fs.initialize_s3(fs.S3LogLevel.Error)
s3=fs.S3FileSystem(anonymous=True,region="us-west-2",proxy_options=px,tls_ca_file_path="/root/.ccr/ca-bundle.crt")
B=(76.70,43.08,77.13,43.40)
for th,ty in [("transportation","segment"),("transportation","connector"),("base","land_use"),("base","water"),("base","land"),("base","infrastructure"),("places","place"),("buildings","building"),("divisions","division_area")]:
    t=time.time(); out=f"raw/{ty}.parquet"
    if os.path.exists(out): continue
    try:
        d=ds.dataset(REL+f"theme={th}/type={ty}/",filesystem=s3,format="parquet")
        f=(pc.field("bbox","xmin")<B[2])&(pc.field("bbox","xmax")>B[0])&(pc.field("bbox","ymin")<B[3])&(pc.field("bbox","ymax")>B[1])
        tb=d.to_table(filter=f); pq.write_table(tb,out); print(ty,tb.num_rows,round(time.time()-t),flush=True)
    except Exception as e: print(ty,"ERR",str(e)[:300],flush=True)
