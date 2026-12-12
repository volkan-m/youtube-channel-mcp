# YouTube Kanal Yönetimi MCP

Tek bir YouTube kanalı için yerel stdio MCP sunucusu. Kanal envanteri, içerik takvimi, özel video yükleme, yayın zamanlama, altyazı ve kapak yükleme, oynatma listeleri, yorum bakımı, canlı yayın listesi ve analitik sunar.

## Kurulum

Node.js 22.13+ ve npm gerekir.

```bash
npm ci
npm run check
npm test
```

Google Cloud projesinde YouTube Data API v3 ve YouTube Analytics API'yi etkinleştir. OAuth istemcisi olarak **Desktop app** oluştur. İstemci kimliği ve sırrını aşağıdaki ortam değişkenleriyle ver. Değerleri sürüm kontrolü dışında tut. Yerel yapılandırma için `cp .env.example .env` ile başlayabilirsin.

| Değişken | Kullanım |
|---|---|
| `YOUTUBE_CLIENT_ID` | Google OAuth istemci kimliği |
| `YOUTUBE_CLIENT_SECRET` | Google OAuth istemci sırrı |
| `YOUTUBE_CHANNEL_ID` | İsteğe bağlı sabit kanal kimliği. Yazma işlemlerinde hedefi sınırlandırmak için önerilir. |
| `YOUTUBE_MEDIA_ROOT` | MCP'nin yükleyebileceği yerel dosyaların kök dizini |
| `XDG_DATA_HOME` | İsteğe bağlı veri kökü. Varsayılan `~/.local/share`. |

Değişkenler kabukta tanımlıysa `npm run auth`, bir `.env` dosyası kullanıyorsan proje klasöründe `node --env-file=.env src/auth.mjs` çalıştır, terminaldeki Google bağlantısını aç ve hedef kanalı seç. Yerel geri dönüş adresi yalnızca loopback arayüzünde dinler. Kimlik bilgileri ve iş durumu yerel kullanıcıya ait SQLite veritabanında saklanır.

MCP istemcisine stdio sunucusunu ekle. Mutlak proje yolunu ve aynı ortam değişkenlerini geçir.

```json
{
  "mcpServers": {
    "youtube-channel": {
      "command": "node",
      "args": ["/mutlak/yol/youtube-channel-mcp/src/server.mjs"]
    }
  }
}
```

MCP istemcisi kabuk değişkenlerini devralmıyorsa `args` dizisinin başına `--env-file=/mutlak/yol/youtube-channel-mcp/.env` ekle. Kimlik bilgilerini örnek MCP yapılandırmasına yazma.

## Yayın akışı

1. `channel_overview` ile bağlı kanalı doğrula.
2. `content_plan_save` ile yerel takvime içerik ekle.
3. `action_draft` aracıyla `upload` taslağı oluştur. Dosya yolu medya köküne göre verilebilir. Hedef kitle için `madeForKids` açıkça belirtilir.
4. Taslağı terminalde incele ve onayla.

   ```bash
   npm run approval -- show TASLAK_ID
   npm run approval -- approve TASLAK_ID
   ```

5. MCP istemcisinden `execute_approved` çağır. Video özel görünürlükle yüklenir.
6. `video_status` ile işlenmesini kontrol et. Gerekirse `thumbnail`, `caption` ve `playlist_add` taslaklarını ayrı oluştur.
7. `schedule` için saat dilimi içeren ISO 8601 tarihi, `publish` için görünürlük ver. Her biri aynı terminal onayından geçer.
8. `analytics_report` ile günlük performans, trafik kaynakları veya tek videonun izleyici tutma raporunu al.

`action_draft` ayrıca `metadata`, `playlist_create`, `comment_reply` ve `comment_moderate` işlemlerini destekler. `draft_list` işlem durumlarını gösterir.

## Çalışma sınırları

- `npm run approval -- list` ile yerel işlemler incelenebilir. Uzak yazma hatasında taslak `needs_review` olur. Süreç yazma sırasında kapanırsa kayıt `running` kalabilir. Tekrar işlem oluşturmadan önce Studio'daki sonucu kontrol et.
- Yükleme dosya özeti ve kanal kimliğiyle eşleştirilir. Aynı başarılı yükleme tekrar çağrıldığında önceki video kimliği döner. Kimliği alınamayan yükleme belirsiz sayılır.
- Bu sürüm standart video yükleme kullanır. Kesintiden sonra otomatik sürdürme, arka plan zamanlayıcısı, gelir raporu ve canlı yayın yazma işlemleri sonraki kapsamdır. Kabul edilen yayın takvimini YouTube yürütür.
- Onay komutu kullanıcıya ayrılmıştır. Bu CLI'ı çalıştırabilen genel kabuk erişimini onaysız çalışan ajana verme.

## GitHub ve geliştirme

- [Katkı rehberi](CONTRIBUTING.md)
- [Güvenlik ve gizli bilgiler](SECURITY.md)
- [Sürüm notları](CHANGELOG.md)

İlk gönderimden önce `git status --short --untracked-files=all` ile dosyaları gözden geçir. GitHub deposunu oluşturduktan sonra URL'yi `origin` olarak ekleyebilirsin. CI, Node.js 22 ve 24 üzerinde kurulum, sözdizimi ve MCP entegrasyon testini çalıştırır.

Lisans seçimi depo sahibine aittir.
