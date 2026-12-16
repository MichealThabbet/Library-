@echo off
chcp 65001 >nul
cd /d "%~dp0"
where python >nul 2>nul || (echo Python مش متثبت. نزّله من https://www.python.org/downloads/ وعلّم Add to PATH وبعدين شغّل الملف ده تاني. & pause & exit /b)
:menu
echo.
echo ===== مكنسة المخطوطات =====
echo 1) افحص كل المكتبات (libraries_1000.csv) وقولي أنهي ينفع
echo 2) اسحب مكتبة كاملة (اكتب رابطها)
echo 3) خروج
set /p ch=اختار رقم: 
if "%ch%"=="1" python sweep.py check libraries_1000.csv
if "%ch%"=="2" (
  set /p url=رابط المكتبة: 
  set /p q=كلمة بحث (اختياري، Enter للكل): 
  call python sweep.py pull "%%url%%" --query "%%q%%"
)
if "%ch%"=="3" exit /b
goto menu
