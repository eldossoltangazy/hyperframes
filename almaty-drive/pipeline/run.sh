#!/bin/sh
# Rebuilds public/data from open data (Overture/OSM, Terrarium DEM, Sentinel-2).
set -e; cd "$(dirname "$0")"; W=${W:-../.cache}; mkdir -p $W/raw ../public/data; W=$(cd $W&&pwd); export RAW=$W/raw/ OUT=$(cd ../public/data&&pwd)/ PYTHONPATH=$PWD
(cd $W && python3 $OLDPWD/1_download.py && python3 $OLDPWD/2_raster.py)
python3 3_roads.py; python3 4_buildings.py; python3 5_areas.py
