"""مستقبل بسيط: أي POST يتبعت له بيتحفظ في ملف — عشان نجرب ملفات التصدير
اللي نزلتها من البرنامج نفسها (نفس البايتات اللي المستخدم بينزلها)."""
import http.server
import sys

OUT = sys.argv[2] if len(sys.argv) > 2 else "/home/z/my-project/scripts/tmp_export_capture.bin"

class H(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(n)
        with open(OUT, "wb") as f:
            f.write(body)
        print(f"saved {n} bytes", flush=True)
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(b"ok")

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.end_headers()

    def log_message(self, *a):
        pass

http.server.HTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
