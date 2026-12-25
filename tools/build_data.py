#!/usr/bin/env python3
"""
build_data.py — بيحوّل ملف الإكسيل لملف data.json اللي الموقع بيقراه.

الاستخدام:
    pip install openpyxl
    python tools/build_data.py Bara3em_System_Final.xlsx

بعد ما يخلص: ارفع data.json على GitHub مكان القديم. (ماترفعش ملف الإكسيل!)
"""
import sys, re, json, math, os, zipfile
import xml.etree.ElementTree as ET
import openpyxl

# ---- إعدادات الربط بجوجل شيت (نفس اللي في Apps Script) ----
API = 'https://script.google.com/macros/s/AKfycbzgxXkV92S5zB-zSKSdP_X297KZy6GFePpKFwmVitDeUvG6NmAkjMpOtmVq9FgyfMVspQ/exec'
KEY = 'Mina_Bra3em'

# ---- تحويل إحداثيات صفحة الخريطة لإحداثيات الـ SVG (1000x700) ----
X0, Y0, K = 70, 50, 1000 / 1230
def vb(x, y): return round((x - X0) * K, 1), round((y - Y0) * K, 1)

# اسم الشارع | صيغ البحث (مفصولة بـ |) | المنطقة | x | y  (بوحدات صفحة الخريطة الأصلية)
STREETS = [["ترعة حمزة", "ترعه حمزه", 4, 365, 737], ["عطوه حسن", "عطوه حسن", 4, 362, 648], ["عطية عبد اللطيف", "عطيه عبد اللطيف", 3, 514, 712], ["جميل عبد اللطيف", "جميل عبد اللطيف", 4, 507, 739], ["المرديني", "المرديني", 4, 215, 700], ["فخري سيدهم", "فخري سيدهم|فخرى سيدهم", 4, 344, 719], ["محمد علي خليل", "محمد علي خليل|محمد على خليل", 4, 371, 694], ["عبد الملاك حنين", "عبد الملاك حنين", 4, 277, 711], ["أحمد رفاعي", "احمد رفاعي", 4, 348, 660], ["البشرى", "البشري", 4, 373, 482], ["أبو سيف", "ابو سيف", 4, 353, 512], ["الحسامي", "الحسامي", 4, 332, 553], ["فايز متري", "فايز متري", 3, 428, 591], ["فايق جبريل", "فايق جبريل", 3, 466, 571], ["محمد مغاوري", "محمد مغاوري|احمد مغاوري", 3, 539, 485], ["عبد العاطي أحمد عليوة", "عبد العاطي احمد عليوه", 3, 566, 621], ["روفائيل سليمان", "روفائيل سليمان|رفائيل سليمان", 3, 706, 575], ["مرزوق مرزوق", "مرزوق مرزوق|مرزق مرزوق", 4, 400, 410], ["علي أبو عيش", "علي ابو عيش|على ابو عيش", 4, 380, 450], ["خميس شحاتة", "خميس شحاته", 4, 316, 530], ["اسكندر مسعود", "اسكندر مسعود", 4, 389, 616], ["عبد الشافي حسن", "عبد الشافي حسن", 2, 394, 274], ["سعيد علي أحمد", "سعيد علي احمد", 2, 353, 265], ["مختار سالم", "مختار سالم", 2, 312, 233], ["صادق جرجس", "صادق جرجس", 2, 307, 262], ["محمد عبد الحليم", "محمد عبد الحليم", 2, 289, 337], ["محمد عبد الله سلام", "محمد عبد الله سلام", 2, 491, 365], ["إمام إبراهيم", "امام ابراهيم", 2, 462, 355], ["محيي الدين عطية", "محيي الدين عطيه", 1, 380, 180], ["محمد صالح", "محمد صالح", 2, 375, 215], ["أسامة خليل", "اسامه خليل", 1, 480, 130], ["محمد عسكر", "محمد عسكر", 1, 471, 110], ["شارع المدارس", "شارع المدارس|ش المدارس", 6, 790, 545], ["دياب فهمي", "دياب فهمي", 5, 741, 439], ["عبد الله جبرة", "عبد الله جبره", 5, 745, 420], ["الكواكبي", "الكواكبي", 5, 841, 503], ["عاصم", "عاصم", 5, 882, 512], ["نصر الدين محمد", "نصر الدين محمد", 5, 687, 368], ["فوزي كيرلس", "فوزي كيرلس", 5, 686, 348], ["حسين العقبي", "حسين العقبي|العقبي", 5, 728, 320], ["حسن رضوان", "حسن رضوان", 5, 712, 378], ["نصر هندي", "نصر هندي", 5, 800, 410], ["الشيخ الأشموني", "الشيخ الاشموني", 6, 816, 614], ["محمود سامي عامر", "محمود سامي عامر", 6, 775, 671], ["حسين محمد", "حسين محمد", 6, 814, 719], ["نجيب شكور", "نجيب شكور", 6, 935, 744], ["علي شعراوي", "علي شعراوي", 8, 985, 553], ["حامد رضوان", "حامد رضوان", 8, 1066, 675], ["قاسم أمين", "قاسم امين", 7, 1030, 155], ["الشيخ الشيمي", "الشيخ الشيمي|اسماعيل الشيمي", 7, 1012, 217], ["علي بهجت", "علي بهجت", 9, 1164, 221], ["ولي العهد", "ولي العهد", 9, 1139, 525], ["مصر والسودان", "مصر والسودان", 9, 1228, 453], ["الشيخ المنفلوطي", "الشيخ المنفلوطي|المنفلوطي", 9, 1175, 407], ["حمزة فتح الله", "حمزه فتح الله", 9, 1171, 271], ["الشيخ المرصفي", "المرصفي", 9, 1194, 333], ["شارع سويدان", "سويدان", 8, 1094, 530], ["أحمد محمد فرج", "احمد محمد فرج", 5, 800, 240]]

def norm(s):
    s = re.sub(r'[\u064B-\u0652\u0640]', '', str(s or ''))
    for a, b in (('أ', 'ا'), ('إ', 'ا'), ('آ', 'ا'), ('ى', 'ي'), ('ة', 'ه'), ('ؤ', 'و'), ('ئ', 'ي')): s = s.replace(a, b)
    return re.sub(r'\s+', ' ', s).strip()

ALIASES = sorted([(norm(a), i) for i, r in enumerate(STREETS) for a in r[1].split('|') if a], key=lambda t: -len(t[0]))
OUT = re.compile(r'الجيزه|الاسكندريه|القليوبيه|شبرا|الخصوص|النزهه|العباسيه|المرج|الزيتون|الحرفين|عزبه النخل|عزبه عامر|القصيرين|العمرانيه|عزبه منصور')
EXT = re.compile(r'(?:شارع|ش)\s+(.+?)(?:\s*[-–،؛;/]|\s+(?:شقه|الدور|دور|متفرع|المليحه|حدائق|النزهه|عزبه|الخصوص|القاهره|الجيزه|رقم)\b|$)')
# الخليج المصري شارع طويل: بنوزّع الأرقام على طوله
KHALEEG = [(330, 151), (230, 328), (165, 520), (140, 700)]

def phone(v):
    s = re.sub(r'\D', '', str(v or ''))
    if len(s) == 10 and s[0] != '0': s = '0' + s
    return s if len(s) >= 10 else ''

def locate(addr, idx_in_street):
    """بترجّع (المنطقة, الشارع, x, y)  —  zone: 1..9 | m (شارع مش مرسوم) | o (بعيد) | n (من غير عنوان)"""
    line = norm(addr.split('\n')[0])
    if not line: return 'n', '', None, None
    in_area = bool(re.search(r'المليحه|حدائق القبه', line))
    if OUT.search(line) and not in_area: return 'o', '', None, None
    m = EXT.search(line); name = m.group(1).strip() if m else ''
    num = re.match(r'\s*(\d+)', line); num = int(num.group(1)) if num else 0
    if 'الخليج المصري' in name or 'الخليج المصري' in line.replace('ى', 'ي'):
        t = min(num / 400.0, 1) * (len(KHALEEG) - 1); i = min(int(t), len(KHALEEG) - 2); f = t - i
        x = KHALEEG[i][0] + (KHALEEG[i + 1][0] - KHALEEG[i][0]) * f; y = KHALEEG[i][1] + (KHALEEG[i + 1][1] - KHALEEG[i][1]) * f
        zx = 4 if y > 480 else 2 if y > 250 else 1
        return str(zx), 'الخليج المصري', *vb(x, y), 'kh%d' % num
    hit = next((i for a, i in ALIASES if a in name), None)
    if hit is None: hit = next((i for a, i in ALIASES if a in line), None)
    if hit is None: return 'm', name, None, None
    st = STREETS[hit]; x, y = vb(st[3], st[4])
    return str(st[2]), st[0], x, y, hit

def main(xlsx, out='data.json'):
    wb = openpyxl.load_workbook(xlsx, data_only=True)
    ws = wb.worksheets[0]
    photo_by_row = {}

    # Images in Excel 365 are stored as rich-value images in xl/media.
    # vm on a cell points to its rich-value relationship; the vm number
    # also identifies imageN.jpeg in this workbook format.
    with zipfile.ZipFile(xlsx) as z:
        rel_root = ET.fromstring(z.read('xl/richData/_rels/richValueRel.xml.rels'))
        rel_ns = '{http://schemas.openxmlformats.org/package/2006/relationships}'
        image_by_rid = {}
        for rel in rel_root.findall(rel_ns + 'Relationship'):
            rid = rel.get('Id')
            target = rel.get('Target', '')
            if rel.get('Type', '').endswith('/image') and target:
                image_by_rid[rid] = os.path.basename(target)

        sheet_root = ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
        sheet_ns = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
        for cell in sheet_root.findall('.//' + sheet_ns + 'c'):
            vm = cell.get('vm')
            rid = 'rId' + vm if vm else ''
            ref = cell.get('r', '')
            if rid not in image_by_rid:
                continue
            row_match = re.search(r'(\d+)$', ref)
            if not row_match:
                continue
            photo_by_row[int(row_match.group(1))] = image_by_rid[rid]

    out_dir = os.path.dirname(os.path.abspath(out))
    photos_dir = os.path.join(out_dir, 'photos')
    os.makedirs(photos_dir, exist_ok=True)
    photo_files = {}
    with zipfile.ZipFile(xlsx) as z:
        for row, media_name in photo_by_row.items():
            src = 'xl/media/' + media_name
            if src not in z.namelist():
                continue
            ext = os.path.splitext(media_name)[1].lower() or '.jpg'
            # Resolve the final child ID after reading the spreadsheet row.
            photo_files[row] = (src, ext)

    kids, used = [], {}
    for row_num, r in enumerate(ws.iter_rows(min_row=6, values_only=True), start=6):
        if not r[1] or not r[2]: continue
        addr = str(r[9] or '').strip()
        res = locate(addr, 0); zone, street, x, y = res[:4]
        child_id = str(r[1]).strip()
        photo = ''
        photo_source = photo_files.get(row_num)
        if photo_source:
            src, ext = photo_source
            filename = child_id + ext
            with zipfile.ZipFile(xlsx) as z:
                with open(os.path.join(photos_dir, filename), 'wb') as photo_file:
                    photo_file.write(z.read(src))
            photo = 'photos/' + filename
        k = dict(id=str(r[1]).strip(), name=re.sub(r'\s+', ' ', str(r[2])).strip(), cls=str(r[5] or '').strip(), year=str(r[4] or '').strip(),
                 addr=re.sub(r'\s*\n\s*', ' - ', addr), street=street, zone=zone, x=x, y=y, approx=x is not None,
                 mom=phone(r[7]), dad=phone(r[8]), active=str(r[12] or '').strip() != 'غير نشط', notes=str(r[11] or '').strip(),
                 photo=photo)
        if x is not None:                       # نفرّد الدبابيس اللي على نفس الشارع شوية
            n = used[res[4]] = used.get(res[4], 0) + 1; a = (n - 1) * 2.4; rad = 0 if n == 1 else 5 + 2.5 * ((n - 1) // 6)
            k['x'] = round(x + rad * math.cos(a), 1); k['y'] = round(y + rad * math.sin(a), 1)
        kids.append(k)
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(dict(config=dict(api=API, key=KEY), kids=kids), f, ensure_ascii=False)
    from collections import Counter
    print('الأطفال:', len(kids), '| توزيع المناطق:', dict(sorted(Counter(k['zone'] for k in kids).items())))
    return kids

if __name__ == '__main__':
    if len(sys.argv) < 2: sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'data.json')
