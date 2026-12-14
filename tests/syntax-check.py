import re
import subprocess
import sys

checker = sys.argv[1]

def check(language, source):
    output = subprocess.run([checker, str(language)], input=source.encode("utf-8"),
                            capture_output=True, check=True, timeout=4).stdout
    assert re.fullmatch(rb"-?\d+ \d+ \d+\n", output), output
    return tuple(map(int, output.split()))

cases = [
    (0, "#include <vector>\nint first(const std::vector<int>& a) { return a.at(0); }\n", 0, None),
    (0, "int x = 1\nint y = 2;\n", 2, 1),
    (0, "int add(int a, int b) { return a+b;\n", 2, 1),
    (1, "def f(значение):\n    return значение + 1\n", 0, None),
    (1, "x=1\ndef f(x)\n    return x\n", 1, 2),
    (1, "def f(x):\n    return (x + 1\n", 1, 2),
    (2, "class Solution { static int first(int[] x) { return x[0]; } }\n", 0, None),
    (2, "class Solution {\n  static int f() { return 1 }\n}\n", 2, 2),
    (2, "class Solution {\n  static int f() { return 1; }\n", 2, 2),
    (1, "x='Ж'; y ==\n", 1, 1),
    (1, "def f():\nreturn 1\n", 2, 1),
    (1, "def empty():\n    # placeholder\n", 2, 1),
    (1, "# comment-only module\n", 0, None),
    (2, "", 0, None),
    (-1, "x=1", -1, None),
    (1, "#" * (128 * 1024 + 1), -1, None),
]

for lang, source, expected, line in cases:
    result = check(lang, source)
    assert result[0] == expected, (lang, source[:100], expected, result)
    if line:
        assert result[1] == line and result[2] >= 1, (lang, source, line, result)
    print(lang, result, source.splitlines()[0][:65] if source else "")
assert check(2, 'class Solution { String s="ж" }') == (2, 1, 30)
assert check(2, 'class Solution { String s="x" }') == (2, 1, 30)
print(f"{len(cases)+2} syntax cases passed.")
