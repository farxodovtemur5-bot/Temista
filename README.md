# Instagram AI bot

Komment va direktga sizning uslubingizda javob beradi, qiziqqan mijozni Telegramga o'tkazadi va tayyor leadni sizga yuboradi.

## 1. Serverga joylash (Railway)

1. Shu papkani GitHub'dagi **yopiq** (private) repozitoriyga yuklang.
2. [railway.com](https://railway.com) da **New Project → Deploy from GitHub repo** ni tanlang.
3. Servisga **Volume** qo'shing, mount path: `/data`. Busiz har yangilanishda suhbatlar va sozlamalar o'chib ketadi.
4. **Settings → Networking → Generate Domain** ni bosing. Shu manzil sizning panelingiz.
5. Manzilni **darhol** oching va parol yarating: panel birinchi kirgan odamga parol yaratishni taklif qiladi.

Railway'da hech qanday o'zgaruvchi (Variables) kerak emas. Token va kalitlarning hammasi paneldan kiritiladi va bazada shifrlangan holda saqlanadi.

**Parolni unutsangiz:** Variables'ga vaqtincha yangi `ADMIN_PASSWORD` qo'shing (oldin ishlatilmagan, kamida 10 belgi), shu parol bilan kiring, keyin o'zgaruvchini o'chiring.

Render ham bo'ladi, lekin `/data` ga ulangan doimiy disk kerak va servis uxlab qolmaydigan tarifda turishi lozim.
Faqat bitta nusxa (replica) ishlating.

## 2. Ulanishlar

Paneldagi **Ulanishlar** sahifasini tartib bilan to'ldiring.

**Instagram.** Akkaunt Business yoki Creator va ochiq (public) bo'lishi kerak.
1. [developers.facebook.com](https://developers.facebook.com) da app oching, Instagram xabar va kontentini boshqarish yo'nalishini tanlang.
2. **API setup with Instagram login** bo'limida akkauntingizni qo'shing, **Generate token** bosing. Token va **Instagram app secret** ni panelga kiriting.
3. Webhook qismiga paneldagi Callback URL va Verify token'ni qo'ying, `comments` va `messages` ni yoqing.
4. Privacy policy URL'ni app sozlamasiga kiriting va appni **Live** qiling.
5. Instagram ilovasida ulangan vositalarga xabarlarga kirish ruxsatini yoqing.

Meta menyu nomlarini o'zgartirib turadi, joyi biroz boshqacha bo'lishi mumkin.

> **Komment kelmasa:** Meta hujjatining bir joyida komment hodisalari uchun *Advanced Access* kerak deyilgan, boshqa joyida o'z akkauntingiz uchun *Standard Access* yetarli deyilgan. Direkt ishlab, komment kelmasa, `instagram_business_manage_comments` uchun App Review topshiring.

**OpenRouter.** API kalitni kiriting. Model: `openai/gpt-6-luna`.

**Telegram.** @BotFather'dan bot oching, tokenni kiriting, so'ng "O'zimni ulash" ni bosing.

## 3. Botni o'rgatish

**Bot** sahifasini to'ldiring. Eng muhimi ikkita:
- **O'z xabarlaringizdan namuna**: 5-10 ta haqiqiy javobingiz. Bot sizga o'xshashi shunga bog'liq.
- **Ko'p beriladigan savollar**: bot faqat shu yerdagi narx va shartlarni aytadi.

O'ng tomondagi **Sinab ko'rish** da mijoz bo'lib yozib ko'ring, keyin botni yoqing.

## Instagram qoidalari

- Kommentdan keyin direktga **bitta** xabar yuboriladi. Davomi mijoz javob yozgach.
- Bot mijozning oxirgi xabaridan keyin **24 soat** ichida yoza oladi.
- Meta mijoz odam bilan gaplasha olishini talab qiladi. Bot bunday suhbatni sizga uzatadi va o'zi jim turadi.

## Tekshirish

```
npm test        # 15 ta avtomatik test
npm run demo    # namuna ma'lumotli panel, parol: demo-parol-123
```
