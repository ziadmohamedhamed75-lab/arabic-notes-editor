#!/usr/bin/env python3
# ============================================================
# تجهيز حزمة النشر (.zcode-site/stage) لموقع «ملاحظات»
# المبنى standalone من Next.js + الاعتماديات المطلوبة وقت التشغيل:
#   - node_modules/next        (سيرفر Next الإنتاجي — CJS خالص)
#   - node_modules/z-ai-web-dev-sdk  (الوحيدة التانية في تتبّع nft)
# كلها JS نقي بدون binaries أصلية، والساندبوكس linux x86-64 زي السحابة بالظبط.
# من غير أي أسرار: مفيش .env ولا .z-ai-config.
# ============================================================
import os
import shutil
import sys

ROOT = "/home/z/my-project"
STAGE = os.path.join(ROOT, ".zcode-site", "stage")
STANDALONE = os.path.join(ROOT, ".next", "standalone")

def copytree(src, dst, skip_map=True):
    """نسخة مجلد مع تجاهل ملفات .map الكبيرة المالحة للتشغيل."""
    def ignore(dir_path, names):
        if not skip_map:
            return []
        return [n for n in names if n.endswith(".map")]
    shutil.copytree(src, dst, ignore=ignore, dirs_exist_ok=True)

def main():
    assert os.path.isfile(os.path.join(STANDALONE, "server.js")), "البناء standalone مش موجود — شغّل npm run build الأول"
    assert os.path.isfile(os.path.join(ROOT, "node_modules", "next", "package.json")), "node_modules/next مش موجود"

    # 1) مرحلة نضيفة من الأول
    if os.path.exists(os.path.join(ROOT, ".zcode-site")):
        shutil.rmtree(os.path.join(ROOT, ".zcode-site"))
    os.makedirs(STAGE)

    # 2) مخرجات البناء المستقل: server.js + package.json + public/ + .next/
    #    بنعدي على node_modules بتاع standalone — قفل الاعتماديات بتاعنا
    #    هو اللي بيتحط (نضيف من غير sharp/typescript اللي مش محتاجينهم)
    for item in os.listdir(STANDALONE):
        if item == "node_modules":
            continue
        s = os.path.join(STANDALONE, item)
        d = os.path.join(STAGE, item)
        if os.path.isdir(s):
            copytree(s, d)
        else:
            shutil.copy2(s, d)

    # 2.5) أمان: Next standalone بينسخ .env من جذر المشروع — لازم يتشال فورًا
    # (السحابة مينفعش توصل أسرار، و deploy بيرفض الحزمة لو لقيتها)
    for envname in (".env", ".env.production", ".env.local", ".env.development",
                    ".env.test", ".env.production.local", ".env.development.local"):
        p = os.path.join(STAGE, envname)
        if os.path.exists(p):
            os.remove(p)
            print(f"أمان: اتشال {envname} من الحزمة ✓")

    # 3) الاعتماديات الإنتاجية (JS نقي — نفس المنصة linux x86-64)
    #    بنمشي في قفل الاعتماديات (dependencies) الباني لباين لحد ما يخلص،
    #    ونسيب الـ optional زي @next/swc (binaries أصلية مش محتاجينها وقت التشغيل).
    import json
    nm = os.path.join(STAGE, "node_modules")
    os.makedirs(nm, exist_ok=True)
    done = set()
    queue = ["next", "z-ai-web-dev-sdk"]
    skipped_optional = []
    while queue:
        name = queue.pop(0)
        if name in done:
            continue
        done.add(name)
        src = os.path.join(ROOT, "node_modules", name)
        if not os.path.isdir(src):
            sys.exit(f"اعتمادية ناقصة من node_modules المحلي: {name}")
        copytree(src, os.path.join(nm, name))
        with open(os.path.join(src, "package.json"), encoding="utf-8") as f:
            meta = json.load(f)
        for opt, ver in (meta.get("optionalDependencies") or {}).items():
            skipped_optional.append(opt)
        # الـ dependencies والـ peerDependencies بيتلاحقوا الاتنين — react/react-dom
        # بيتحملوا وقت التشغيل من سيرفر Next حتى لو peers.
        # لكن الـ peers الاختيارية (زي sharp وtypescript) مينفعش تتبعت — إما
        # binaries ضخمة أو أدوات بناء مش محتاجينها وقت التشغيل.
        meta_optional = meta.get("peerDependenciesMeta") or {}
        for field in ("dependencies", "peerDependencies"):
            for dep, ver in (meta.get(field) or {}).items():
                if dep not in done and not meta_optional.get(dep, {}).get("optional"):
                    if os.path.isdir(os.path.join(ROOT, "node_modules", dep)):
                        queue.append(dep)
    print("قفل الاعتماديات:", sorted(done))
    print("اتسابّت (optional، مفيش منها حاجة وقت التشغيل):", sorted(set(skipped_optional)))

    # 4) package.json مختصر بمطابقة الحقيقة: اللي موجود فعلاً في node_modules
    pkg = {
        "name": "notes-arabic-editor",
        "version": "0.2.1",
        "private": True,
        "dependencies": {
            "next": "^16.1.1",
            "z-ai-web-dev-sdk": "^0.0.18",
        },
    }
    import json
    with open(os.path.join(STAGE, "package.json"), "w", encoding="utf-8") as f:
        json.dump(pkg, f, indent=2)

    # 4.5) start.sh — نقطة دخول السحابة (bash start.sh): LF و executables
    start_sh = """#!/bin/sh
# تشغيل «ملاحظات» على السحابة — بورت 3000 افتراضيًا، وبحترم PORT لو محطوط
export HOST=0.0.0.0
export HOSTNAME=0.0.0.0
export NODE_OPTIONS=--max-old-space-size=768
export PORT="${PORT:-3000}"
exec node server.js
"""
    with open(os.path.join(STAGE, "start.sh"), "w", encoding="utf-8", newline="\n") as f:
        f.write(start_sh)
    os.chmod(os.path.join(STAGE, "start.sh"), 0o755)
    print("start.sh اتكتب (LF + تنفيذ) ✓")

    # 5) التحقق: مفيش أسرار ولا symlinks مكسورة
    for root, dirs, files in os.walk(STAGE):
        for n in files:
            if n == ".env" or n == ".z-ai-config":
                sys.exit(f"خطأ أمني: لقيت {n} جوه الحزمة!")
        for n in dirs:
            p = os.path.join(root, n)
            if os.path.islink(p) and not os.path.exists(os.path.join(p)):
                sys.exit(f"symlink مكسور: {p}")

    # 6) تقرير الحجم
    total = 0
    count = 0
    biggest = []
    for root, dirs, files in os.walk(STAGE):
        for n in files:
            p = os.path.join(root, n)
            sz = os.path.getsize(p)
            total += sz
            count += 1
            biggest.append((sz, p.replace(STAGE + "/", "")))
    biggest.sort(reverse=True)
    print(f"الحزمة جاهزة: {count} ملف، {total/1024/1024:.1f} MB (غير مضغوطة)")
    print("أكبر 5 ملفات:")
    for sz, p in biggest[:5]:
        print(f"  {sz/1024/1024:.2f} MB  {p}")
    over25 = [b for b in biggest if b[0] > 25 * 1024 * 1024]
    if over25:
        sys.exit(f"خطأ: ملفات أكبر من 25MB: {over25}")

if __name__ == "__main__":
    main()
