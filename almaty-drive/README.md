# Almaty Drive

An offline 3D driving game set in Almaty, built from open map data and packaged as an Android APK and a Windows app. It is a standalone project: nothing else in this repository depends on it.

- Real streets, building footprints, parks, rivers and terrain over a 32.8 × 32.8 km square, up to Medeu and Shymbulak
- Car, motorcycle, helicopter and horse
- Free ride, taxi, five races, police chase
- Traffic, parked cars and pedestrians
- Day and night, rain, snow, fog
- Kazakh and Russian interface

There is no multiplayer or voice chat: both need a server.

## Build

Needs Node 20+ and Python 3.11+ (numpy, scipy, shapely, pyarrow, rasterio, pillow).

```bash
npm install
sh pipeline/run.sh        # download open data and write public/data (about 75 MB, not in git)
sh tools/car.sh           # download and prepare the sports car model (not in git)
node build.mjs            # write dist/
node serve.mjs            # play in a browser at http://127.0.0.1:5180
sh android/build.sh       # release/AlmatyDrive.apk
sh electron/build.sh      # release/AlmatyDrive-win32-x64 (TARGET=linux-x64 for Linux)
```

`android/build.sh` does not need the Android SDK; the Ubuntu packages it uses are listed at its top. It signs with `~/.almaty-drive.keystore`, creating it when missing. Keep that file and set `KEYSTORE_PASS`: Android only installs an update over an existing copy when both have the same signature.

## Data and accuracy

| Data                                 | Source                                                             | Licence                            |
| ------------------------------------ | ------------------------------------------------------------------ | ---------------------------------- |
| Streets, buildings, land use, places | Overture Maps 2026-12-16.0 (OpenStreetMap contributors, Microsoft) | ODbL / CDLA                        |
| Terrain height                       | Terrain Tiles on AWS (Terrarium)                                   | see the dataset's attribution page |
| Satellite colour                     | Copernicus Sentinel-2, July 2025                                   | Copernicus open licence            |

Street positions and building outlines come from the map data. Most facades are generated, heights missing from the data are estimated, and street trees, parked cars, pavements and shop signs are placed by rule. A few landmarks are modelled by hand in `src/landmarks.js`.
