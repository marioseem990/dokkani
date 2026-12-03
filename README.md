# دكاني (Dokkani)

متجر أونلاين صغير لأصحاب المتاجر على انستجرام وفيسبوك في مصر: لينك متجر، منتجات، أوردرات، ورسائل واتساب.

- الموقع: https://dokkani-ebg5.onrender.com
- الـ API: `api/` (Node + Express + MongoDB)
- الواجهة: `web/` (React + Vite)

## التشغيل

```bash
cd api && npm install && npm run dev
cd web && npm install && npm run dev
```

## متغيرات البيئة (Render)

| المتغير | وظيفته |
| --- | --- |
| `MONGODB_URI` أو `MONGO_HOST`/`DB_USER`/`DB_PASS`/`DB_NAME` | قاعدة البيانات |
| `JWT_SECRET` | توقيع جلسات الدخول |
| `GEMINI_API_KEY` | المساعد الذكي وكتابة نصوص الإعلانات |
| `AI_MONTHLY_CAP` | أقصى عدد طلبات ذكاء اصطناعي لكل تاجر في الشهر (الافتراضي 200، وحساب برو ٥ أضعاف) |
| `APPS_SCRIPT_URL` + `APPS_SCRIPT_KEY` | ريلاي الإيميل (Google Apps Script) |
| `NOTIFY_EMAIL` / `MAIL_FROM` | إيميل صاحب المشروع |
| `BACKUP_KEY` | مفتاح تشغيل النسخة الاحتياطية من برّه (`/api/cron/backup?key=...`) |
| `BACKUP_EMAIL` | الإيميل اللي بتوصل عليه النسخة (افتراضيًا `NOTIFY_EMAIL`) |
| `ADMIN_EMAILS` | إيميلات لوحة الإدارة |

## المصادقة الثنائية (2FA)

تفعيلها من «الإعدادات» → «المصادقة الثنائية»: بيتولّد مفتاح TOTP، تضيفه في Google Authenticator أو Authy،
وبعدها كل دخول بيطلب كود ٦ أرقام. وقت التفعيل بتظهر ٨ أكواد استرجاع مرة واحدة (مخزّنة مشفّرة/hashed) —
كل كود بيشتغل مرة واحدة لو التطبيق ضاع. استرجاع الباسورد بالإيميل مابيديش جلسة لو الـ 2FA مفعّلة.

## النسخ الاحتياطي

كل يوم (أول طلب بعد ما تعدّي ٢٣ ساعة، أو نداء خارجي على `/api/cron/backup?key=$BACKUP_KEY`)
بيتعمل dump مضغوط ومشفّر (AES-256-GCM بمفتاح `BACKUP_KEY`) لكل الجداول ويتبعت مرفق على إيميل صاحب المشروع من ريلاي Apps Script.
من غير `BACKUP_KEY` الملف مش هيتفتح، وبدون المفتاح على السيرفر مفيش نسخة بتتبعت أصلاً. النسخة بتتحفظ في الإنبوكس الخاص بس (مش لينك عام). سجل النسخ في collection اسمه `backups`.

الاسترجاع:

```bash
# نزّل المرفق dokkani-backup-*.json.gz.enc من الإيميل، وبعدها (BACKUP_KEY نفس القيمة اللي على Render):
cd api && BACKUP_KEY=... node scripts/restore.js /path/to/dokkani-backup-2026-12-03.json.gz.enc
```

السكربت بيفضّي كل collection موجودة في النسخة ويرجّعها زي ما كانت (بنفس الـ `_id`).
