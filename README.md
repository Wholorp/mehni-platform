# مِهْنِي · Mehni

منصة سعودية لإدارة المسار المهني — بناء سيرة ذاتية احترافية، تحليلها، اقتراح مسارات وظيفية، ومطابقتها مع الوظائف.

## المميزات

- **بناء السيرة الذاتية**: قوالب متعددة، تخطيطات احترافية، تصدير PDF
- **تحليل وتقييم**: مؤشر ATS، تنبيه على النقاط الضعيفة، اقتراحات تحسين
- **مسارات مهنية**: توصيات حسب الخلفية والمهارات
- **مطابقة الوظائف**: مقارنة السيرة الذاتية مع وصف الوظيفة وتعديلها لتناسبها
- **مقابلة تدريبية**: تدريب تفاعلي على أسئلة الـ HR والتقني
- **لوحة تحكم للأدمن**: إدارة المستخدمين، الإعدادات، الإحصائيات، خطط الاشتراك
- **ثنائي اللغة**: عربي + إنجليزي

## التقنيات

- **Framework**: Next.js 16 (App Router) + React 19
- **اللغة**: TypeScript
- **التنسيق**: Tailwind CSS 4 + shadcn/ui
- **قاعدة البيانات**: PostgreSQL عبر Supabase + Prisma
- **المصادقة**: NextAuth + Clerk
- **الذكاء الاصطناعي**: Anthropic Claude + Google Gemini
- **الدفع**: Telr
- **الاستضافة**: Vercel + Supabase

## التشغيل المحلي

### المتطلبات

- Node.js 20+
- حساب Supabase (للقاعدة)
- مفاتيح API: Claude، Gemini، Clerk

### الخطوات

```bash
# نسخ المستودع
git clone https://github.com/Wholorp/mehni-platform.git
cd mehni-platform

# تثبيت التبعيات
npm install

# نسخ ملف البيئة وتعبئته
cp .env.example .env

# توليد Prisma client + تطبيق المخطط
npx prisma generate
npx prisma db push

# تشغيل الخادم
npm run dev
```

افتح [http://localhost:3000](http://localhost:3000).

## المتغيرات البيئية

راجع `.env.example` للقائمة الكاملة. الأساسية:

- `DATABASE_URL` و `DIRECT_URL` — Postgres connection
- `NEXTAUTH_URL` و `AUTH_SECRET`
- مفاتيح Claude / Gemini للذكاء الاصطناعي
- مفاتيح Supabase للتخزين

## بنية المشروع

```
src/
  app/              صفحات Next.js + API routes
  components/       مكونات الواجهة
  services/         منطق الأعمال (parsing, scoring, tailoring...)
  lib/              أدوات مشتركة (auth, db, ai clients)
prisma/
  schema.prisma     مخطط قاعدة البيانات
scripts/            سكربتات إدارية
```

## السكربتات

```bash
npm run dev        تطوير
npm run build      بناء للإنتاج
npm run start      تشغيل النسخة المبنية
npm run lint       فحص الكود
```

## الترخيص

ملكية خاصة. جميع الحقوق محفوظة.
