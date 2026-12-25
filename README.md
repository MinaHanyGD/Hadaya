# هدايا العيد — خدمة براعم

ملفات الموقع: index.html · app.js · map.js · style.css · map-data.json · data.json  (ارفعهم على GitHub Pages)

## ربط جوجل شيت
1. افتح Apps Script بتاع شيت الحضور والصق محتوى Code.gs.
2. Deploy ← Manage deployments ← New version (نفس الرابط).
3. شغّل setup() مرة واحدة.

## تحديث البيانات
    pip install openpyxl
    python tools/build_data.py Bara3em_System_Final.xlsx
ثم ارفع data.json الجديد ومجلد photos/. البرنامج بيستخرج صور الأطفال الموجودة كصور غنية داخل الإكسيل ويحوّلها إلى ملفات منفصلة مرتبطة بالكود.

## الخريطة
مضبوطة تلقائيًا (GEO_REF في app.js). مكانك بيتحرك عليها وإنت ماشي بعد ما تسمح للمتصفح بالموقع. الدقة تقريبية (حوالي 100–150 متر).
