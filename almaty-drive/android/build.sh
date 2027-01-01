#!/bin/sh
# APK without the Android SDK: apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java
set -e; cd "$(dirname "$0")"; JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}; rm -rf out; mkdir -p out/cls out/assets ../release
cp -r ../dist out/assets/www
javac -nowarn -source 8 -target 8 -bootclasspath "$JAR" -d out/cls src/kz/almatydrive/*.java 
(cd out/cls && dalvik-exchange --dex --min-sdk-version=24 --output=../classes.dex .)
aapt package -f -M AndroidManifest.xml -S res -A out/assets -I "$JAR" -0 bin -0 jpg -0 arsc -F out/raw.apk
(cd out && aapt add raw.apk classes.dex >/dev/null)
zipalign -f -p 4 out/raw.apk out/aligned.apk
KS=${KEYSTORE:-$HOME/.almaty-drive.keystore}; PW=${KEYSTORE_PASS:-almatydrive}
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass "$PW" -keypass "$PW" -alias game -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Almaty Drive" 2>/dev/null
apksigner sign --ks "$KS" --ks-pass "pass:$PW" --out ../release/AlmatyDrive.apk out/aligned.apk
apksigner verify --verbose ../release/AlmatyDrive.apk 2>/dev/null | head -4; ls -la ../release
