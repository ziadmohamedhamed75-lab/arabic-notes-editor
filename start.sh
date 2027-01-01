#!/bin/bash
# محرر المستندات العربية — تشغيل على لينكس
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo ""
  echo "  لازم تنزّل Node.js الأول من nodejs.org (نسخة LTS)"
  echo "  وبعدين شغّل الملف ده من الأول."
  echo ""
  exit 1
fi

if [ ! -d node_modules ]; then
  echo ""
  echo "  أول مرة: بنثبّت الحزم المطلوبة... استنى من دقيقة لـ 5 دقايق"
  echo ""
  npm install --no-audit --no-fund || {
    echo "حصلت مشكلة في التثبيت — اتأكد إن النِت شغال وشغّل الملف تاني"
    exit 1
  }
fi

if [ ! -f .next/BUILD_ID ]; then
  echo ""
  echo "  بنجهّز البرنامج للمرة الأولى... استنى"
  echo ""
  npm run build || {
    echo "حصلت مشكلة في تجهيز البرنامج — جرب تاني"
    exit 1
  }
fi

echo ""
echo "  البرنامج هيفتح على المتصفح بعد ثواني على العنوان: http://localhost:3000"
echo ""
( sleep 5; xdg-open http://localhost:3000 2>/dev/null ) &
PORT=3000 node .next/standalone/server.js
