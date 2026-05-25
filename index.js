require('dotenv').config();
const fs = require('fs');
const path = require('path');
const {
  Client,
  GatewayIntentBits,
  Partials,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
} = require('discord.js');

const PREFIX = '.';
const DATA_PATH = path.join(__dirname, 'data', 'kayit.json');
const USTLEN_SURE_MS = 10 * 60 * 1000;
const KURULUM_TIMEOUT_MS = 5 * 60 * 1000;
const SUPHELI_GUN = 31;

const KURULUM_ADIMLARI = [
  { key: 'kayitliRol', soru: '**Kayıtlı rol** ne olacak? Rolü etiketle (`@Kayıtlı`).' },
  { key: 'kayitsizRol', soru: '**Kayıtsız üye rolü** ne olacak? Rolü etiketle (`@Kayıtsız`).' },
  { key: 'yetkiliRol', soru: '**Kayıt yetkilisi** rolü ne olacak? Rolü etiketle (`@Kayıt Yetkilisi`).' },
  { key: 'kanalId', soru: 'Üyelerin kayıt edileceği bildirim kanalı hangisi? **#kayıt-kanalı** etiketle.' },
  { key: 'hosgeldinKanalId', soru: 'Kayıt olan kişiye **hoş geldin** mesajı nereye atılsın? Kanalı etiketle.' },
];

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.GuildMember],
});

/** @type {Map<string, { yetkiliId: string, uyeId: string, bitis: number }>} */
const ustlenMap = new Map();
/** @type {Map<string, { adim: number, veri: Record<string, string>, timeout: NodeJS.Timeout }>} */
const kurulumMap = new Map();

function kurulumKey(guildId, userId) {
  return `${guildId}-${userId}`;
}

function loadData() {
  if (!fs.existsSync(DATA_PATH)) return {};
  try {
    return JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  } catch {
    return {};
  }
}

function saveData(data) {
  fs.mkdirSync(path.dirname(DATA_PATH), { recursive: true });
  fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2), 'utf8');
}

function getCfg(guildId) {
  return loadData()[guildId] || null;
}

function botRolYeterli(guild, rol) {
  if (!rol) return false;
  const me = guild.members.me;
  return me && me.roles.highest.position > rol.position;
}

function rollerMesajSirasina(message) {
  const sirali = [];
  const seen = new Set();
  const regex = /<@&(\d+)>/g;
  let match;
  while ((match = regex.exec(message.content)) !== null) {
    const id = match[1];
    if (seen.has(id)) continue;
    const rol = message.guild.roles.cache.get(id);
    if (rol) {
      sirali.push(rol);
      seen.add(id);
    }
  }
  return sirali;
}

function parseRol(message) {
  const sirali = rollerMesajSirasina(message);
  if (sirali.length) return sirali[0];
  return message.mentions.roles.first() || null;
}

function parseKanal(message) {
  const etiket = message.mentions.channels.first();
  if (etiket?.isTextBased()) return etiket;

  const kanalId =
    message.content.match(/<#(\d+)>/)?.[1] ||
    message.content.match(/\b(\d{17,20})\b/)?.[1];

  if (!kanalId) return null;
  const kanal = message.guild.channels.cache.get(kanalId);
  return kanal?.isTextBased() ? kanal : null;
}

function kurulumIptal(key) {
  const s = kurulumMap.get(key);
  if (s?.timeout) clearTimeout(s.timeout);
  kurulumMap.delete(key);
}

async function kayitsizYap(member, cfg) {
  const kayitli = member.guild.roles.cache.get(cfg.kayitliRol);
  const kayitsiz = member.guild.roles.cache.get(cfg.kayitsizRol);
  const yetkili = member.guild.roles.cache.get(cfg.yetkiliRol);

  if (!kayitsiz) return { ok: false, mesaj: 'Kayıtsız rol bulunamadı.' };
  if (!botRolYeterli(member.guild, kayitsiz)) {
    return { ok: false, mesaj: 'Bot rolü kayıtsız rolünün altında.' };
  }

  try {
    if (kayitli && member.roles.cache.has(kayitli.id) && botRolYeterli(member.guild, kayitli)) {
      await member.roles.remove(kayitli);
    }
    if (yetkili && member.roles.cache.has(yetkili.id) && botRolYeterli(member.guild, yetkili)) {
      await member.roles.remove(yetkili);
    }
    if (!member.roles.cache.has(kayitsiz.id)) {
      await member.roles.add(kayitsiz);
    }
    return { ok: true, rol: kayitsiz };
  } catch (err) {
    console.error(`Kayıtsız yap hata: ${err.message}`);
    return { ok: false, mesaj: err.message };
  }
}

async function kayitEt(hedef, cfg, nick) {
  const kayitli = hedef.guild.roles.cache.get(cfg.kayitliRol);
  const kayitsiz = hedef.guild.roles.cache.get(cfg.kayitsizRol);
  if (!kayitli || !kayitsiz) throw new Error('Kayıt rolleri bulunamadı.');

  if (hedef.roles.cache.has(kayitsiz.id) && botRolYeterli(hedef.guild, kayitsiz)) {
    await hedef.roles.remove(kayitsiz);
  }
  if (!hedef.roles.cache.has(kayitli.id) && botRolYeterli(hedef.guild, kayitli)) {
    await hedef.roles.add(kayitli);
  }
  if (nick && hedef.guild.members.me.permissions.has(PermissionFlagsBits.ManageNicknames)) {
    await hedef.setNickname(nick);
  }
}

async function hosgeldinGonder(guild, cfg, member, nick, yetkili) {
  if (!cfg.hosgeldinKanalId) return;

  const kanal = guild.channels.cache.get(cfg.hosgeldinKanalId);
  if (!kanal?.isTextBased()) return;

  const embed = new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle('Electro League\'e Hoş Geldin!')
    .setDescription(`${member} sunucumuza kayıt oldu. Aramıza hoş geldin!`)
    .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
    .addFields(
      { name: 'Kayıt Nick', value: `**${nick}**`, inline: true },
      { name: 'Kayıt Eden', value: `${yetkili}`, inline: true }
    )
    .setFooter({ text: 'Electro League' })
    .setTimestamp();

  await kanal.send({ content: `${member}`, embeds: [embed] }).catch(() => {});
}

function hesapGun(createdTimestamp) {
  return Math.floor((Date.now() - createdTimestamp) / 86400000);
}

function formatTarih(ts) {
  return `<t:${Math.floor(ts / 1000)}:F>`;
}

function formatRelative(ts) {
  return `<t:${Math.floor(ts / 1000)}:R>`;
}

function katilimSaniye(joinedTimestamp) {
  if (!joinedTimestamp) return 0;
  return Math.max(0, Math.floor((Date.now() - joinedTimestamp) / 1000));
}

function guvenlikMetni(gun) {
  if (gun < SUPHELI_GUN) {
    return {
      etiket: '⚠️ Şüpheli',
      detay: `Hesap (${gun}) günlük. 31 günden küçük olduğu için kayıt yetkilisi dikkatli kontrol etmeli.`,
    };
  }
  return {
    etiket: 'normal',
    detay: 'Hesap yaşı yeterli, güvenlik normal.',
  };
}

function yardimEmbed() {
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('Electro League — Komutlar')
    .setDescription(`Tüm komutlar **${PREFIX}** ile başlar.`)
    .addFields(
      {
        name: `${PREFIX}kayıt-oluştur`,
        value: 'Kayıt sistemini **adım adım** kurar (Yönetici). Bot sırayla sorar.',
      },
      {
        name: `${PREFIX}kayıt-sil`,
        value: 'Kayıt ayarlarını siler. **Onay** ister (Yönetici).',
      },
      {
        name: `${PREFIX}k @üye <nick>`,
        value: 'Kayıt eder + hoş geldin kanalına mesaj. **Kayıt yetkilisi**',
      },
      {
        name: `${PREFIX}kver @üye`,
        value: 'Kayıtsız yapar. **Kayıt yetkilisi**',
      },
      {
        name: 'Kayıt Üstlen (buton)',
        value: 'Yeni üye bildiriminde yetkili üstlenir → `.k` ile devam.',
      },
      {
        name: 'Otomatik rol',
        value: 'Giren üyeye **kayıtsız** rol otomatik verilir.',
      }
    )
    .setFooter({ text: 'Electro League Kayıt' })
    .setTimestamp();
}

function girisEmbed(member, cfg) {
  const gun = hesapGun(member.user.createdTimestamp);
  const guv = guvenlikMetni(gun);
  const katilimSn = katilimSaniye(member.joinedTimestamp);

  return new EmbedBuilder()
    .setColor(gun < SUPHELI_GUN ? 0xff6600 : 0x5865f2)
    .setTitle('Electro League Kayıt Sistemi')
    .setDescription(
      'Yeni bir üye sunucuya giriş yaptı. Kayıt işlemi için bir yetkilinin sorumluluğu üstlenmesi gerekiyor.'
    )
    .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
    .addFields(
      {
        name: '👤 Üye',
        value: `${member}\nKullanıcı ID: \`${member.id}\``,
        inline: false,
      },
      {
        name: 'Topluluk Büyüklüğü',
        value: `${member.guild.memberCount} üye`,
        inline: true,
      },
      {
        name: 'Beklenen İşlem',
        value: `<@&${cfg.yetkiliRol}> rolündeki bir yetkilinin kaydı üstlenmesi gerekiyor`,
        inline: false,
      },
      {
        name: '🛡️ Hesap Güvenliği',
        value: `${guv.etiket} & ${guv.detay}`,
        inline: false,
      },
      {
        name: '🕒 Discord\'a Kayıt Olma Tarihi',
        value: `${formatTarih(member.user.createdTimestamp)}\nOluşturulma: ${formatRelative(member.user.createdTimestamp)} (${gun} gün önce)`,
        inline: false,
      },
      {
        name: 'Sunucuya Katılma Tarihi',
        value: `${formatTarih(member.joinedTimestamp)}\nKatılım: ${katilimSn} saniye önce`,
        inline: false,
      },
      {
        name: 'Devam',
        value:
          'Kayıt sorumluluğu üstlenildikten sonra yetkili `.k @üye <nick>` komutu ile işleme devam eder.',
        inline: false,
      }
    )
    .setFooter({ text: 'Electro League Kayıt' })
    .setTimestamp();
}

function yetkiliMi(member, cfg) {
  return member.roles.cache.has(cfg.yetkiliRol);
}

async function kurulumAdiminaGec(message, key, oturum) {
  if (oturum.adim >= KURULUM_ADIMLARI.length) {
    const { veri } = oturum;
    const data = loadData();
    data[message.guild.id] = {
      kayitliRol: veri.kayitliRol,
      kayitsizRol: veri.kayitsizRol,
      yetkiliRol: veri.yetkiliRol,
      kanalId: veri.kanalId,
      hosgeldinKanalId: veri.hosgeldinKanalId,
      otoKayitsiz: true,
    };
    saveData(data);
    kurulumIptal(key);

    const kayitli = message.guild.roles.cache.get(veri.kayitliRol);
    const kayitsiz = message.guild.roles.cache.get(veri.kayitsizRol);
    const yetkili = message.guild.roles.cache.get(veri.yetkiliRol);
    const kayitKanal = message.guild.channels.cache.get(veri.kanalId);
    const hosgeldinKanal = message.guild.channels.cache.get(veri.hosgeldinKanalId);

    return message.channel.send(
      `✅ **Kayıt sistemi kuruldu!**\n\n` +
        `• Kayıtlı: ${kayitli || '?'}\n` +
        `• Kayıtsız: ${kayitsiz || '?'} *(oto verilir)*\n` +
        `• Yetkili: ${yetkili || '?'}\n` +
        `• Kayıt kanalı: ${kayitKanal || '?'}\n` +
        `• Hoş geldin kanalı: ${hosgeldinKanal || '?'}\n\n` +
        `Komutlar: \`${PREFIX}yardım\``
    );
  }

  const adim = KURULUM_ADIMLARI[oturum.adim];
  return message.channel.send(
    `📋 **Kurulum** — Adım **${oturum.adim + 1}/${KURULUM_ADIMLARI.length}**\n${adim.soru}\n` +
      `*(İptal: \`iptal\` yaz)*`
  );
}

async function kurulumYanitIsle(message) {
  const key = kurulumKey(message.guild.id, message.author.id);
  const oturum = kurulumMap.get(key);
  if (!oturum) return false;

  const lower = message.content.trim().toLowerCase();
  if (lower === 'iptal' || lower === 'cancel') {
    kurulumIptal(key);
    await message.reply('Kayıt kurulumu **iptal** edildi.');
    return true;
  }

  const adim = KURULUM_ADIMLARI[oturum.adim];
  let deger = null;

  if (adim.key.endsWith('Rol')) {
    const rol = parseRol(message);
    if (!rol) {
      await message.reply('Lütfen bir **rol etiketle** (`@Rol`).');
      return true;
    }
    deger = rol.id;
  } else {
    const kanal = parseKanal(message);
    if (!kanal) {
      await message.reply('Lütfen bir **metin kanalı** etiketle veya kanal ID yaz.');
      return true;
    }
    deger = kanal.id;
  }

  oturum.veri[adim.key] = deger;
  oturum.adim += 1;
  kurulumMap.set(key, oturum);

  await kurulumAdiminaGec(message, key, oturum);
  return true;
}

function kurulumBaslat(message) {
  const key = kurulumKey(message.guild.id, message.author.id);
  kurulumIptal(key);

  const timeout = setTimeout(() => {
    if (kurulumMap.has(key)) {
      kurulumMap.delete(key);
    }
  }, KURULUM_TIMEOUT_MS);

  const oturum = { adim: 0, veri: {}, timeout };
  kurulumMap.set(key, oturum);

  return message.reply(
    `🔧 **Kayıt sistemi kurulumu** başladı.\n` +
      `Sırayla soruları yanıtla. Her adımda rol veya kanalı **etiketle**.\n` +
      `İptal etmek için: \`iptal\``
  ).then(() => kurulumAdiminaGec(message, key, oturum));
}

client.once('ready', () => {
  console.log(`Bot hazır: ${client.user.tag}`);
});

client.on('messageCreate', async (message) => {
  if (message.author.bot || !message.guild) return;

  const raw = message.content.trim();
  const lower = raw.toLowerCase();
  const cmd = lower.slice(PREFIX.length).split(/\s+/)[0];

  if (await kurulumYanitIsle(message)) return;

  if (lower === `${PREFIX}yardım` || lower === `${PREFIX}yardim` || lower === `${PREFIX}help`) {
    return message.reply({ embeds: [yardimEmbed()] });
  }

  if (cmd === 'kayıt-oluştur' || cmd === 'kayit-olustur') {
    if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
      return message.reply('Bu komut için **Yönetici** yetkisi gerekir.');
    }
    return kurulumBaslat(message);
  }

  if (cmd === 'kayıt-sil' || cmd === 'kayit-sil') {
    if (!message.member.permissions.has(PermissionFlagsBits.Administrator)) {
      return message.reply('Bu komut için **Yönetici** yetkisi gerekir.');
    }

    const cfg = getCfg(message.guild.id);
    if (!cfg) {
      return message.reply('Bu sunucuda kurulu bir kayıt sistemi yok.');
    }

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`kayit_sil_evet_${message.author.id}`)
        .setLabel('Evet, sil')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`kayit_sil_hayir_${message.author.id}`)
        .setLabel('Hayır, iptal')
        .setStyle(ButtonStyle.Secondary)
    );

    return message.reply({
      content:
        '⚠️ **Kayıt sistemini silmek istiyor musun?**\n' +
        'Tüm kayıt ayarları (roller, kanallar) kaldırılacak. **Onaylıyor musun?**',
      components: [row],
    });
  }

  const cfg = getCfg(message.guild.id);

  if (cmd === 'kver') {
    if (!cfg) {
      return message.reply(`Kayıt sistemi kurulmamış. Önce \`${PREFIX}kayıt-oluştur\` kullan.`);
    }
    if (!yetkiliMi(message.member, cfg)) {
      return message.reply('Bu komutu kullanmak için **kayıt yetkilisi** rolüne sahip olmalısın.');
    }

    const hedef = message.mentions.members.first();
    if (!hedef) {
      return message.reply(`**Kullanım:** \`${PREFIX}kver @üye\``);
    }

    try {
      const sonuc = await kayitsizYap(hedef, cfg);
      if (
        message.guild.members.me.permissions.has(PermissionFlagsBits.ManageNicknames) &&
        botRolYeterli(message.guild, hedef.roles.highest)
      ) {
        await hedef.setNickname(null).catch(() => {});
      }
      if (!sonuc.ok) {
        return message.reply(`Kayıtsız rol verilemedi: ${sonuc.mesaj}`);
      }
      return message.reply(`↩️ ${hedef} tekrar kayıtsız → ${sonuc.rol}`);
    } catch (err) {
      return message.reply(`Hata: ${err.message}`);
    }
  }

  if (cmd === 'k') {
    if (!cfg) {
      return message.reply(`Kayıt sistemi kurulmamış. Önce \`${PREFIX}kayıt-oluştur\` kullan.`);
    }
    if (!yetkiliMi(message.member, cfg)) {
      return message.reply('Bu komutu kullanmak için **kayıt yetkilisi** rolüne sahip olmalısın.');
    }

    const hedef = message.mentions.members.first();
    const nick = raw.split(/\s+/).slice(2).join(' ').trim();

    if (!hedef) {
      return message.reply(`**Kullanım:** \`${PREFIX}k @üye <nick>\``);
    }
    if (!nick) {
      return message.reply(`Kayıt nicki yazmalısın. Örnek: \`${PREFIX}k @üye ElectroNick\``);
    }

    try {
      await kayitEt(hedef, cfg, nick);
      await hosgeldinGonder(message.guild, cfg, hedef, nick, message.member);
      return message.reply(`✅ ${hedef} kayıt edildi → **${nick}**`);
    } catch (err) {
      return message.reply(
        `Kayıt hatası: ${err.message}\nBot rolünün kayıt rollerinden üstte olduğundan emin ol.`
      );
    }
  }
});

client.on('guildMemberAdd', async (member) => {
  const cfg = getCfg(member.guild.id);
  if (!cfg) return;

  await kayitsizYap(member, cfg);

  const kanal = member.guild.channels.cache.get(cfg.kanalId);
  if (!kanal?.isTextBased()) return;

  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`kayit_ustlen_${member.id}`)
      .setLabel('Kayıt Üstlen')
      .setStyle(ButtonStyle.Primary)
  );

  try {
    await kanal.send({
      content: `<@&${cfg.yetkiliRol}>`,
      embeds: [girisEmbed(member, cfg)],
      components: [row],
    });
  } catch (err) {
    console.error('Kayıt mesajı gönderilemedi:', err.message);
  }
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isButton() || !interaction.guild) return;

  const cfg = getCfg(interaction.guild.id);

  if (interaction.customId.startsWith('kayit_sil_')) {
    const parcalar = interaction.customId.split('_');
    const aksiyon = parcalar[2];
    const sahipId = parcalar[3];

    if (interaction.user.id !== sahipId) {
      return interaction.reply({
        content: 'Bu onayı sadece komutu yazan kişi verebilir.',
        ephemeral: true,
      });
    }

    if (!interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ content: 'Yönetici yetkisi gerekir.', ephemeral: true });
    }

    if (aksiyon === 'evet') {
      const data = loadData();
      delete data[interaction.guild.id];
      saveData(data);

      await interaction.update({
        content: '🗑️ **Kayıt sistemi silindi.** Yeniden kurmak için `.kayıt-oluştur` kullan.',
        components: [],
      });
      return;
    }

    await interaction.update({
      content: 'Kayıt silme **iptal** edildi. Ayarlar korundu.',
      components: [],
    });
    return;
  }

  if (!interaction.customId.startsWith('kayit_ustlen_')) return;

  const uyeId = interaction.customId.replace('kayit_ustlen_', '');

  if (!cfg) {
    return interaction.reply({ content: 'Kayıt sistemi ayarlı değil.', ephemeral: true });
  }

  if (!yetkiliMi(interaction.member, cfg)) {
    return interaction.reply({
      content: 'Sadece **kayıt yetkilisi** rolü bu kaydı üstlenebilir.',
      ephemeral: true,
    });
  }

  const mevcut = ustlenMap.get(interaction.message.id);
  if (mevcut && mevcut.uyeId === uyeId && Date.now() < mevcut.bitis) {
    return interaction.reply({
      content: `Bu kayıt zaten <@${mevcut.yetkiliId}> tarafından üstlenildi.`,
      ephemeral: true,
    });
  }

  const uye = await interaction.guild.members.fetch(uyeId).catch(() => null);
  const uyeEtiket = uye ? `${uye}` : `<@${uyeId}>`;

  ustlenMap.set(interaction.message.id, {
    yetkiliId: interaction.user.id,
    uyeId,
    bitis: Date.now() + USTLEN_SURE_MS,
  });

  const baseEmbed = interaction.message.embeds[0]
    ? EmbedBuilder.from(interaction.message.embeds[0])
    : new EmbedBuilder().setTitle('Electro League Kayıt Sistemi');

  baseEmbed.setColor(0x57f287).addFields({
    name: 'Kayıt Üstlenildi',
    value: [
      `**Yetkili:** ${interaction.user}`,
      `**Süre:** 10 dakika`,
      `**Devam:** \`.k ${uyeEtiket} <nick>\``,
    ].join('\n'),
  });

  await interaction.message.edit({ embeds: [baseEmbed], components: [] });
  await interaction.reply({
    content: `${uyeEtiket} kaydını üstlendin. Devam: \`.k ${uyeEtiket} nick\``,
    ephemeral: true,
  });

  setTimeout(() => {
    const kayit = ustlenMap.get(interaction.message.id);
    if (kayit && kayit.yetkiliId === interaction.user.id) {
      ustlenMap.delete(interaction.message.id);
    }
  }, USTLEN_SURE_MS);
});

const token = process.env.TOKEN;
if (!token) {
  console.error('TOKEN bulunamadı. .env dosyasına TOKEN=... ekle.');
  process.exit(1);
}

client.login(token);
