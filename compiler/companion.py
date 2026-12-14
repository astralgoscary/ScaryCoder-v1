#!/usr/bin/env python3
"""ScaryCoder loopback build bridge. Produces artifacts, never runs them."""
from __future__ import annotations

import argparse
from contextlib import contextmanager
from dataclasses import dataclass
import errno
import hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import io
import json
import os
from pathlib import Path
import platform
import re
import secrets
import shutil
import signal
import struct
import subprocess
import sys
import tempfile
import threading
import zipfile

HOST = "127.0.0.1"
DEFAULT_PORT = 8765
MAX_SOURCE_BYTES = 96 * 1024
MAX_BODY_BYTES = 8 * MAX_SOURCE_BYTES
MAX_ARTIFACT_BYTES = 16 * 1024 * 1024
MAX_CLASSES = 128
MAX_DIAGNOSTICS = 6000
MAX_SCRATCH_BYTES = 1024 * 1024 * 1024
_TOKEN = re.compile(r"[A-Za-z0-9_-]{32,128}\Z", re.ASCII)
_IDENT = r"[A-Za-z_$][A-Za-z0-9_$]{0,63}"
_PACKAGE = re.compile(rf"\bpackage\s+({_IDENT}(?:\.{_IDENT}){{0,7}})\s*;")
_PUBLIC_TYPE = re.compile(rf"\bpublic\s+(?:(?:abstract|final|sealed|strictfp)\s+)*(?:class|record|enum|interface)\s+({_IDENT})\b")
_CPP_HEADERS = frozenset("""
algorithm any array atomic barrier bit bitset cassert cctype cerrno cfenv cfloat charconv chrono cinttypes
climits clocale cmath codecvt compare complex concepts condition_variable coroutine csetjmp csignal cstdarg
cstddef cstdint cstdio cstdlib cstring ctime cuchar cwchar cwctype deque exception execution filesystem
format forward_list fstream functional future initializer_list iomanip ios iosfwd iostream istream iterator
latch limits list locale map memory memory_resource mutex new numbers numeric optional ostream queue random
ranges ratio regex scoped_allocator semaphore set shared_mutex source_location span sstream stack stdexcept
stop_token streambuf string string_view syncstream system_error thread tuple type_traits typeindex typeinfo
unordered_map unordered_set utility valarray variant vector version
assert.h ctype.h errno.h float.h inttypes.h limits.h locale.h math.h setjmp.h signal.h stdarg.h
stddef.h stdint.h stdio.h stdlib.h string.h time.h wchar.h wctype.h
""".split())
_CPP_DIRECTIVES = frozenset({"include", "define", "undef", "if", "ifdef", "ifndef", "elif", "else", "endif"})
# Crossing the upload/compile boundary with a raw string does not activate the preprocessor scanner.
_CPP_LEX = re.compile(
    r'//[^\r\n]*|/\*[\s\S]*?\*/|(?:u8|u|U|L)?R"(?P<tag>[^()\\\s]{0,16})\([\s\S]*?\)(?P=tag)"'
    r'|"(?:\\[^\n]|[^"\\\r\n])*"|\'(?:\\[^\n]|[^\'\\\r\n])*\''
)
_JAVA_LEX = re.compile(
    r'//[^\r\n]*|/\*[\s\S]*?\*/|"""[\s\S]*?"""|"(?:\\[^\n]|[^"\\\r\n])*"|\'(?:\\[^\n]|[^\'\\\r\n])*\''
)


class BuildFailure(Exception):
    def __init__(self, message: str, status: int = 422):
        super().__init__(message)
        self.status = status


@dataclass(frozen=True)
class BuildResult:
    name: str
    mime: str
    data: bytes


@dataclass(frozen=True)
class Tools:
    bwrap: Path
    prlimit: Path
    java_home: Path | None
    zig_home: Path | None

    @staticmethod
    def resolve(jdk_home: str | None, zig: str | None) -> Tools:
        if sys.platform != "linux" or platform.machine() not in ("x86_64", "aarch64", "arm64"):
            raise BuildFailure("Требуется Linux x86-64/ARM64 (в том числе WSL2 с поддержкой sandbox).", 503)
        bwrap, prlimit = shutil.which("bwrap"), shutil.which("prlimit")
        if not bwrap or not prlimit:
            raise BuildFailure("Установите bubblewrap и util-linux. Без изоляции мост не запускается.", 503)
        jdk_home = jdk_home or os.environ.get("JAVA_HOME")
        if not jdk_home and (javac := shutil.which("javac")):
            jdk_home = str(Path(javac).resolve().parent.parent)
        java_home = Path(jdk_home).resolve() if jdk_home else None
        if java_home is not None and (not (java_home / "bin/javac").is_file() or not (java_home / "lib/modules").is_file()):
            raise BuildFailure("Укажите корень полноценного JDK в --jdk-home.", 503)
        zig = zig or os.environ.get("SCARYCODER_ZIG") or shutil.which("zig")
        executable = Path(zig).resolve() if zig else None
        zig_home = executable.parent if executable else None
        if executable is not None and (executable.name != "zig" or not executable.is_file() or not (zig_home / "lib").is_dir()):
            raise BuildFailure("Укажите исполняемый файл zig из распакованного официального архива.", 503)
        return Tools(Path(bwrap).resolve(), Path(prlimit).resolve(), java_home, zig_home)


def _blank(match: re.Match[str]) -> str:
    return ''.join(c if c in '\r\n' else ' ' for c in match.group())


def _checked_source(source: str) -> str:
    if not isinstance(source, str):
        raise BuildFailure("Поле source должно быть строкой.", 400)
    try:
        size = len(source.encode("utf-8"))
    except UnicodeError as exc:
        raise BuildFailure("Исходник должен содержать корректный UTF-8.", 400) from exc
    if not size or not source.strip():
        raise BuildFailure("Исходник пустой.", 400)
    if size > MAX_SOURCE_BYTES:
        raise BuildFailure("Исходник больше 96 КБ.", 413)
    if any(ord(c) < 32 and c not in "\n\r\t" for c in source):
        raise BuildFailure("В исходнике есть недопустимые управляющие символы.", 400)
    return source


def check_cpp(source: str) -> None:
    # No line splicing or alternate preprocessing tokens. They are unnecessary for the
    # supported one-file interface and would complicate matching literal include paths.
    if re.search(r'\\[^\S\n]*\n|%:|\?\?[=()/\'!<>-]', source):
        raise BuildFailure("В C++-исходнике не поддерживаются переносы обратным слешем или альтернативные знаки препроцессора.")
    # A multiline block comment can be a single space to the compiler. In
    # particular, do not let one inserted between # and include hide a directive.
    code = _CPP_LEX.sub(lambda m: " " if m.group().startswith("/*") else _blank(m),
                       source.removeprefix("\ufeff").replace("\r\n", "\n").replace("\r", "\n"))
    if re.search(r'\b(?:asm|__asm|__asm__|_Pragma|__pragma|__has_include(?:_next)?|__has_embed|__builtin_read_file)\b|##|\\[uU]', code):
        raise BuildFailure("В этом однофайловом режиме нет поддержки asm, склейки токенов и внешних директив компилятора.")
    for line in code.split("\n"):
        prefix = re.match(r'^\s*#\s*(.*?)\s*$', line)
        if not prefix or not prefix[1]:
            continue
        directive = re.fullmatch(r'([A-Za-z_]\w*)\b(.*)', prefix[1])
        if not directive:
            raise BuildFailure("Эта директива препроцессора не поддерживается.")
        name, argument = directive.groups()
        if name not in _CPP_DIRECTIVES:
            raise BuildFailure(f"Директива #{name} недоступна в однофайловом режиме.")
        if name == 'include':
            header = re.fullmatch(r'\s*<([A-Za-z0-9_.]+)>\s*', argument)
            if header is None or header.group(1) not in _CPP_HEADERS:
                raise BuildFailure("Разрешены только стандартные заголовки C++ из списка, например <iostream> или <vector>.")


def java_filename(source: str) -> tuple[str, str]:
    sanitized = _JAVA_LEX.sub(_blank, source)
    # Find top-level declarations; the input file name must match a public top-level type.
    depth = 0
    top_level = []
    for token in re.finditer(r'[{}]|[^{}]+', sanitized):
        s = token.group()
        if s == '{':
            depth += 1
        elif s == '}':
            depth = max(0, depth - 1)
        elif not depth:
            top_level.append(s)
    top = '\n'.join(top_level)
    package_match = _PACKAGE.search(top)
    package = package_match[1] if package_match else ''
    candidates = _PUBLIC_TYPE.findall(top)
    if len(candidates) > 1:
        raise BuildFailure("Для одной сборки оставьте только один открытый верхнеуровневый Java-класс.")
    return (candidates[0] if candidates else "Main"), package


@contextmanager
def socket_filter():
    """Classic BPF: reject networking and other ways to create network descriptors."""
    machine = platform.machine()
    if machine == "x86_64":
        arch, blocked, x32_limit = 0xC000003E, (41, 53, 425, 426, 427), 0x40000000
    elif machine in ("aarch64", "arm64"):
        arch, blocked, x32_limit = 0xC00000B7, (198, 199, 425, 426, 427), None
    else:
        raise BuildFailure("Для архитектуры нет политики изоляции.", 503)
    # Load seccomp_data.arch, reject compat ABI, then load syscall number.
    instructions = [(0x20, 0, 0, 4), (0x15, 1, 0, arch), (0x06, 0, 0, 0x80000000), (0x20, 0, 0, 0)]
    if x32_limit is not None:
        instructions.extend(((0x35, 0, 1, x32_limit), (0x06, 0, 0, 0x80000000)))
    for number in blocked:
        instructions.extend(((0x15, 0, 1, number), (0x06, 0, 0, 0x00050000 | errno.EPERM)))
    instructions.append((0x06, 0, 0, 0x7FFF0000))
    with tempfile.TemporaryFile() as policy:
        policy.write(b''.join(struct.pack("=HBBI", *row) for row in instructions))
        policy.seek(0)
        yield policy.fileno()


def _bwrap_base(tools: Tools, fd: int, language: str, job: Path) -> list[str]:
    cmd = [str(tools.bwrap), "--unshare-all", "--share-net", "--die-with-parent", "--cap-drop", "ALL",
           "--clearenv", "--setenv", "PATH", "/toolchain/bin", "--setenv", "HOME", "/tmp",
           "--setenv", "LANG", "C.UTF-8", "--setenv", "LC_ALL", "C.UTF-8",
           "--setenv", "TZ", "UTC", "--setenv", "SOURCE_DATE_EPOCH", "0",
           "--setenv", "ZIG_GLOBAL_CACHE_DIR", "/cache/global",
           "--setenv", "ZIG_LOCAL_CACHE_DIR", "/cache/local",
           "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp",
           "--ro-bind", str(job / "input"), "/input",
           "--bind", str(job / "out"), "/out",
           "--bind", str(job / "cache"), "/cache",
           "--dir", "/empty", "--chdir", "/out", "--seccomp", str(fd)]
    # Mount only runtime libraries, not user files, /etc, /run, host /tmp or any host socket.
    for path in ("/lib", "/lib64", "/usr/lib"):
        if Path(path).is_dir():
            cmd.extend(("--ro-bind", path, path))
    if language == "Java":
        assert tools.java_home is not None
        cmd.extend(("--ro-bind", str(tools.java_home), "/toolchain"))
    elif language == "C++":
        assert tools.zig_home is not None
        cmd.extend(("--ro-bind", str(tools.zig_home), "/toolchain"))
    else:
        cmd.extend(("--ro-bind", "/usr/bin/true", "/health-check"))
    return cmd


def _limited(tools: Tools) -> list[str]:
    return [str(tools.prlimit), "--as=6442450944", "--cpu=120", f"--fsize={MAX_ARTIFACT_BYTES}",
            "--nofile=1024", "--nproc=384", "--core=0", "--"]


def _job(path: Path) -> None:
    for part in ("input", "out", "cache"):
        (path / part).mkdir(mode=0o700)


def _scratch_size(job: Path) -> int:
    total = 0
    for root in (job / "cache", job / "out"):
        for folder, dirs, files in os.walk(root, followlinks=False):
            for name in files:
                try:
                    total += (Path(folder) / name).lstat().st_size
                except OSError:
                    pass
                if total > MAX_SCRATCH_BYTES:
                    return total
    return total


def _kill_group(process: subprocess.Popen) -> None:
    try:
        os.killpg(process.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
    process.wait()


def _run(tools: Tools, language: str, job: Path, argv: list[str], budget: int) -> tuple[int, str]:
    from time import monotonic
    log = job / "diagnostics"
    with socket_filter() as fd, log.open("wb") as output:
        try:
            p = subprocess.Popen(_limited(tools) + _bwrap_base(tools, fd, language, job) + ["--", *argv],
                                 stdout=output, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                                 env={"PATH": "/usr/bin:/bin", "LANG": "C.UTF-8"},
                                 start_new_session=True, pass_fds=(fd,))
        except OSError as exc:
            raise BuildFailure("Не удалось запустить изолированный компилятор.", 503) from exc
        deadline = monotonic() + budget
        try:
            while True:
                try:
                    code = p.wait(timeout=max(0.01, min(1.5, deadline - monotonic())))
                    break
                except subprocess.TimeoutExpired:
                    if monotonic() >= deadline:
                        raise BuildFailure("Превышено время компиляции.")
                    if _scratch_size(job) > MAX_SCRATCH_BYTES:
                        raise BuildFailure("Компиляция превысила лимит временного хранилища.")
        finally:
            if p.poll() is None:
                _kill_group(p)
    with log.open("rb") as captured:
        raw = captured.read(MAX_DIAGNOSTICS + 1)
    output_text = raw[:MAX_DIAGNOSTICS].decode("utf-8", "replace")
    output_text = re.sub(r'[^\x09\x0a\x0d\x20-\x7e\xa0-\U0010ffff]', '', output_text)
    output_text = output_text.replace("/input/", "").replace("/out/", "")
    return code, output_text.strip() + ("\n…" if len(raw) > MAX_DIAGNOSTICS else "")


def check_sandbox(tools: Tools) -> None:
    with tempfile.TemporaryDirectory(prefix="scarycoder-check-") as directory:
        job = Path(directory)
        _job(job)
        code, details = _run(tools, "", job, ["/health-check"], 6)
        if code:
            raise BuildFailure("Изоляция bubblewrap/seccomp не запустилась. " + details, 503)


def _safe_bytes(path: Path) -> bytes:
    if path.is_symlink() or not path.is_file() or path.stat().st_size > MAX_ARTIFACT_BYTES:
        raise BuildFailure("Не получен файл допустимого размера.")
    return path.read_bytes()


def _java_main(data: bytes) -> bool:
    """Read enough of one class file to check for public static void main(String[])."""
    stream = io.BytesIO(data)
    def get(fmt: str):
        size = struct.calcsize(fmt)
        return struct.unpack(fmt, stream.read(size))
    def skip(amt: int) -> None:
        if amt < 0 or stream.tell() + amt > len(data):
            raise ValueError("invalid class")
        stream.seek(amt, io.SEEK_CUR)
    def attributes() -> None:
        count, = get(">H")
        for _ in range(count):
            _, length = get(">HI")
            skip(length)
    try:
        if get(">I")[0] != 0xcafebabe:
            return False
        skip(4)
        count, = get(">H")
        utf: dict[int, bytes] = {}
        index = 1
        sizes = {3:4, 4:4, 5:8, 6:8, 7:2, 8:2, 9:4, 10:4, 11:4, 12:4,
                 15:3, 16:2, 17:4, 18:4, 19:2, 20:2}
        while index < count:
            tag, = get(">B")
            if tag == 1:
                length, = get(">H")
                utf[index] = stream.read(length)
            else:
                skip(sizes[tag])
                if tag in (5, 6):
                    index += 1
            index += 1
        skip(6)
        count, = get(">H")
        skip(2 * count)
        fields, = get(">H")
        for _ in range(fields):
            skip(6)
            attributes()
        methods, = get(">H")
        for _ in range(methods):
            flags, name, desc = get(">HHH")
            if flags & 9 == 9 and utf.get(name) == b"main" and utf.get(desc) == b"([Ljava/lang/String;)V":
                return True
            attributes()
    except (ValueError, KeyError, struct.error):
        return False
    return False


def _jar(classes: Path, filename: str, package: str) -> bytes:
    blobs: list[tuple[str, bytes]] = []
    mains: list[str] = []
    total = 0
    for root, dirs, files in os.walk(classes, followlinks=False):
        for name in sorted(files):
            path = Path(root) / name
            rel = path.relative_to(classes).as_posix()
            if not rel.endswith(".class"):
                continue
            if not re.fullmatch(rf'(?:{_IDENT}/){{0,7}}{_IDENT}\.class', rel):
                raise BuildFailure("Имя скомпилированного класса не поддерживается в однофайловом режиме.")
            data = _safe_bytes(path)
            total += len(data)
            if total > MAX_ARTIFACT_BYTES or len(blobs) >= MAX_CLASSES:
                raise BuildFailure("Сборка содержит слишком много байткода.")
            blobs.append((rel, data))
            if _java_main(data):
                mains.append(rel[:-6].replace("/", "."))
    preferred = f"{package}.{filename}".strip(".")
    if preferred in mains:
        main = preferred
    elif len(mains) == 1:
        main = mains[0]
    elif mains:
        raise BuildFailure("Найдено несколько точек входа. Оставьте одну public static void main(String[] args).")
    else:
        raise BuildFailure("Не найдена точка входа public static void main(String[] args).")
    jar = io.BytesIO()
    with zipfile.ZipFile(jar, "w", zipfile.ZIP_DEFLATED) as archive:
        # Manifest lines are limited to 72 UTF-8 bytes and continuations start with a space.
        full = "Main-Class: " + main
        parts = [full[:72]]
        remaining = full[72:]
        while remaining:
            parts.append(" " + remaining[:71])
            remaining = remaining[71:]
        archive.writestr("META-INF/MANIFEST.MF", "\r\n".join(["Manifest-Version: 1.0", *parts, "", ""]))
        for name, data in blobs:
            archive.writestr(name, data)
    compiled = jar.getvalue()
    if len(compiled) > MAX_ARTIFACT_BYTES:
        raise BuildFailure("JAR превышает допустимый размер.")
    return compiled


def check_pe_x64(data: bytes) -> bool:
    if len(data) < 160 or data[:2] != b"MZ":
        return False
    offset, = struct.unpack_from("<I", data, 0x3c)
    if not (64 <= offset <= len(data) - 26) or data[offset:offset + 4] != b"PE\0\0":
        return False
    machine, = struct.unpack_from("<H", data, offset + 4)
    characteristics, = struct.unpack_from("<H", data, offset + 22)
    magic, = struct.unpack_from("<H", data, offset + 24)
    return machine == 0x8664 and magic == 0x20b and bool(characteristics & 2) and not bool(characteristics & 0x2000)


def compile_artifact(language: str, source: str, tools: Tools) -> BuildResult:
    if language not in ("Java", "C++"):
        raise BuildFailure("Поддерживаются Java и C++.", 400)
    source = _checked_source(source)
    with tempfile.TemporaryDirectory(prefix="scarycoder-job-") as directory:
        job = Path(directory)
        _job(job)
        if language == "Java":
            if tools.java_home is None:
                raise BuildFailure("Java-компилятор не настроен. Добавьте --jdk-home.", 503)
            name, package = java_filename(source)
            (job / "input" / f"{name}.java").write_text(source, encoding="utf-8")
            classes = job / "out/classes"
            classes.mkdir(mode=0o700)
            argv = ["/toolchain/bin/javac", "-J-Xmx384m", "-J-XX:+UseSerialGC", "-J-XX:-UsePerfData",
                    "-J-XX:ActiveProcessorCount=2", "-J-Djava.io.tmpdir=/tmp",
                    "--release", "17", "-encoding", "UTF-8", "-proc:none", "-implicit:none",
                    "--class-path", "/empty", "-sourcepath", "/empty", "-d", "/out/classes", f"/input/{name}.java"]
            code, log = _run(tools, language, job, argv, 35)
            if code:
                raise BuildFailure(log or "javac не смог собрать файл.")
            out = _jar(classes, name, package)
            return BuildResult("ScaryProject.jar", "application/java-archive", out)

        if tools.zig_home is None:
            raise BuildFailure("C++-компилятор не настроен. Укажите --zig.", 503)
        check_cpp(source)
        (job / "input/Main.cpp").write_text(source, encoding="utf-8")
        argv = ["/toolchain/zig", "c++", "-target", "x86_64-windows-gnu", "-std=c++17", "-O0", "-g0",
                "-s", "-fdiagnostics-color=never", "/input/Main.cpp", "-o", "/out/ScaryProject.exe"]
        code, log = _run(tools, language, job, argv, 180)
        if code:
            raise BuildFailure(log or "Zig не смог собрать Windows EXE.")
        data = _safe_bytes(job / "out/ScaryProject.exe")
        if not check_pe_x64(data):
            raise BuildFailure("Результат не является исполняемым Windows PE x64.")
        return BuildResult("ScaryProject.exe", "application/vnd.microsoft.portable-executable", data)


class Bridge(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 8

    def __init__(self, address: tuple[str, int], tools: Tools, token: str):
        if address[0] != HOST:
            raise ValueError("only localhost")
        super().__init__(address, Handler)
        self.tools, self.token = tools, token.encode("ascii")
        self.jobs = threading.BoundedSemaphore(1)
        self.clients = threading.BoundedSemaphore(8)

    def get_request(self):
        request, addr = super().get_request()
        request.settimeout(8)
        return request, addr

    def process_request(self, request, client_address):
        if not self.clients.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except BaseException:
            self.clients.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.clients.release()


class Handler(BaseHTTPRequestHandler):
    server_version = "ScaryCoderBuild"
    sys_version = ""

    def log_message(self, *args):
        # Requests can contain filenames, code and tokens. Never log them.
        pass

    def _host(self):
        port = self.server.server_address[1]
        return self.headers.get_all("Host") == [f"{HOST}:{port}"]

    def _write(self, status: int, mime: str, body: bytes, filename: str | None = None):
        try:
            self.send_response(status)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Connection", "close")
            if filename:
                self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
            self.end_headers()
            self.wfile.write(body)
        except (ConnectionError, TimeoutError):
            pass

    def _error(self, status: int, message: str):
        self._write(status, "application/json; charset=utf-8", json.dumps({"error": message}, ensure_ascii=False).encode())

    def do_GET(self):
        if not self._host() or self.path != "/health":
            return self._error(404, "Маршрут не найден.")
        self._write(200, "application/json; charset=utf-8", b'{"ok":true}')

    def do_POST(self):
        if not self._host() or self.path != "/build":
            return self._error(404, "Маршрут не найден.")
        bearer = self.headers.get_all("Authorization") or []
        supplied = bearer[0][7:].encode("utf-8") if len(bearer) == 1 and bearer[0].startswith("Bearer ") else b""
        if not hmac.compare_digest(supplied, self.server.token):
            return self._error(401, "Нужен действующий токен моста.")
        if self.headers.get("Transfer-Encoding") is not None or self.headers.get_content_type() != "application/json":
            return self._error(415, "Ожидается application/json с Content-Length.")
        length_header = self.headers.get_all("Content-Length") or []
        if len(length_header) != 1 or re.fullmatch(r"[0-9]{1,9}", length_header[0]) is None:
            return self._error(400, "Некорректный Content-Length.")
        length = int(length_header[0])
        if length > MAX_BODY_BYTES:
            return self._error(413, "Запрос слишком большой.")
        try:
            body = self.rfile.read(length)
            if len(body) != length:
                raise ValueError("truncated")
            data = json.loads(body.decode("utf-8"))
            if not isinstance(data, dict) or set(data) != {"language", "source"}:
                raise ValueError("invalid")
        except (UnicodeError, ValueError, TimeoutError, RecursionError, ConnectionError):
            return self._error(400, "Ожидается JSON с полями language и source.")
        if not self.server.jobs.acquire(blocking=False):
            return self._error(429, "Уже идёт сборка. Повторите позже.")
        try:
            result = compile_artifact(data["language"], data["source"], self.server.tools)
        except BuildFailure as exc:
            self._error(exc.status, str(exc))
        except (OSError, ValueError, RuntimeError):
            self._error(500, "Не удалось завершить изолированную сборку.")
        else:
            self._write(200, result.mime, result.data, result.name)
        finally:
            self.server.jobs.release()


def _valid_token(value: str) -> str:
    if _TOKEN.fullmatch(value) is None:
        raise BuildFailure("Токен: 32–128 символов из A-Z, a-z, 0-9, _ и -.", 400)
    return value


def _choice(parser: argparse.ArgumentParser):
    parser.add_argument("--jdk-home", help="корень JDK 17+ (по умолчанию JAVA_HOME или javac из PATH)")
    parser.add_argument("--zig", help="путь к официальному zig 0.15.2 (по умолчанию SCARYCODER_ZIG или PATH)")


def main(argv: list[str] | None = None) -> int:
    cli = argparse.ArgumentParser(description=__doc__)
    modes = cli.add_subparsers(dest="command", required=True)
    build = modes.add_parser("build", help="собрать один проверенный локальный файл")
    _choice(build)
    build.add_argument("--language", choices=("Java", "C++"), required=True)
    build.add_argument("source", type=Path)
    build.add_argument("-o", "--output", required=True, type=Path)
    serve = modes.add_parser("serve", help="запустить HTTP-мост на 127.0.0.1")
    _choice(serve)
    serve.add_argument("--port", type=int, default=DEFAULT_PORT)
    serve.add_argument("--token-file", type=Path, help="файл токена; иначе SCARYCODER_BUILD_TOKEN или случайный токен")
    doctor = modes.add_parser("doctor", help="проверить изоляцию и показать обнаруженные инструменты")
    _choice(doctor)
    modes.add_parser("token", help="создать случайный токен")
    args = cli.parse_args(argv)
    try:
        if args.command == "token":
            print(secrets.token_urlsafe(32))
            return 0
        tools = Tools.resolve(args.jdk_home, args.zig)
        check_sandbox(tools)
        if args.command == "doctor":
            print(f"Изоляция: OK\nJava: {'найдена' if tools.java_home else 'не найдена'}\nZig: {'найден' if tools.zig_home else 'не найден'}")
            return 0
        if args.command == "build":
            if args.source.stat().st_size > MAX_SOURCE_BYTES:
                raise BuildFailure("Исходник больше 96 КБ.", 413)
            result = compile_artifact(args.language, args.source.read_text(encoding="utf-8"), tools)
            expected = ".jar" if args.language == "Java" else ".exe"
            if args.output.suffix.lower() != expected:
                raise BuildFailure(f"Выходной файл должен иметь расширение {expected}.", 400)
            # Exclusive creation prevents accidentally replacing an existing build or a symlink.
            with args.output.open("xb") as destination:
                destination.write(result.data)
            print(f"Готово: {args.output}")
            return 0
        if not (1024 <= args.port <= 65535):
            raise BuildFailure("Порт должен быть в диапазоне 1024–65535.", 400)
        configured = args.token_file.read_text(encoding="ascii").strip() if args.token_file is not None else os.environ.get("SCARYCODER_BUILD_TOKEN")
        token = _valid_token(configured if configured is not None else secrets.token_urlsafe(32))
        with Bridge((HOST, args.port), tools, token) as server:
            print(f"Мост ScaryCoder: http://{HOST}:{args.port}", flush=True)
            if configured is None:
                print(f"Токен для этой сессии: {token}", flush=True)
            server.serve_forever(poll_interval=0.3)
        return 0
    except KeyboardInterrupt:
        return 130
    except (BuildFailure, OSError, UnicodeError) as exc:
        print(f"Ошибка: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
