#!/bin/bash
# محرر المستندات العربية — تشغيل على ماك بضغطة واحدة (دبل كليك على الملف)
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo ""
  echo "  لازم تنزّل Node.js الأول عشان البرنامج يشتغل"
  echo "  هنفتحلك صفحة التحميل: نزّل نسخة LTS وثبّتها بالضغطات العادية،"
  echo "  وبعدين اقفل النافذة دي وشغّل الملف ده من الأول."
  echo ""
  open https://nodejs.org/ 2>/dev/null || xdg-open https://nodejs.org/ 2>/dev/null
  read -p "اضغط Enter للإغلاق..."
  exit 1
fi

if [ ! -d node_modules ]; then
  echo ""
  echo "  أول مرة: بنثبّت الحزم المطلوبة... استنى من دقيقة لـ 5 دقايق"
  echo "  (لازم تكون متصل بالنِت في الخطوة دي — بتحصل مرة واحدة بس)"
  echo ""
  npm install --no-audit --no-fund || {
    echo "حصلت مشكلة في التثبيت — اتأكد إن النِت شغال وشغّل الملف تاني"
    read -p "اضغط Enter للإغلاق..."
    exit 1
  }
fi

if [ ! -f .next/BUILD_ID ]; then
  echo ""
  echo "  بنجهّز البرنامج للمرة الأولى... استنى"
  echo ""
  npm run build || {
    echo "حصلت مشكلة في تجهيز البرنامج — جرب تاني"
    read -p "اضغط Enter للإغلاق..."
    exit 1
  }
fi

echo ""
echo "  البرنامج هيفتح على المتصفح بعد ثواني على العنوان: http://localhost:3000"
echo "  مهم: خلي النافذة دي مفتوحة طول ما أنت شغال — لو قفلتها البرنامج هيقفل"
echo ""
( sleep 5; open http://localhost:3000 2>/dev/null || xdg-open http://localhost:3000 2>/dev/null ) &
PORT=3000 node .next/standalone/server.js
