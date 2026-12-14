"""Run from this folder: python3 -m unittest -v test_companion."""
from __future__ import annotations
import http.client
import io
import json
import os
from pathlib import Path
import struct
import threading
import unittest
import zipfile

import companion as app

TOKEN = "g_abcdefghijklmnopqrstuvxyz01234-5678"
JAVA = 'package fixture; public class Example { public static void main(String[] args) {} }'
CPP = '#include <vector>\nint main() { std::vector<int> xs{1, 2}; return xs[0] - 1; }\n'
PYTHON = 'raise RuntimeError("must not run during packaging")\n'


class ValidationTests(unittest.TestCase):
    def test_cpp_standard_headers(self):
        app.check_cpp('# /* spacing */ include <vector>\n#include <stdio.h>\nint main() {}')
        app.check_cpp('int main(){ const char* note = R"foo(\n#include "/not-an-include"\n)foo"; }')

    def test_cpp_rejects_nonstandard_headers_and_preprocessor(self):
        invalid = (
            '#include "../outside.h"',
            '#include </outside.h>',
            '/*comment*/ #include <../vector>',
            '#define HEADER <vector>\n#include HEADER',
            '%:include <vector>',
            '#/* hidden\ncomment */include <../outside>',
            '\ufeff#include <../outside>',
            '# 20 "different.cpp"',

            '#pragma once',
            '#define T(x,y) x ## y',
            '# include <bits/stdc++.h>',
            '# define FEATURE __has_include(<vector>)',
            '# ifdef WANT\\\n_FEATURE\n#endif',
            'int f() { asm(""); return 0; }',
        )
        for code in invalid:
            with self.subTest(code=code), self.assertRaises(app.BuildFailure):
                app.check_cpp(code)

    def test_java_one_source_name(self):
        self.assertEqual(app.java_filename(JAVA), ("Example", "fixture"))
        self.assertEqual(app.java_filename('class Main { public class Inner {} }'), ("Main", ""))
        self.assertEqual(app.java_filename('/*public class Fake {}*/ public final class Real {}'), ("Real", ""))
        with self.assertRaises(app.BuildFailure):
            app.java_filename('public class One {} public class Two {}')

    def test_source_byte_limit(self):
        with self.assertRaises(app.BuildFailure):
            app._checked_source("x" * (app.MAX_SOURCE_BYTES + 1))
        with self.assertRaises(app.BuildFailure):
            app._checked_source("bad\0")

    def test_target_defaults_and_pairs(self):
        self.assertEqual(app._target("Java", None), "jar")
        self.assertEqual(app._target("C++", None), "exe")
        self.assertEqual(app._target("Python", None), "pyz")
        self.assertEqual(app._target("C++", "elf"), "elf")
        for target in ("linux-arm64", "android-arm64", "android-armv7"):
            self.assertEqual(app._target("C++", target), target)
        for language, target in (("Java", "elf"), ("Other", None), ("Python", "exe"), ("C++", ["exe"])):
            with self.subTest(language=language, target=target), self.assertRaises(app.BuildFailure) as caught:
                app._target(language, target)
            self.assertEqual(caught.exception.status, 400)

    def test_fake_elf_rejected(self):
        self.assertFalse(app.check_elf_x64(b"\x7fELF" + bytes(100)))
        self.assertFalse(app.check_elf_x64(b"sandbox"))
        for target in ("linux-arm64", "android-arm64", "android-armv7", "other"):
            self.assertFalse(app.check_extra_elf(b"\x7fELF" + bytes(100), target))

    def test_fake_pe_rejected(self):
        data = bytearray(256)
        data[:2] = b"MZ"
        struct.pack_into("<I", data, 0x3c, 128)
        self.assertFalse(app.check_pe_x64(data))
        data[128:132] = b"PE\0\0"
        struct.pack_into("<H", data, 132, 0x14c)
        self.assertFalse(app.check_pe_x64(data))


class BridgeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        jdk = os.environ.get("SCARYCODER_TEST_JDK")
        zig = os.environ.get("SCARYCODER_TEST_ZIG")
        ndk = os.environ.get("SCARYCODER_TEST_NDK")
        try:
            cls.tools = app.Tools.resolve(jdk, zig, ndk)
            app.check_sandbox(cls.tools)
        except app.BuildFailure as exc:
            raise unittest.SkipTest(str(exc))
        cls.server = app.Bridge((app.HOST, 0), cls.tools, TOKEN)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=2)

    def request(self, method="POST", path="/build", payload=None, token=TOKEN, extra_headers=None):
        headers = {"Content-Type": "application/json"}
        if token is not None:
            headers["Authorization"] = "Bearer " + token
        if extra_headers:
            headers.update(extra_headers)
        body = json.dumps(payload) if payload is not None else None
        con = http.client.HTTPConnection(app.HOST, self.server.server_port, timeout=200)
        try:
            con.request(method, path, body=body, headers=headers)
            response = con.getresponse()
            return response.status, dict(response.getheaders()), response.read()
        finally:
            con.close()

    def test_health(self):
        status, _, response = self.request("GET", "/health", token=None)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(response), {"ok": True})

    def test_no_auth_and_wrong_host(self):
        status, _, body = self.request(payload={"language": "Java", "source": JAVA}, token=None)
        self.assertEqual(status, 401)
        self.assertNotIn(TOKEN.encode(), body)
        status, _, _ = self.request(payload={"language": "Java", "source": JAVA},
                                    extra_headers={"Host": "public.example"})
        self.assertEqual(status, 404)

    def test_invalid_schema_language_and_cpp_paths(self):
        self.assertEqual(self.request(payload={"language": "Java", "source": JAVA, "args": []})[0], 400)
        self.assertEqual(self.request(payload={"language": "Bash", "source": "echo ok"})[0], 400)
        if self.tools.zig_home:
            self.assertEqual(self.request(payload={"language": "C++", "source": '#include "../../secret.h"'})[0], 422)

    def test_real_python_zipapp_without_execution(self):
        if not self.tools.python:
            self.skipTest("system Python 3 not installed")
        status, headers, data = self.request(payload={"language": "Python", "source": PYTHON, "target": "pyz"})
        self.assertEqual(status, 200, data[:1000])
        self.assertEqual(headers["Content-Type"], "application/zip")
        self.assertIn("ScaryProject.pyz", headers["Content-Disposition"])
        self.assertTrue(data.startswith(b"#!/usr/bin/env python3\n"))
        with zipfile.ZipFile(io.BytesIO(data)) as package:
            self.assertEqual(package.namelist(), ["__main__.py"])
            self.assertEqual(package.read("__main__.py").decode(), PYTHON)

    def test_invalid_python_no_artifact(self):
        if not self.tools.python:
            self.skipTest("system Python 3 not installed")
        status, headers, data = self.request(payload={"language": "Python", "source": "if python"})
        self.assertEqual(status, 422)
        self.assertNotIn("Content-Disposition", headers)
        self.assertIn("SyntaxError", json.loads(data)["error"])

    def test_invalid_target_pair(self):
        self.assertEqual(self.request(payload={"language": "Java", "source": JAVA, "target": "elf"})[0], 400)
        self.assertEqual(self.request(payload={"language": "Python", "source": PYTHON, "target": None})[0], 400)

    def test_real_linux_elf(self):
        if not (self.tools.native_cpp or self.tools.zig_home):
            self.skipTest("system G++ or Zig required")
        status, headers, data = self.request(payload={"language": "C++", "source": CPP, "target": "elf"})
        self.assertEqual(status, 200, data[:1000])
        self.assertEqual(headers["Content-Type"], "application/x-elf")
        self.assertIn("ScaryProject.elf", headers["Content-Disposition"])
        self.assertTrue(app.check_elf_x64(data))

    def check_target_elf(self, target, other):
        status, headers, data = self.request(payload={"language": "C++", "source": CPP, "target": target})
        self.assertEqual(status, 200, data[:1000])
        self.assertEqual(headers["Content-Type"], "application/x-elf")
        self.assertIn(f"ScaryProject-{target}.elf", headers["Content-Disposition"])
        self.assertTrue(app.check_extra_elf(data, target))
        self.assertFalse(app.check_extra_elf(data, other))
        return data

    def test_real_android_arm64(self):
        if not self.tools.ndk_toolchain:
            self.skipTest("set SCARYCODER_TEST_NDK")
        data = self.check_target_elf("android-arm64", "linux-arm64")
        self.assertFalse(app.check_extra_elf(data.replace(b"/system/bin/linker64", b"/system/bin/linker65"), "android-arm64"))

    def test_real_android_armv7(self):
        if not self.tools.ndk_toolchain:
            self.skipTest("set SCARYCODER_TEST_NDK")
        self.check_target_elf("android-armv7", "android-arm64")

    def test_real_linux_arm64(self):
        if not self.tools.zig_home:
            self.skipTest("set SCARYCODER_TEST_ZIG")
        self.check_target_elf("linux-arm64", "android-arm64")

    def test_real_jar(self):
        if not self.tools.java_home:
            self.skipTest("set SCARYCODER_TEST_JDK")
        status, headers, data = self.request(payload={"language": "Java", "source": JAVA})
        self.assertEqual(status, 200, data[:1000])
        self.assertEqual(headers["Content-Type"], "application/java-archive")
        self.assertIn("ScaryProject.jar", headers["Content-Disposition"])
        with zipfile.ZipFile(io.BytesIO(data)) as jar:
            self.assertIn(b"Main-Class: fixture.Example\r\n", jar.read("META-INF/MANIFEST.MF"))
            self.assertTrue(jar.read("fixture/Example.class").startswith(b"\xca\xfe\xba\xbe"))

    def test_invalid_java_no_artifact(self):
        if not self.tools.java_home:
            self.skipTest("set SCARYCODER_TEST_JDK")
        status, headers, data = self.request(payload={"language": "Java", "source": "public class Main { not-java }"})
        self.assertEqual(status, 422)
        self.assertNotIn("Content-Disposition", headers)
        self.assertTrue(json.loads(data)["error"])

    def test_real_windows_exe(self):
        if not self.tools.zig_home:
            self.skipTest("set SCARYCODER_TEST_ZIG")
        status, headers, data = self.request(payload={"language": "C++", "source": CPP})
        self.assertEqual(status, 200, data[:1000])
        self.assertEqual(headers["Content-Type"], "application/vnd.microsoft.portable-executable")
        self.assertIn("ScaryProject.exe", headers["Content-Disposition"])
        self.assertTrue(app.check_pe_x64(data))


if __name__ == "__main__":
    unittest.main()
