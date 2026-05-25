# Electro League Kayıt Botu

Discord sunucusu için kayıt sistemi.

## Kurulum

1. [Discord Developer Portal](https://discord.com/developers/applications) → Bot → **Reset Token** (eski token sızdıysa mutlaka yenile)
2. **Privileged Gateway Intents:** Server Members Intent + Message Content Intent **açık**
3. Bu klasörde:

```bash
npm install
copy .env.example .env
```

4. `.env` içine yeni token:

```
TOKEN=bot_tokenin
```

5. **7/24 çalıştır (önerilen — PM2):**

```bash
npm run pm2:start
npx pm2 save
```

Bilgisayar açılınca otomatik başlasın (Windows, yönetici PowerShell):

```bash
npm install -g pm2-windows-startup
pm2-startup install
npx pm2 save
```

6. Tek seferlik (terminal kapanınca bot durur):

```bash
npm start
```

## Sunucuda ayar

Botu davet et (Manage Roles, Manage Nicknames, Send Messages, Embed Links).
Bot rolü, kayıtlı ve kayıtsız rollerinden **üstte** olmalı.

```
.kayıt-oluştur
```

Bot sırayla sorar: kayıtlı rol → kayıtsız rol → yetkili rol → kayıt kanalı → hoş geldin kanalı.

```
.kayıt-sil
```

Onay butonu ile tüm ayarları siler.

Giren her üyeye **otomatik kayıtsız** rol verilir.

## Komutlar

| Komut | Açıklama |
|--------|----------|
| `.yardım` | Tüm komutları listeler |
| `.kayıt-oluştur` | Adım adım kurulum (Yönetici) |
| `.kayıt-sil` | Ayarları siler, onay ister (Yönetici) |
| `.k @üye nick` | Kayıt + hoş geldin mesajı (kayıt yetkilisi) |
| `.kver @üye` | Kaydı geri alır → kayıtsız (kayıt yetkilisi) |
| **Kayıt Üstlen** butonu | Yeni üye mesajında yetkili üstlenir |

## Bilgisayar kapalıyken 7/24 (bulut — zorunlu)

**PC kapalı veya uyku modundayken yerel bot çalışmaz.** PM2 sadece bilgisayar açıkken işe yarar.

Sürekli çevrimiçi için botu **buluta** kur:

### Railway (kolay, önerilen)

1. Kodu **GitHub**'a yükle (private repo olabilir).
2. [railway.app](https://railway.app) → Giriş → **New Project** → **Deploy from GitHub** → bu repo.
3. **Variables** → `TOKEN` = Discord bot token (`.env` değil, panelden).
4. **Volumes** → Mount Path: `/app/data` (kayıt ayarları silinmesin).
5. Deploy bitince Discord'da bot çevrimiçi olur; PC'ni kapatabilirsin.

### Ücretsiz / ucuz alternatifler

| Servis | Not |
|--------|-----|
| [Railway](https://railway.app) | Kolay, aylık küçük kredi / ücretli plan |
| [Fly.io](https://fly.io) | `fly launch` + `fly secrets set TOKEN=...` |
| [Render](https://render.com) | Background Worker (ücretli plan gerekebilir) |
| VPS (Hetzner, DigitalOcean vb.) | ~4–5 €/ay, Docker ile `docker build` + `docker run` |

Buluta taşıdıktan sonra evdeki PM2'yi durdur (çift bot olmasın):

```bash
npm run pm2:stop
```

## Güvenlik

- Token'ı asla sohbete veya GitHub'a koyma
- `.env` git'e gitmez (`.gitignore`)
- Bulutta sadece **TOKEN** environment variable kullan
