# Offline syntax diagnostics

`SyntaxCheck.check(language, source)` returns an empty string when a supported grammar accepts the code, a localized diagnostic with 1-based line and Unicode code-point column for the first parser error, or `null` when no conclusion is possible. `SyntaxCheck.supports(language)` recognizes C++, Python, and Java. A syntax pass does not mean compilation, type checks, or tests pass. The checker does not preprocess macros, load project dependencies, or execute source. Grammar recovery and language versions can affect its results.

Rebuild the reproducible Android ARM64 library with NDK r27c:

```sh
NDK=/absolute/path/to/android-ndk-r27c bash mobile/native/build-syntax.sh
```

The script downloads the four pinned upstream archives and checks their SHA-256 before compiling them. Set `SYNTAX_SOURCE_CACHE` to a local directory containing the same archives to build without re-downloading. Package both `libscarysyntax.so` and `THIRD-PARTY-SYNTAX.txt`; the MIT notices apply to the Tree-sitter core and grammar libraries.

Host check (no execution of fixture code):

```sh
bash mobile/native/build-syntax.sh --host /tmp/scary-syntax-check
python3 tests/syntax-check.py /tmp/scary-syntax-check
```
