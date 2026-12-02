# TrakCut 0.3.5 — macOS kurulumu

## Doğru paketi seçme

macOS 13 Ventura veya üzeri gerekir. Apple menüsü → Bu Mac Hakkında bölümünde **Chip** alanında Apple M serisi varsa `arm64`, **Processor** alanında Intel varsa `x64` paketini seçin. Hazır pakette ayrıca Node.js gerekmez.

| Bilgisayar | Actions artifact | Kurucu |
| --- | --- | --- |
| Apple Silicon | `TrakCut-mac-arm64-test` | `TrakCut-0.3.5-mac-arm64.dmg` |
| Intel | `TrakCut-mac-x64-test` | `TrakCut-0.3.5-mac-x64.dmg` |

Paketler herkese açık [GitHub Release](https://github.com/yildizmustafa58/TrakCut/releases/tag/v0.3.5) sayfasındadır. İşlemcinize uygun DMG ve `SHA256SUMS.txt` dosyasını indirin. Alternatif olarak GitHub hesabınızla oturum açıp **Actions → TrakCut desktop packages → başarılı çalışma → Artifacts** bölümünden ZIP'i indirin ve açın.

## Bütünlük ve imza

Terminal'de indirme klasörüne geçip seçtiğiniz dosyanın hash'ini alın:

```bash
shasum -a 256 TrakCut-0.3.5-mac-arm64.dmg
```

Intel için dosya adını `mac-x64.dmg` olarak değiştirin. Çıktıyı Release'in `SHA256SUMS.txt` dosyasıyla veya Actions arşivindeki `SHA256SUMS-*.txt` ile karşılaştırın. Bu test paketi ad hoc imzalıdır; Apple Developer yayıncı imzası veya Apple noter onayı içermez. macOS açılmasına izin vermeyebilir. Kurum politikası engellerse imzalı/noter onaylı dağıtım isteyin veya aşağıdaki yerel web yöntemini kullanın. Sistem güvenliğini ve Gatekeeper'ı devre dışı bırakmayın.

## Kurulum ve çalışma

1. DMG'yi açın, TrakCut'u Applications klasörüne sürükleyin ve disk görüntüsünü çıkarın.
2. Uygulamayı Applications içinden açın. Alt bölümde sürümün `0.3.5` olduğunu kontrol edin.
3. `243865` ile canlı veri sorgulayın. `CCCCGAATT[C/T]TTTT` ile özel dizi analizi internetsiz denenebilir.
4. Mac'te pencereyi kapatmak uygulamadan çıkmak anlamına gelmez. **TrakCut → Quit TrakCut** veya Command+Q ile yerel sunucuyu da kapatın.

Güncellemede önce Command+Q ile çıkın, yeni DMG'deki uygulamayı Applications içindeki eski sürümle değiştirin. Kaldırmak için uygulamadan çıkıp Applications içindeki TrakCut'u Çöp Sepeti'ne taşıyın. Araştırma çıktılarınızı ayrıca saklayın.

İmzalı bir dağıtımın denetimi için:

```bash
codesign --verify --deep --strict --verbose=2 /Applications/TrakCut.app
spctl --assess --type execute --verbose=2 /Applications/TrakCut.app
```

İlk komutun başarılı olması tek başına Apple noter onayını doğrulamaz. Test paketi Gatekeeper değerlendirmesinden geçmeyebilir.

## Yerel tarayıcı sürümü

Node.js 24+ kurulu ve açık erişimli kaynak paketi açılmışken Terminal'de kaynak klasörüne geçin:

```bash
npm ci --omit=dev
HOST=127.0.0.1 PORT=4173 TRAKCUT_REBASE_PINNED=1 npm start
```

Tarayıcıda `http://127.0.0.1:4173/index.html` adresini açın. Ctrl+C ile sunucuyu durdurun. macOS 13 altı sistemler için bu yöntem yalnızca ayrıca kurduğunuz Node.js ve tarayıcının işletim sistemi desteği varsa kullanılabilir; eski sistem desteği taahhüt edilmez.

[Ortak kullanım, atıf ve derleme rehberi](README.md)
