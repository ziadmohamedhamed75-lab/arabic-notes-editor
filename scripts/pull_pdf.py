#!/usr/bin/env python3
"""Pull window.__b64 from the browser in chunks and save as PDF."""
import subprocess, base64, sys, json

def ab_eval(expr: str) -> str:
    r = subprocess.run(
        ["agent-browser", "eval", expr, "--json"],
        capture_output=True, text=True, timeout=120,
    )
    out = r.stdout.strip()
    try:
        j = json.loads(out)
        # json structure: {"success": true, "data": {"result": ...}, "error": null}
        v = j.get("data", {}).get("result") if isinstance(j, dict) else None
        if v is None:
            v = j
    except Exception:
        v = out
    if isinstance(v, str):
        return v
    return str(v)

def main(path: str):
    total = int(ab_eval("window.__b64.length").strip().strip('"'))
    print("b64 total:", total)
    parts = []
    CH = 150000
    i = 0
    while i * CH < total:
        seg = ab_eval(f"window.__b64.slice({i*CH}, {(i+1)*CH})")
        seg = seg.strip()
        if seg.startswith('"') and seg.endswith('"'):
            seg = seg[1:-1]
        parts.append(seg)
        i += 1
        print(f"chunk {i}: {len(seg)} chars")
    b64 = "".join(parts)
    print("assembled b64:", len(b64))
    if len(b64) != total:
        print("WARN: length mismatch!", file=sys.stderr)
    data = base64.b64decode(b64)
    with open(path, "wb") as f:
        f.write(data)
    print("saved:", path, len(data), "bytes")

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "/tmp/out.pdf")
