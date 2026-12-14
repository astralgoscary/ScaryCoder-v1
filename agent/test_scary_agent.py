import argparse
import contextlib
import http.server
import json
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
import scary_agent as agent

TOKEN = "preview-local-test-token-for-companion"
VALID = "def square(n):\n    return n * n\n"
INVALID = "def square(:\n    return 0\n"

@contextlib.contextmanager
def serve(handler):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try: yield server.server_port
    finally:
        server.shutdown()
        server.server_close()
        thread.join()

class AgentTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        self.source = self.root / "square.py"
        self.source.write_text("def square(n):\n    return n\n")
        self.before = self.source.read_text()
        self.args = argparse.Namespace(workspace=self.root,file="square.py",target="pyz",task="Fix square",
                                       attempts=2,apply=False)
    def test_repair_shows_diff_without_write(self):
        prompts=[]
        replies=iter([INVALID,VALID])
        def model(prompt):
            prompts.append(prompt)
            return next(replies)
        def build(l,t,s): return (True, "proof") if s==VALID else (False,"syntax error")
        patch_text, proof, steps = agent.exercise(self.args,model,build)
        self.assertEqual((proof,steps),("proof",2))
        self.assertIn("syntax error",prompts[1])
        self.assertIn("+    return n * n",patch_text)
        self.assertEqual(self.source.read_text(),self.before)
    def test_explicit_apply_preserves_basic_mode(self):
        self.args.apply=True
        self.source.chmod(0o640)
        agent.exercise(self.args,lambda *a: VALID,lambda *a: (True,"proof"))
        self.assertEqual(self.source.read_text(),VALID)
        self.assertEqual(self.source.stat().st_mode & 0o777,0o640)
    def test_conflict_before_apply(self):
        self.args.apply=True
        def compile_modified(*args):
            self.source.write_text("# concurrent edit\n")
            return True,"proof"
        with self.assertRaisesRegex(agent.Failure,"changed"):
            agent.exercise(self.args,lambda *a: VALID,compile_modified)
        self.assertEqual(self.source.read_text(),"# concurrent edit\n")
    def test_never_writes_on_failed_build(self):
        self.args.apply=True
        self.args.attempts=1
        with self.assertRaisesRegex(agent.Failure,"No candidate"):
            agent.exercise(self.args,lambda *a: VALID,lambda *a:(False,"error"))
        self.assertEqual(self.source.read_text(),self.before)
    def test_invalid_paths_and_symlinks(self):
        self.args.apply=True
        for path in ["../square.py","./square.py",".git/square.py","sub//square.py"]:
            self.args.file=path
            with self.assertRaises(agent.Failure):
                agent.exercise(self.args,lambda *a: self.fail("model called"),None)
        (self.root/"link.py").symlink_to(self.source)
        self.args.file="link.py"
        with self.assertRaises(OSError):
            agent.exercise(self.args,lambda *a: self.fail("model called"),None)
        (self.root/"folder").symlink_to(self.root,target_is_directory=True)
        self.args.file="folder/square.py"
        with self.assertRaises(OSError):
            agent.exercise(self.args,lambda *a: self.fail("model called"),None)
    def test_hardlink_and_fifo_rejected(self):
        os.link(self.source,self.root/"alias.py")
        with self.assertRaises(agent.Failure):
            agent.exercise(self.args,lambda *a: self.fail("model called"),None)
        os.mkfifo(self.root/"fifo.py")
        self.args.file="fifo.py"
        with self.assertRaises(agent.Failure):
            agent.exercise(self.args,lambda *a: self.fail("model called"),None)
    def test_repeat_stops_and_source_remains(self):
        with self.assertRaisesRegex(agent.Failure,"repeated"):
            agent.exercise(self.args,lambda *a: self.before,lambda *a:self.fail("built duplicate"))
        self.assertEqual(self.source.read_text(),self.before)
    def test_refuses_writes_if_format_mismatch(self):
        self.args.target="jar"
        with self.assertRaises(agent.Failure):
            agent.exercise(self.args,None,None)
    def test_terminal_escape(self):
        self.assertEqual(agent.clean("one\x1b[2J\ntwo"),"one\\u001b[2J\ntwo")
    def test_local_http_ignores_redirect(self):
        class Redirect(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                self.send_response(302);self.send_header("Location","https://example.invalid");self.end_headers()
            def log_message(self,*a): pass
        with serve(Redirect) as port, self.assertRaisesRegex(agent.Failure,"Redirect"):
            agent.loop_model("test","local",port)
    def test_static_python_contract_prompts_repair_without_running(self):
        self.args.verify_symbol=["square"]
        self.args.apply=True
        model=iter(["def renamed(n):\n    return n*n\n",VALID])
        prompts=[]
        def propose(prompt):
            prompts.append(prompt)
            return next(model)
        _,_,steps=agent.exercise(self.args,propose,lambda *a:(True,"verified"))
        self.assertEqual(steps,2)
        self.assertIn("Preserve required top-level function",prompts[1])
        self.assertEqual(self.source.read_text(),VALID)
    def test_cloud_does_not_send_without_explicit_opt_in(self):
        args=["--workspace",str(self.root),"--file","square.py","--task","Fix square","--target","pyz","--model","cloud-demo","--backend","cloud"]
        with patch.object(agent,"generate") as generate:
            self.assertEqual(agent.main(args),2)
            generate.assert_not_called()
    def test_opted_in_cloud_preserves_local_review(self):
        args=["--workspace",str(self.root),"--file","square.py","--task","Fix square","--target","pyz","--model","cloud-demo","--backend","cloud","--allow-cloud","--json-report","--verify-symbol","square"]
        import io
        with patch.dict(os.environ,{"SCARYCODER_BUILD_TOKEN":TOKEN}), patch.object(agent,"generate",return_value=VALID) as m, patch.object(agent,"build",return_value=(True,"proof")), contextlib.redirect_stdout(io.StringIO()) as out:
            self.assertEqual(agent.main(args),0)
        result=json.loads(out.getvalue())
        self.assertFalse(result["applied"])
        self.assertEqual(result["static_functions"],["square"])
        self.assertIn("return n",m.call_args.args[0])
        self.assertNotIn(TOKEN,m.call_args.args[0])
        self.assertTrue(m.call_args.kwargs["allow_cloud"])
        self.assertEqual(self.source.read_text(),self.before)
    def test_cloud_aborts_probable_credential(self):
        args=["--workspace",str(self.root),"--file","square.py","--task","Fix square","--target","pyz","--model","cloud-demo","--backend","cloud","--allow-cloud"]
        self.source.write_text("# "+TOKEN+"\n"+self.before)
        with patch.dict(os.environ,{"SCARYCODER_BUILD_TOKEN":TOKEN}), patch.object(agent,"generate") as m:
            self.assertEqual(agent.main(args),1)
            m.assert_not_called()
    def test_real_companion_http_with_mock_model_then_repair(self):
        try: import companion
        except ImportError: self.skipTest("Put the compiler companion on PYTHONPATH.")
        tools=companion.Tools.resolve(None,None)
        replies=iter([INVALID,VALID]);received=[]
        class Model(http.server.BaseHTTPRequestHandler):
            def do_POST(self):
                received.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
                data=json.dumps({"choices":[{"message":{"content":next(replies)}}]}).encode()
                self.send_response(200);self.send_header("Content-Length",str(len(data)));self.end_headers();self.wfile.write(data)
            def log_message(self,*a): pass
        with companion.Bridge(("127.0.0.1",0),tools,TOKEN) as bridge, serve(Model) as model_port:
            thread=threading.Thread(target=bridge.serve_forever,daemon=True)
            thread.start()
            try:
                with patch.dict(os.environ,{"SCARYCODER_BUILD_TOKEN":TOKEN}):
                    result=agent.main(["--workspace",str(self.root),"--file","square.py","--task","Fix square",
                                       "--target","pyz","--model","fixture","--model-port",str(model_port),
                                       "--build-port",str(bridge.server_port),"--apply"])
            finally:
                bridge.shutdown()
                thread.join()
        self.assertEqual(result,0)
        self.assertEqual(len(received),2)
        self.assertIn("SyntaxError",received[1]["messages"][0]["content"])
        self.assertEqual(self.source.read_text(),VALID)

if __name__ == "__main__": unittest.main()
