#!/bin/bash
cd "$(dirname "$0")"
command -v python3 >/dev/null || { echo "Python مش متثبت. نزّله من https://www.python.org/downloads/"; read; exit; }
while true; do
  echo; echo "===== مكنسة المخطوطات ====="
  echo "1) افحص كل المكتبات (libraries_1000.csv) وقولي أنهي ينفع"
  echo "2) اسحب مكتبة كاملة (اكتب رابطها)"
  echo "3) خروج"
  read -p "اختار رقم: " ch
  case "$ch" in
    1) python3 sweep.py check libraries_1000.csv ;;
    2) read -p "رابط المكتبة: " url; read -p "كلمة بحث (اختياري، Enter للكل): " q; python3 sweep.py pull "$url" --query "$q" ;;
    3) exit ;;
  esac
done
