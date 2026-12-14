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
        try:
            cls.tools = app.Tools.resolve(jdk, zig)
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
        con = http.client.HTTPConnection(app.HOST, self.server.server_port, timeout=195)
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
