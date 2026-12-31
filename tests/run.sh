#!/usr/bin/env bash
# أمر واحد: فحص شامل + تقرير PDF
set -e
cd /workspace/qa
python3 e2e_check.py || true          # الفحص بيسجل الفشل ومابيوقفش
python3 make_report.py
cp report.pdf /downloads/qa-report.pdf
echo "التقرير: /downloads/qa-report.pdf"
