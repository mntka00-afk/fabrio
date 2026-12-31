#!/usr/bin/env bash
# أمر واحد: الفحص الشامل + مصفوفة الأدوار + تقرير PDF + تنظيف مصانع الفحص
set -e
cd /workspace/qa
python3 e2e_check.py || true
python3 roles_matrix.py || true
python3 ops_deep.py || true
python3 make_report.py
cp report.pdf /downloads/qa-report.pdf
python3 cleanup.py || true          # مابنمسحش لو فيه فشل — عشان نقدر نشوف المشكلة
echo "التقرير: /downloads/qa-report.pdf"
