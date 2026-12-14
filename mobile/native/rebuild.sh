#!/bin/bash
set -eu
cd "$(dirname "$0")"
dir=$PWD
: "${MODEL:?set absolute path to Qwen GGUF}" "${NDK:?set absolute path to Android NDK r27c}"
base=$(mktemp -d)
cd "$base"
curl -fsSL https://codeload.github.com/ggml-org/llama.cpp/tar.gz/refs/tags/b5046 | tar xz
cd llama.cpp-b5046
# ScaryCoder change: keep logits and hidden vectors together for supervised training.
sed -i 's/auto \* t_logits = cparams.embeddings ? nullptr         : res->get_logits();/auto * t_logits = res->get_logits();/;s/bool has_logits = !cparams.embeddings;/bool has_logits = true;/' src/llama-context.cpp
compile(){
 cmake -B ../"$1" -G Ninja -DCMAKE_BUILD_TYPE=Release -DGGML_OPENMP=OFF -DGGML_LLAMAFILE=OFF -DBUILD_SHARED_LIBS=OFF -DLLAMA_BUILD_TESTS=OFF -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_COMMON=OFF -DLLAMA_CURL=OFF -DCMAKE_POSITION_INDEPENDENT_CODE=ON "${@:2}"
 cmake --build ../"$1" -j 2 --target llama
}
compile host
compile arm -DCMAKE_TOOLCHAIN_FILE="$NDK/build/cmake/android.toolchain.cmake" -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-26 -DANDROID_STL=c++_static -DGGML_NATIVE=OFF -DGGML_CPU_ARM_ARCH=armv8-a
cd "$base"
link(){
 local arch=$1 name=$2
 shift 2
 "$@" -std=c++17 -O2 -Illama.cpp-b5046/include -Illama.cpp-b5046/ggml/include "$dir/$name.cpp" -Wl,--start-group "$arch/src/libllama.a" "$arch"/ggml/src/lib*.a -Wl,--end-group -ldl
}
link arm coder "$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin/aarch64-linux-android26-clang++" -shared -static-libstdc++ -fPIC -Wl,-z,max-page-size=16384 -s -o "$dir/libcoder.so"
link host coder g++ -pthread -o coder
link host lesson g++ -pthread -o lesson
./coder "$MODEL" "" first < "$dir/data.tsv"
(python3 "$dir/lessons.py"; python3 "$dir/more.py") | ./lesson "$MODEL" html
(python3 "$dir/algorithms.py"; python3 "$dir/extra.py"; python3 "$dir/filtering.py") | ./lesson "$MODEL" algorithms
python3 "$dir/convert.py" | ./lesson "$MODEL" units
cd "$dir"
export OPENBLAS_NUM_THREADS=1
python3 train.py "$base/first"
python3 tune.py "$base/html"
python3 tunealgo.py "$base/algorithms"
python3 tunealgo.py "$base/algorithms" --filter
python3 tuneconvert.py "$base/units"
