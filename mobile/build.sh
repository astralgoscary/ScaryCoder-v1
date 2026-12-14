#!/bin/bash
set -eu
cd "$(dirname "$0")"
: "${SDK:?set SDK directory}" "${STORE:?set keystore path}" "${PASS:?set keystore password}"
export PASS
: "${MODEL:?set path to Qwen GGUF}"
echo "1d9614638d18024d0fbb36575a15f1302a3adf044df10345688ec4f6e1c4ff32  $MODEL" | sha256sum --check
tools="${BUILD_TOOLS:-$SDK/android-14}"
jar="$SDK/android-34/android.jar"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
java -jar "$SDK/ecj.jar" -8 -proc:none -bootclasspath "$jar:$tools/core-lambda-stubs.jar" -d "$tmp" Main.java
"$tools/d8" --classpath "$tools/core-lambda-stubs.jar" --min-api 26 --lib "$jar" --output "$tmp" "$tmp"/app/scarycoder/studio/*.class
manifest=AndroidManifest.xml
if [[ ${PREVIEW:-0} == 1 ]]; then
  manifest="$tmp/AndroidManifest.xml"
  sed 's/package="app.scarycoder.studio"/package="app.scarycoder.studio.preview"/;s/android:label="ScaryCoder"/android:label="ScaryCoder Preview"/' AndroidManifest.xml >"$manifest"
fi
"$tools/aapt" package -f -M "$manifest" -S res -A assets -I "$jar" -F "$tmp/raw.apk"
zip -qj "$tmp/raw.apk" "$tmp/classes.dex"
mkdir -p "$tmp/assets" "$tmp/lib/arm64-v8a"
cp native/libcoder.so "$tmp/lib/arm64-v8a/"
cp native/{web,adapter,algo,convert,filter,filter-test}.bin "$tmp/assets/"
ln -s "$(realpath "$MODEL")" "$tmp/assets/coder.gguf"
(cd "$tmp" && zip -q raw.apk lib/arm64-v8a/libcoder.so assets/*.bin && zip -q0 raw.apk assets/coder.gguf)
"$tools/zipalign" -P 16 4 "$tmp/raw.apk" "$tmp/app.apk"
"$tools/apksigner" sign --ks "$STORE" --ks-pass env:PASS --out "${OUTPUT_APK:-ScaryCoder.apk}" "$tmp/app.apk"
"$tools/apksigner" verify --verbose "${OUTPUT_APK:-ScaryCoder.apk}"
