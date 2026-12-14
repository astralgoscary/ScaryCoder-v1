import io
import json
import os
import ssl
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

try:
    from . import openai_responses as api
except ImportError:
    import openai_responses as api

KEY = "sk-fake-test-key"
MODEL = "example-model-id"


class FakeResponse:
    def __init__(self, status=200, body=None, headers=None):
        self.status = status
        self.stream = io.BytesIO(body if body is not None else good())
        self.headers = headers or {}
        self.max_read = None
        self.closed = False

    def getheader(self, name):
        return self.headers.get(name)

    def read(self, amount):
        self.max_read = amount
        return self.stream.read(amount)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.closed = True


def good(text="Source review only.", additional=()):
    return json.dumps({
        "status": "completed",
        "output": [
            *additional,
            {"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": text}]},
        ],
    }).encode()


class ResponsesTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.workspace = Path(self.temp.name)
        env = patch.dict(os.environ, {"OPENAI_API_KEY": KEY}, clear=True)
        env.start()
        self.addCleanup(env.stop)
        connection = patch.object(api.http.client, "HTTPSConnection")
        self.http = connection.start()
        self.addCleanup(connection.stop)
        self.connection = self.http.return_value
        self.connection.getresponse.return_value = FakeResponse()

    def generate(self, prompt="Explain this source.", **kwargs):
        kwargs.setdefault("allow_cloud", True)
        kwargs.setdefault("model", MODEL)
        return api.generate(prompt, **kwargs)

    def assert_error(self, code, callback, no_request=False):
        with self.assertRaises(api.CloudError) as result:
            callback()
        self.assertEqual(result.exception.code, code)
        self.assertNotIn(KEY, str(result.exception))
        if no_request:
            self.http.assert_not_called()

    def payload(self):
        args, kwargs = self.connection.request.call_args
        self.assertEqual(args, ("POST", "/v1/responses"))
        return json.loads(kwargs["body"]), kwargs["headers"]

    def test_no_consent_no_environment_file_or_transport_access(self):
        with patch.object(api, "os") as mock_os:
            self.assert_error(
                "consent", lambda: api.generate("ask", model=MODEL, workspace=self.workspace, files=["a.py"]), True
            )
            mock_os.environ.get.assert_not_called()
        self.assert_error("consent", lambda: self.generate(allow_cloud="yes"), True)

    def test_prompt_only_fixed_endpoint_no_tools_or_storing(self):
        self.assertEqual(self.generate(), "Source review only.")
        self.assertEqual(self.http.call_args.args, ("api.openai.com", 443))
        self.assertEqual(self.http.call_args.kwargs["timeout"], 25)
        context = self.http.call_args.kwargs["context"]
        self.assertTrue(context.check_hostname)
        self.assertEqual(context.verify_mode, ssl.CERT_REQUIRED)
        self.assertIsNone(context.keylog_filename)
        payload, headers = self.payload()
        self.assertEqual(headers["Authorization"], "Bearer " + KEY)
        self.assertEqual(payload["model"], MODEL)
        self.assertEqual(payload["input"][0]["content"], [{"type": "input_text", "text": "Explain this source."}])
        self.assertEqual(payload["tools"], [])
        self.assertEqual(payload["tool_choice"], "none")
        self.assertFalse(payload["store"])
        self.assertFalse(payload["stream"])
        self.assertNotIn(KEY, json.dumps(payload))
        self.connection.close.assert_called_once()

    def test_only_explicit_selected_relative_utf8_files(self):
        folder = self.workspace / "src"
        folder.mkdir()
        (folder / "first.py").write_text("# Пример\nprint(1)\n", encoding="utf-8")
        (folder / "unused.py").write_text("must not be sent")
        self.generate(workspace=self.workspace, files=["src/first.py", "src\\first.py"])
        payload, _ = self.payload()
        source = payload["input"][0]["content"][1]["text"]
        body = json.loads(source.split("\n", 1)[1])
        self.assertEqual(body, [{"path": "src/first.py", "content": "# Пример\nprint(1)\n"}])
        self.assertNotIn(str(self.workspace), source)
        self.assertNotIn("must not be sent", source)

    def test_invalid_and_secret_scope_is_dropped_before_network(self):
        for name in ["../x.py", "nested/../x.py", "/secret", "C:\\secret", ".git/config", ".env.local", "x.id_rsa/key.pem", "auth/token.json"]:
            with self.subTest(name=name):
                self.assert_error("path", lambda: self.generate(workspace=self.workspace, files=[name]), True)
        self.assert_error("path", lambda: self.generate(files=["a.py"]), True)
        self.assert_error("path", lambda: self.generate(workspace=self.workspace, files="a.py"), True)

    def test_symlink_including_interior_is_rejected(self):
        with tempfile.TemporaryDirectory() as outside:
            directory = Path(outside)
            target = directory / "external.py"
            target.write_text("secret")
            try:
                (self.workspace / "symlink.py").symlink_to(target)
                (self.workspace / "link").symlink_to(directory, target_is_directory=True)
            except (OSError, NotImplementedError):
                self.skipTest("symlinks unavailable")
            for name in ["symlink.py", "link/external.py"]:
                with self.subTest(name=name):
                    self.assert_error("path", lambda: self.generate(workspace=self.workspace, files=[name]), True)

    def test_rejects_non_regular_files_and_hardlinks(self):
        original = self.workspace / "original.py"
        original.write_text("secret")
        try:
            os.link(original, self.workspace / "linked.py")
        except (OSError, NotImplementedError):
            self.skipTest("hard linking unavailable")
        self.assert_error("path", lambda: self.generate(workspace=self.workspace, files=["linked.py"]), True)
        if hasattr(os, "mkfifo"):
            os.mkfifo(self.workspace / "fifo")
            self.assert_error("path", lambda: self.generate(workspace=self.workspace, files=["fifo"]), True)

    def test_prompt_and_scope_byte_limits(self):
        (self.workspace / "big.py").write_bytes(b"a" * (api._MAX_FILE + 1))
        self.assert_error("size", lambda: self.generate(workspace=self.workspace, files=["big.py"]), True)
        self.assert_error("size", lambda: self.generate("я" * (api._MAX_PROMPT // 2 + 1)), True)
        for number in range(5):
            (self.workspace / f"{number}.py").write_bytes(b"a" * api._MAX_FILE)
        self.assert_error("size", lambda: self.generate(workspace=self.workspace, files=[f"{n}.py" for n in range(5)]), True)
        self.assert_error("size", lambda: self.generate(workspace=self.workspace, files=["x.py"] * 13), True)

    def test_invalid_text_encoding_fails_closed(self):
        (self.workspace / "binary.py").write_bytes(b"safe\x00binary\xff")
        self.assert_error("file_encoding", lambda: self.generate(workspace=self.workspace, files=["binary.py"]), True)

    def test_key_is_required_and_cannot_leak_through_inputs_or_output(self):
        with patch.dict(os.environ, {"OPENAI_API_KEY": ""}):
            self.assert_error("authorization", lambda: self.generate(), True)
        with patch.dict(os.environ, {"OPENAI_API_KEY": "invalid\r\nInjected: yes"}):
            self.assert_error("authorization", lambda: self.generate(), True)
        self.assert_error("credential", lambda: self.generate("do not send " + KEY), True)
        (self.workspace / "source.py").write_text("export = " + KEY)
        self.assert_error("credential", lambda: self.generate(workspace=self.workspace, files=["source.py"]), True)
        self.connection.getresponse.return_value = FakeResponse(body=good("unexpected echo: " + KEY))
        self.assert_error("credential", lambda: self.generate())

    def test_never_follows_redirect_or_reads_error_body(self):
        response = FakeResponse(307, headers={"Location": "https://untrusted.example/"}, body=KEY.encode())
        self.connection.getresponse.return_value = response
        self.assert_error("redirect", lambda: self.generate())
        self.http.assert_called_once()
        self.assertIsNone(response.max_read)
        self.assertTrue(response.closed)

    def test_service_errors_and_transport_messages_are_redacted(self):
        for status, code in [(401, "authorization"), (403, "authorization"), (429, "rate_limit"), (500, "http")]:
            with self.subTest(status=status):
                response = FakeResponse(status, body=KEY.encode())
                self.connection.getresponse.return_value = response
                self.assert_error(code, lambda: self.generate())
                self.assertIsNone(response.max_read)
        self.connection.request.side_effect = OSError(KEY)
        self.assert_error("transport", lambda: self.generate())

    def test_response_content_limits_precheck_and_read_bound(self):
        headers = FakeResponse(headers={"Content-Length": str(api._MAX_RESPONSE + 1)})
        self.connection.getresponse.return_value = headers
        self.assert_error("size", lambda: self.generate())
        self.assertIsNone(headers.max_read)
        streaming = FakeResponse(body=b"x" * (api._MAX_RESPONSE + 5))
        self.connection.getresponse.return_value = streaming
        self.assert_error("size", lambda: self.generate())
        self.assertEqual(streaming.max_read, api._MAX_RESPONSE + 1)

    def test_only_completed_assistant_text_is_returned(self):
        rendered = FakeResponse(body=good(additional=[{"type": "reasoning", "summary": [{"text": "private reasoning"}]}]))
        self.connection.getresponse.return_value = rendered
        self.assertEqual(self.generate(), "Source review only.")
        cases = [
            (b"{invalid", "format"),
            (b'{"status":"incomplete"}', "incomplete"),
            (good(additional=[{"type": "function_call", "name": "never_execute", "arguments": "{}"}]), "format"),
            (b'{"status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"refusal","refusal":"reason"}]}]}', "refusal"),
            (good("  "), "empty"),
            (good("prefix\u001b]unsafe"), "format"),
            (good("broken \ud800"), "format"),
        ]
        for body, code in cases:
            with self.subTest(code=code):
                self.connection.getresponse.return_value = FakeResponse(body=body)
                self.assert_error(code, lambda: self.generate())

    def test_configuration_is_validated_before_network(self):
        self.assert_error("model", lambda: self.generate(model="https://untrusted.example/"), True)
        self.assert_error("config", lambda: self.generate(timeout=True), True)
        self.assert_error("config", lambda: self.generate(max_output_tokens=9000), True)


if __name__ == "__main__":
    unittest.main()
