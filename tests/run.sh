#!/usr/bin/env bash
# أمر واحد: الفحص الشامل + مصفوفة الأدوار + تقرير PDF
set -e
cd /workspace/qa
python3 e2e_check.py || true
python3 roles_matrix.py || true
python3 make_report.py
cp report.pdf /downloads/qa-report.pdf
echo "التقرير: /downloads/qa-report.pdf"
