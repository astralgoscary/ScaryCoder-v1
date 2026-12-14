#!/bin/bash
set -eu
cd "$(dirname "$0")"
: "${SDK:?set SDK directory}" "${STORE:?set keystore path}" "${PASS:?set keystore password}"
export PASS
tools="${BUILD_TOOLS:-$SDK/android-14}"
jar="$SDK/android-34/android.jar"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
java -jar "$SDK/ecj.jar" -8 -proc:none -bootclasspath "$jar:$tools/core-lambda-stubs.jar" -d "$tmp" Main.java WorkspaceFiles.java SyntaxCheck.java BuildBridge.java ModelStore.java
"$tools/d8" --classpath "$tools/core-lambda-stubs.jar" --min-api 26 --lib "$jar" --output "$tmp" "$tmp"/app/scarycoder/studio/*.class
manifest=AndroidManifest.xml
if [[ ${PREVIEW:-0} == 1 ]]; then
  manifest="$tmp/AndroidManifest.xml"
  sed 's/package="app.scarycoder.studio"/package="app.scarycoder.studio.coder15"/;s/android:label="ScaryCoder"/android:label="ScaryCoder Studio Preview"/' AndroidManifest.xml >"$manifest"
fi
"$tools/aapt" package -f -M "$manifest" -S res -A assets -I "$jar" -F "$tmp/raw.apk"
zip -qj "$tmp/raw.apk" "$tmp/classes.dex"
mkdir -p "$tmp/assets" "$tmp/lib/arm64-v8a"
cp native/libcoder.so native/libscarysyntax.so "$tmp/lib/arm64-v8a/"
cp native/THIRD-PARTY-SYNTAX.txt "$tmp/assets/"
cp native/adapter-v2.bin "$tmp/assets/adapter.bin"
if [[ -s native/build-adapter.bin ]]; then cp native/build-adapter.bin "$tmp/assets/build-adapter.bin"; else : >"$tmp/assets/build-adapter.bin"; fi
if [[ -s native/minecraft-adapter.bin ]]; then cp native/minecraft-adapter.bin "$tmp/assets/minecraft-adapter.bin"; else : >"$tmp/assets/minecraft-adapter.bin"; fi
for f in web algo convert filter filter-test; do : >"$tmp/assets/$f.bin"; done
mkdir -p "$tmp/assets/model-one"
cp native/model-one/{adapter,algo,convert,filter,web}.bin "$tmp/assets/model-one/"
(cd "$tmp" && zip -q raw.apk lib/arm64-v8a/*.so assets/*.bin assets/model-one/*.bin assets/THIRD-PARTY-SYNTAX.txt)
"$tools/zipalign" -P 16 4 "$tmp/raw.apk" "$tmp/app.apk"
"$tools/apksigner" sign --ks "$STORE" --ks-pass env:PASS --out "${OUTPUT_APK:-ScaryCoder.apk}" "$tmp/app.apk"
"$tools/apksigner" verify --verbose "${OUTPUT_APK:-ScaryCoder.apk}"
