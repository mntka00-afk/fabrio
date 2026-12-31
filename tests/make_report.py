#!/usr/bin/env python3
"""بيبني تقرير عربي (HTML ثم PDF) من نتيجة الفحص /workspace/qa/last-run.json."""
import json, datetime, html, subprocess, os

data = json.load(open('/workspace/qa/last-run.json'))
items = list(data['items'])
for extra in ('/workspace/qa/roles-matrix.json', '/workspace/qa/ops-deep.json'):
    try:
        items += json.load(open(extra))['items']
    except Exception:
        pass
s = {'pass': sum(1 for i in items if i['status'] == 'pass'),
     'fail': sum(1 for i in items if i['status'] == 'fail'),
     'total': len(items)}
fails = [i for i in items if i['status'] == 'fail']
passes = [i for i in items if i['status'] == 'pass']
areas = []
for i in items:
    if i['area'] not in areas:
        areas.append(i['area'])

EXPLAIN = {
 'كود العميل مشترك بين المصانع (C-001)': (
   'أكواد العملاء والخامات والموديلات مسجّلة <b>فريدة على مستوى القاعدة كلها</b>، مش على مستوى المصنع. '
   'يعني لو مصنع تاني عنده عميل بكود C-001، مصنعك مش هيقدر يضيف عميل بنفس الكود — '
   'وهيطلع له خطأ «تكرار» من غير ما يعرف السبب. ده هيوقف أول مصنع تاني يشتغل على النظام.',
   'كل مصنع لازم يكون له أكواده المستقلة (القيد يبقى على factory_id + code مع بعض).'),
 'العامل يقدر يسجل قص': (
   'العامل مسموح له في الشاشة يسجل قص، لكن الدالة بتقفل صف المخزون بـ FOR UPDATE، '
   'والعامل مالوش صلاحية تعديل على المخزون — فالنتيجة إن الدالة مابتلاقيش الخامة وتطلع رسالة مضللة '
   '«الخامة غير كافية» وهو عنده ٢٠٠ متر في المخزن.',
   'القص لازم يشتغل لدور العامل (أو يتشال من صلاحياته من الشاشة لو مش مقصود).'),
 'المحاسب مسموح يحصّل': (
   'نفس سبب مشكلة العامل: دالة التحصيل بتقفل صف العميل بـ FOR UPDATE، والمحاسب مالوش صلاحية تعديل على العملاء، '
   'فبتطلع «العميل مش موجود في المصنع الحالي» — يعني <b>المحاسب مش قادر يسجل أي تحصيل</b>، '
   'وده أكبر خطر لأن التحصيل هو شغل المحاسب الأساسي.',
   'التحصيل لازم يشتغل لدور المحاسب.'),
}

def badge(st):
    return '<span class="badge ok">عدّى</span>' if st == 'pass' else '<span class="badge no">وقع</span>'

rows = []
for a in areas:
    group = [i for i in items if i['area'] == a]
    gp = sum(1 for i in group if i['status'] == 'pass')
    gf = len(group) - gp
    rows.append(f'<h2>{html.escape(a)} <span class="cnt">{gp} عدّى / {gf} وقع</span></h2>')
    rows.append('<table>')
    for i in group:
        rows.append('<tr><td class="st">' + badge(i['status']) + '</td><td>' + html.escape(i['title']) + '</td>'
                    + '<td class="det">' + html.escape(str(i['actual']))[:180] + '</td></tr>')
    rows.append('</table>')

fails_html = []
for i in fails:
    ex = EXPLAIN.get(i['title'])
    fails_html.append(f'''
    <div class="failbox">
      <h3>{html.escape(i['title'])}</h3>
      <p><b>المتوقع:</b> {html.escape(i['expected'])}</p>
      <p><b>اللي حصل فعلًا:</b> <code>{html.escape(i['actual'][:300])}</code></p>
      {f'<p><b>يعني إيه لصاحب المصنع:</b> {ex[0]}</p><p><b>الإصلاح المقترح:</b> {ex[1]}</p>' if ex else ''}
    </div>''')

not_tested = [
 ('طباعة الفاتورة وشكلها على A4 و80mm', 'شكل الورق نفسه مش بيتقاس بالـAPI. محتاج فتح الفاتورة وطباعتها PDF ومقارنة الشكل بعينك.'),
 ('الموبايل والعرض على شاشة صغيرة', 'محتاج فتح الشاشات على مقاس موبايل وتصويرها.'),
 ('الضغط والسرعة مع بيانات كبيرة', 'الفحص بيشتغل على بيانات صغيرة. الأداء الحقيقي محتاج آلاف الفواتير.'),
 ('وصول إيميل «نسيت كلمة المرور»', 'محتاج صندوق بريد حقيقي + إعداد SMTP (لسه مش متظبط).'),
 ('الصلاحيات على مستوى الشاشات (مين يشوف إيه)', 'اتفحص على مستوى قاعدة البيانات، مش على مستوى إخفاء الأزرار في الواجهة.'),
 ('الفاتورة الإلكترونية (ZATCA / ETA)', 'غير موجودة أصلًا في النظام — مش عيب في التشغيل، بس لازم تتقال قبل التسويق في الخليج.'),
 ('مرتجع العميل', 'اتشال من البرنامج بقرار المالك (ديسمبر ٢٠٢٥). الفحص بيتأكد إنه فاضل مقفول ومحدش يقدر يستدعيه.'),
 ('مرتجع المورد (شاشة مستقلة)', 'الشاشة موجودة كملف بس مش متحمّلة في البرنامج، والصلاحية مسحوبة. المرتجع للمورد بيتم حاليًا من شاشة المشتريات (مستند خصم/مرتجع) وهو اللي متفحص.'),
]

html_doc = f'''<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>
@page {{ size:A4; margin:14mm 12mm; }}
body {{ font-family:"Cairo","Noto Naskh Arabic",sans-serif; font-size:11.5pt; line-height:1.7; color:#15202b; }}
h1 {{ font-size:21pt; margin:0 0 2px; }}
h2 {{ font-size:14pt; margin:16px 0 6px; border-bottom:2px solid #17202b; padding-bottom:3px; }}
h3 {{ font-size:12.5pt; margin:0 0 4px; }}
.sub {{ color:#6b7684; font-size:10.5pt; margin:0 0 12px; }}
.kpis {{ display:flex; gap:10px; margin:12px 0 4px; }}
.kpi {{ flex:1; border:1px solid #e3e8ee; border-radius:9px; padding:9px 12px; }}
.kpi b {{ display:block; font-size:20pt; }}
.kpi span {{ color:#6b7684; font-size:10pt; }}
.badge {{ display:inline-block; padding:1px 7px; border-radius:5px; font-size:9.5pt; font-weight:700; }}
.badge.ok {{ background:#e7f4ec; color:#22683f; }}
.badge.no {{ background:#fdecec; color:#a3271f; }}
table {{ width:100%; border-collapse:collapse; margin-bottom:6px; }}
td {{ border-bottom:1px solid #eef0f3; padding:5px 4px; vertical-align:top; font-size:10.5pt; }}
td.st {{ width:52px; }} td.det {{ color:#5d6876; font-size:9.5pt; width:40%; }}
.cnt {{ font-size:9.5pt; color:#6b7684; font-weight:400; }}
.failbox {{ border:1px solid #f0c9c6; background:#fff8f7; border-radius:9px; padding:9px 12px; margin:8px 0; }}
.failbox code {{ background:#fff; padding:1px 5px; border-radius:4px; font-size:9.5pt; direction:ltr; display:inline-block; }}
ul {{ margin:4px 0; padding-right:18px; }} li {{ margin:2px 0; font-size:10.5pt; }}
</style></head><body>
<h1>تقرير فحص برنامج مصنعي</h1>
<p class="sub">فحص آلي شامل — {datetime.datetime.now().strftime('%Y-%m-%d %H:%M')} · المصنع المستخدم في الفحص: فحص آلي (منفصل تمامًا عن بياناتك)</p>
<p class="sub">بيانات الفحص (المصنع والحسابات) بتتمسح أوتوماتيك بعد كل تشغيل ناجح. لو التشغيل وقع، بتتساب مكانها للمراجعة.</p>

<div class="kpis">
  <div class="kpi"><b>{s['total']}</b><span>إجمالي الفحوص</span></div>
  <div class="kpi"><b style="color:#22683f">{s['pass']}</b><span>عدّت</span></div>
  <div class="kpi"><b style="color:#a3271f">{s['fail']}</b><span>وقعت</span></div>
</div>

<h2>الخلاصة في سطرين</h2>
<p>{'كل الفحوص عدّت. البرنامج سليم في المسارات اللي اتفحصت.' if not fails else
   f'البرنامج شغال في {s["pass"]} فحص من {s["total"]}، وفيه <b>{s["fail"]} مشاكل حقيقية</b> لازم تتصلح قبل أي عميل — أهمها إن <b>المحاسب مش قادر يسجل تحصيل</b> و<b>العامل مش قادر يسجل قص</b>.'}</p>

{''.join(f'<div class="failbox"><h3>⚠ {html.escape(i["title"])}</h3><p><b>المتوقع:</b> {html.escape(i["expected"])}</p><p><b>اللي حصل:</b> <code>{html.escape(i["actual"][:250])}</code></p>' + (f'<p><b>يعني إيه:</b> {EXPLAIN[i["title"]][0]}</p><p><b>الإصلاح المقترح:</b> {EXPLAIN[i["title"]][1]}</p>' if i["title"] in EXPLAIN else '') + '</div>' for i in fails)}

<h2>تفاصيل كل الفحوص</h2>
{''.join(rows)}

<h2>اللي الأداة مش بتقدر تختبره آليًا</h2>
<ul>{''.join(f'<li><b>{html.escape(a)}:</b> {html.escape(b)}</li>' for a, b in not_tested)}</ul>

<p class="sub" style="margin-top:14px">إعادة التشغيل بعد أي تعديل: <code>bash /workspace/qa/run.sh</code> — بيشتغل على مصنع اختبار جديد كل مرة ومابيلمسش بياناتك.</p>
</body></html>'''

open('/workspace/qa/report.html', 'w').write(html_doc)
subprocess.run(['google-chrome', '--headless', '--disable-gpu', '--no-sandbox',
                '--print-to-pdf=/workspace/qa/report.pdf', '--no-pdf-header-footer', '/workspace/qa/report.html'],
               capture_output=True)
print('report.pdf', os.path.getsize('/workspace/qa/report.pdf'))
