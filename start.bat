@echo off
chcp 65001 >nul
title محرر المستندات العربية
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  ==============================================================
  echo   لازم تنزّل Node.js الأول عشان البرنامج يشتغل على جهازك
  echo.
  echo   هنفتحلك صفحة التحميل دلوقتي:
  echo     1) نزّل نسخة LTS وثبّتها بالضغطات العادية ^"Next Next Install^"
  echo     2) اقفل النافذة دي وشغّل ملف start.bat من الأول
  echo  ==============================================================
  start "" https://nodejs.org/
  pause
  exit /b
)

if not exist node_modules (
  echo.
  echo  أول مرة: بنثبّت الحزم المطلوبة... استنى من دقيقة لـ 5 دقايق
  echo  (لازم تكون متصل بالنِت في الخطوة دي — بتحصل مرة واحدة بس)
  echo.
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo  حصلت مشكلة في التثبيت — اتأكد إن النِت شغال وقفل وافتح start.bat تاني
    pause
    exit /b
  )
)

if not exist ".next\BUILD_ID" (
  echo.
  echo  بنجهّز البرنامج للمرة الأولى (من دقيقة لـ 5 دقايق)... استنى
  echo.
  call npm run build
  if errorlevel 1 (
    echo.
    echo  حصلت مشكلة في تجهيز البرنامج — اتأكد إن النِت شغال وجرب تاني
    pause
    exit /b
  )
)

echo.
echo  ==============================================================
echo   البرنامج هيفتح على المتصفح بعد ثواني على العنوان:
echo     http://localhost:3000
echo.
echo   مهم: خلي النافذة دي مفتوحة طول ما أنت شغال بالبرنامج —
echo   لو قفلتها البرنامج هيقفل، وعشان ترجع دوس start.bat من الأول
echo  ==============================================================
echo.
start "" cmd /c "timeout /t 5 /nobreak >nul & start "" http://localhost:3000"
set PORT=3000
node ".next\standalone\server.js"
pause
