# PageLock

Zen Browser ve Firefox için tek sayfa veya tek YouTube videosu kilidi. PIN girilmeden sekme değiştirilemez, yeni sekme/pencere açılamaz, kilitli sekme kapatılamaz ve başka bir sayfaya veya videoya geçilemez.

![PageLock önizleme](assets/preview.png)

## Özellikler

- **Tek Sayfa Kilidi:** Aktif web sayfasını `origin + path` bazında kilitler.
- **Tek YouTube Videosu Kilidi:** `youtube.com/watch`, `youtu.be`, `shorts`, `embed` ve `live` bağlantılarını video ID bazında kilitler; isteğe bağlı olarak önerilen videoları, yorumları, üst çubuğu ve otomatik oynatmayı gizler.
- **PIN Koruması:** 4–8 haneli rakamsal PIN (SHA-256 özeti `storage.local` üzerinde saklanır).
- **Tam Sekme & Pencere Koruması:**
  - Başka sekmeye geçildiğinde kilitli sekmeye geri döner.
  - Yeni sekme (`Ctrl+T`) veya yeni pencere (`Ctrl+N`) açıldığında anında kapatır.
  - Kilitli sekme kapatılırsa veya tarayıcı yeniden başlatılırsa kilitli sayfayı otomatik olarak geri açar.
- **Sayfa İçi Kilit Açma:** Sağ üstteki kilit simgesinden (dokunmatik/fare uyumlu numpad ile) veya araç çubuğu popup'ından PIN ile kilidi açabilirsiniz.
- **Sıfır Veri Toplama:** Harici sunucu bağlantısı yoktur; tamamen yerel çalışır.

## Proje Yapısı

```text
pagelock/
├── src/            # Eklenti kaynak kodları (manifest.json, JS, CSS, HTML, ikonlar)
├── tests/          # Birim testleri (policy.test.js)
├── assets/         # README önizleme görselleri
└── pack.ps1        # Test + sözdizimi denetimi + .xpi paketleme betiği
```

## Kurulum

### Geçici Yükleme (Geliştirme / Test)
1. Zen Browser veya Firefox'ta `about:debugging#/runtime/this-firefox` adresini açın.
2. **Geçici Eklenti Yükle... (Load Temporary Add-on...)** butonuna tıklayın.
3. Proje klasöründeki `src/manifest.json` dosyasını seçin.

### Paketleme (`.xpi`)
Windows PowerShell üzerinden sözdizimi denetimi, testler ve paketlemeyi tek adımda çalıştırabilirsiniz:

```powershell
.\pack.ps1
```

Çıktı `dist/pagelock.xpi` konumunda oluşturulur. (Kalıcı kurulum için imzalı `.xpi` gerekir; Firefox Developer Edition / Nightly veya `xpinstall.signatures.required = false` destekleyen sürümlerde doğrudan yüklenebilir.)

## Testler

```bash
node --test tests/policy.test.js
```

## Gereksinimler

- Zen Browser / Firefox 140.0+ (Manifest V3)
- Test ve paketleme için Node.js 18+ ve Python 3

## Lisans

[MIT](LICENSE)
