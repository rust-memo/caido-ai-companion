# caido-ai-companion — رفيق الذكاء الاصطناعي

إضافة [Caido](https://caido.io) لتشغيل نماذج الذكاء الاصطناعي محلياً أو عبر
سطر الأوامر، مع طبقات حماية قوية وإجراءات آمنة وإدارة جلسات منظّمة.

> **الحالة:** 0.5.1 — نسخة تجريبية. يُفضَّل تجربتها في بيئة اختبار قبل اعتمادها
> في إنتاج حسّاس.

---

## الميزات

- **أربعة مزوّدي نماذج** (`OllamaAdapter`, `CodexAdapter`,
  `QwenAdapter`, `ClaudeAdapter`) خلف واجهة `ProviderAdapter` موحّدة.
- **قوائم اختيار للنماذج المكتشفة** بدل كتابة اسم النموذج يدويًا.
- **مكتبة ClaudeBrain** لعرض الـPlaybooks والبحث فيها وتفعيلها يدويًا أو
  اختيار الأنسب تلقائيًا لكل طلب عبر Auto Router.
- **Send to AI Companion** داخل قوائم الطلب والاستجابة وHTTP History.
- **لوحة تحليل جانبية** للنتيجة والثقة والخطوات والاختبارات اليدوية.
- **هوية ثابتة للمساعد** في `packages/backend/src/AI_COMPANION.md`.
- **طبقة تنقية قوية** تزيل ترويسات التفويض وملفات الـ JWT ومفاتيح
  AWS/Stripe/GitHub/Slack/OpenAI/Anthropic والمفاتيح الخاصة PEM/SSH
  وأي base64/hex ذات سياق حسّاس.
- **نظام إجراءات آمن** بقدرات محدودة:
  `fetchRequest`, `httpqlSearch`, `createReplayDraft`,
  `sendRequestInScope`, `createFindingDraft`. الإجراءات عالية الخطورة
  تتطلب توكن موافقة يُعاد من الرسالة الأصلية.
- **قاعدة SQLite محلية** مفصولة حسب المشروع للجلسات والرسائل
  والمرفقات وقائمة الإجراءات وسجل التدقيق.
- **إدارة دوران منفردة** — الإضافة كلها تشغّل توليداً واحداً فقط في اللحظة،
  ويمكن إلغاءها من الواجهة.
- **واجهة Vue مظلمة** بأربعة تبويبات (محادثة، جلسات، Brain، إعدادات) ومع معاينة
  للتنقية قبل الإرسال.

---

## البداية السريعة

```bash
pnpm install
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

| المزوّد     | سحابي؟ | المتطلّب                                          |
| ----------- | ------ | -------------------------------------------------- |
| `OLLAMA`    | لا     | خادم Ollama على `http://127.0.0.1:11434` واسم النموذج |
| `CODEX`     | نعم    | ملف `codex` التنفيذي على PATH أو مسار مخصّص         |
| `QWEN`      | نعم    | ملف `qwen` التنفيذي على PATH أو مسار مخصّص         |
| `CLAUDE`    | نعم    | ملف `openclaude` و`~/.openclaude/settings.json`     |

توفّر صفحة "الإعدادات" زر **Probe** للاختبار الفوري.

---

## ضمانات السلامة

1. **لا اتصال صامت.** الإضافة لا تستدعي نموذجاً بعيداً دون أمر صريح من
   المستخدم.
2. **دوران واحد في الإضافة.** الإلغاء من الواجهة يوقف المُولِّد فوراً.
3. **معاينة إلزامية.** المزوّدون السحابيون يرفضون الجولات التي تفتقر إلى
   موجه المستخدم، وزر **Preview** يكشف ما سيُرسل.
4. **تنقية افتراضية** لكل من ترويسة التفويض، وملفات الـ Cookie،
   والمفاتيح الحساسة في JSON.
5. **توكنات الموافقة.** `sendRequestInScope` و `createReplayDraft`
   تتطلب توكن موافقة يُعاد يدوياً للمستخدم.
6. **تنقية المخرجات.** تمر إضافي على رد النموذج يمسح أي قيمة صُنفت
   كسرّ، لمنع تسرّب القيم عبر صدى النموذج.
7. **سجل تدقيق كامل.** كل دورة، وكل إجراء، وكل موافقة/رفض تُسجَّل.

---

## البنية

```
packages/
  backend/src/
    types.ts            ─ الأنواع المشتركة (RPC, events, settings)
    redactor.ts         ─ منطق التنقية
    store.ts            ─ قاعدة SQLite للجلسات والرسائل والتدقيق
    actions.ts          ─ خمسة إجراءات مع تحقق وموافقة
    orchestrator.ts     ─ إدارة دورة الواجهة وإلغائها
    adapters/
      types.ts          ─ عقد ProviderAdapter
      transport.ts      ─ مساعدات لتشغيل العمليات وقراءة JSON-Streams
      ollama.ts         ─ HTTP /api/chat
      codex.ts          ─ `codex exec --json --sandbox read-only`
      qwen.ts           ─ `qwen --input-format stream-json`
      claude.ts         ─ OpenClaude وبروفايلات المزوّدين
    index.ts            ─ تسجيل الاستدعاءات والأحداث
  frontend/src/
    index.ts            ─ تركيب الواجهة
    App.vue             ─ هيكل التبويبات
    sdk.ts              ─ مكوّن إضافي SDK معيّن الأنواع
    plugins/confirm.ts  ─ حوار التأكيد
    views/
      ChatView.vue
      SessionsView.vue
      SettingsView.vue
    styles/ai-companion.css
```

العقد بين الخلفية والواجهة معرَّف بالكامل في
`packages/backend/src/types.ts`.

حالة مطابقة الخطة موثقة بصراحة في
[`docs/IMPLEMENTATION_STATUS.md`](./docs/IMPLEMENTATION_STATUS.md). تكامل قائمة
سياق الطلبات ولوحة نتائج التحليل متاحان؛ بطاقات الإجراءات الكاملة ما زالت جزئية.

---

## التوثيق الإضافي

- [README.en.md](./README.md) — النسخة الإنجليزية الكاملة.
- [CHANGELOG.md](./CHANGELOG.md) — سجل الإصدارات.
- [docs/SECURITY.md](./docs/SECURITY.md) — تفاصيل سياسة التنقية.
- [docs/WORKFLOWS.md](./docs/WORKFLOWS.md) — أنماط استخدام مقترحة.

---

## الرخصة

MIT. اطّلع على [LICENSE](./LICENSE).
