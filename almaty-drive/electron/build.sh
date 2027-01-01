#!/bin/sh
# Portable desktop build from the official Electron archive. TARGET: win32-x64 (default), linux-x64, darwin-arm64 ...
set -e; cd "$(dirname "$0")"; V=${ELECTRON:-33.4.11}; T=${TARGET:-win32-x64}; C=../.cache/electron; O=../release/AlmatyDrive-$T; mkdir -p $C ../release; Z=$C/electron-v$V-$T.zip
U=https://github.com/electron/electron/releases/download/v$V
[ -f $Z ] || curl -fsSL -o $Z $U/electron-v$V-$T.zip
curl -fsSL $U/SHASUMS256.txt | grep "electron-v$V-$T.zip" | sed "s| \*.*| $Z|; s|  *| |; s| |  |" | sha256sum -c -
rm -rf $O; mkdir -p $O; unzip -q $Z -d $O; A=$O/resources/app; rm -f $O/resources/default_app.asar; mkdir -p $A; cp main.cjs icon.png $A/; cp -r ../dist $A/www
echo '{"name":"almaty-drive","productName":"Almaty Drive","version":"1.0.0","main":"main.cjs"}' > $A/package.json
[ -f $O/electron.exe ] && mv $O/electron.exe "$O/AlmatyDrive.exe"; [ -f $O/electron ] && mv $O/electron $O/AlmatyDrive
# keep only the locales we need
find $O/locales -name '*.pak' ! -name 'en-US.pak' ! -name 'ru.pak' ! -name 'kk.pak' -delete 2>/dev/null || true
ls $O | head -20; du -sh $O
