#!/usr/bin/env bash
set -euo pipefail
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
build=$(mktemp -d)
trap 'rm -rf "$build"' EXIT
licenses="$build/THIRD-PARTY-SYNTAX.txt"
printf 'ScaryCoder syntax checker components\n====================================\n' > "$licenses"
echo 'All following material is licensed under the MIT license.' >> "$licenses"
fetch() {
  local name="$1" tag="$2" sha="$3" archive="$build/$1.tar.gz"
  if [[ -n ${SYNTAX_SOURCE_CACHE:-} ]]; then
    cp "$SYNTAX_SOURCE_CACHE/$name.tar.gz" "$archive"
  else
    curl --fail --silent --show-error --location --retry 2 --proto '=https' --proto-redir '=https' \
      "https://codeload.github.com/tree-sitter/$name/tar.gz/refs/tags/$tag" -o "$archive"
  fi
  printf '%s  %s\n' "$sha" "$archive" | sha256sum --check --status -
  mkdir "$build/$name"
  tar xzf "$archive" -C "$build/$name" --strip-components 1
  printf '\n\n%s %s (https://github.com/tree-sitter/%s/tree/%s)\n\n' "$name" "$tag" "$name" "$tag" >> "$licenses"
  cat "$build/$name/LICENSE" >> "$licenses"
}

fetch tree-sitter        v0.25.10 ad5040537537012b16ef6e1210a572b927c7cdc2b99d1ee88d44a7dcdc3ff44c
fetch tree-sitter-cpp    v0.23.4  7a2c55afe3028f4105f25762ea58cc16537d1f5a1dcd9cca90410b3cd5d46051
fetch tree-sitter-python v0.23.6  630a0f45eccd9b69a66a07bf47d1568e96a9c855a2f30e0921c8af7121e8af96
fetch tree-sitter-java   v0.23.5  cb199e0faae4b2c08425f88cbb51c1a9319612e7b96315a174a624db9bf3d9f0

flags=(-std=gnu11 -O2 -DNDEBUG -D_DEFAULT_SOURCE -DTREE_SITTER_HIDE_SYMBOLS
       -ffunction-sections -fdata-sections -fPIC -fvisibility=hidden
       -I"$build/tree-sitter/lib/include" -I"$build/tree-sitter/lib/src")
if [[ ${1:-} == --host ]]; then
  cc=${CC:-cc}
  flags+=(-DSCARY_SYNTAX_CLI)
  output="${2:?provide a path for the host checker}"
  link=(-Wl,--gc-sections)
else
  : "${NDK:?Set NDK to the Android NDK r27c root}"
  cc="$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin/aarch64-linux-android26-clang"
  output="${1:-$here/libscarysyntax.so}"
  link=(-shared -s -Wl,--gc-sections,-z,max-page-size=16384,-soname,libscarysyntax.so)
fi

"$cc" "${flags[@]}" -c "$build/tree-sitter/lib/src/lib.c" -o "$build/core.o" &
pids=("$!")
for p in cpp python java; do
  src="$build/tree-sitter-$p/src"
  "$cc" "${flags[@]}" -I"$src" -c "$src/parser.c" -o "$build/$p.o" &
  pids+=("$!")
  if [[ -f "$src/scanner.c" ]]; then
    "$cc" "${flags[@]}" -I"$src" -c "$src/scanner.c" -o "$build/$p-scanner.o" &
    pids+=("$!")
  fi
done
"$cc" "${flags[@]}" -c "$here/check_syntax.c" -o "$build/check.o" &
pids+=("$!")
for pid in "${pids[@]}"; do wait "$pid"; done
"$cc" "${link[@]}" "$build"/*.o -o "$output"
if [[ ${1:-} != --host ]]; then
  cp "$licenses" "$here/THIRD-PARTY-SYNTAX.txt"
fi
