# TrakCut 0.3.5 — masaüstü kurulum rehberi

TrakCut, Windows, macOS ve Linux üzerinde aynı analiz kodunu kullanır. Electron paketi kendi Node.js sunucusunu yalnızca `127.0.0.1` üzerinde başlatır. Hazır pakette Node.js ayrıca kurulmaz. Uygulamadan çıkınca yerel sunucu kapanır. Bu paket bir üniversite sunucusuna sürekli yayın yapmak için tasarlanmamıştır.

| Bilgisayar | Paket | Ayrıntılı rehber |
| --- | --- | --- |
| Windows 10/11, Intel/AMD 64 bit | `TrakCut-0.3.5-windows-x64.exe` | [Windows](WINDOWS.md) |
| macOS 13+, Apple Silicon | `TrakCut-0.3.5-mac-arm64.dmg` | [macOS](MACOS.md) |
| macOS 13+, Intel | `TrakCut-0.3.5-mac-x64.dmg` | [macOS](MACOS.md) |
| Ubuntu/Debian, Intel/AMD 64 bit | `TrakCut-0.3.5-linux-amd64.deb` | [Linux](LINUX.md) |
| Linux, Intel/AMD 64 bit | `TrakCut-0.3.5-linux-x86_64.AppImage` | [Linux](LINUX.md) |

Windows ve Mac paketleri yayıncı sertifikası taşımayan pilot paketlerdir. Mac paketinde ad hoc imza kullanılır; Apple Developer kimliği ve noter onayı yoktur. Windows'un normal `npm run dist` ve Mac'in `npm run dist:mac` komutları yayıncı imzasını zorunlu tutar. Üretim imzalama ayarları bu test komutlarıyla değiştirilmez. Dosya adları imzalı dağıtımlardan ayrıdır.

## Paketleri edinme ve doğrulama

Kalıcı kurulum dosyaları için herkese açık [GitHub Releases](https://github.com/yildizmustafa58/TrakCut/releases) bölümündeki ilgili sürümü açın. Windows EXE, Mac DMG veya Linux AppImage/DEB dosyanızı, SHA-256 listesini ve işletim sistemi rehberini indirin. Release dosyaları Actions'ın 90 günlük otomatik silme süresine tabi değildir ve depo erişim izni gerektirmez. Bir sürüm henüz Releases'te yoksa aşağıdaki Actions paketleri kullanılabilir.

Alternatif olarak GitHub hesabınızla oturum açıp **Actions → TrakCut desktop packages → başarılı çalışma → Artifacts** yolunu izleyin. İşletim sisteminize uygun arşivi indirin, ZIP'i açın. İçinde kurucu, bu rehberler, `SHA256SUMS-*.txt` ve kaynak/derleme kökenini kaydeden bir provenance JSON bulunur. Yeni Actions paketleri bu iş akışında 90 gün saklanır; daha sonra aynı kaynak commit'inden yeniden üretilebilir. Bu ayar önceki paketlerin son kullanma tarihini değiştirmez. Kalıcı yayımlanmış dosyalar için GitHub Releases bağlantısını kullanın.

Rehberdeki dosya listesi derleme hedeflerini tanımlar; paketin üretilmiş olduğunu ancak ilgili Actions işi başarılı olup dosya Artifacts içinde göründüğünde kabul edin. İş akışı paket sürümü, Electron, masaüstü kaynakları veya rehberler değiştiğinde main'e gönderimle başlar; **Run workflow** ile elle de başlatılabilir. Otomatik Git etiketi veya GitHub Release oluşturmaz.

Dosyanın SHA-256 değerini aynı arşivdeki listede bulunan satırla karşılaştırın. Bu işlem indirme bütünlüğünü doğrular; yayıncı imzasının veya bağımsız kaynaktan doğrulamanın yerini tutmaz.

## İlk kullanım ve çevrimdışı kapsam

1. Uygulamayı açın. Başlık altından **How to cite / Nasıl atıf yapılır?** ve **Kurulum rehberi** bağlantılarına ulaşın.
2. `rs243865` veya `243865` girip Analiz'e basın. Canlı rsID ve komşu dizi için internet gerekir. Geçici NCBI/Ensembl kesintisi yerel kurulum hatası anlamına gelmez.
3. İnternet olmadan özel dizi ve gömülü enzim kataloğu kullanılabilir. Örnek özel dizi: `CCCCGAATT[C/T]TTTT`. Bütün dbSNP/Ensembl veri tabanları pakete dahil değildir; yalnızca sınırlı çevrimdışı varyant kayıtları bulunur.
4. Sürümü sayfanın altındaki TrakCut sürüm alanından kontrol edin. Yerel/masaüstü sonuçlar için kullanılan kaynak sürümünü ve katalog bilgisini CSV ile saklayın.

## Kaynaktan çalıştırma ve derleme

Kaynağa erişiminiz varsa Node.js 24 veya üzerini resmi [Node.js](https://nodejs.org/) kaynağından kurun. Kaynak klasöründe `npm ci` ve `npm run desktop` masaüstünü açar. Yalnızca tarayıcı sürümü için geliştirme bağımlılıkları gerekmez; işletim sistemi rehberindeki `npm ci --omit=dev` ve `npm start` adımlarını kullanın.

Her hedef kendi işletim sisteminde derlenir. Paketleme sunucusu Node.js 24 kullanır; Electron 45.5.0 ve tüm bağımlılıklar `package-lock.json` ile kilitlidir.

```text
Windows pilot: npm run dist:win:test
Windows signed: npm run dist
Linux x64: npm run dist:linux -- --x64
Mac Apple Silicon pilot: npm run dist:mac:test -- --arm64
Mac Intel pilot: npm run dist:mac:test -- --x64
Mac signed and notarized: npm run dist:mac -- --arm64
SHA-256 list: npm run package:checksums
```

İmzalı Windows dağıtımı için sertifikayı depo dışında saklayıp `WIN_CSC_LINK` ve `WIN_CSC_KEY_PASSWORD` sağlayın. İmzalı/noter onaylı Mac için Apple Developer sertifikası `CSC_LINK`/`CSC_KEY_PASSWORD` ve electron-builder'ın desteklediği noter kimlik bilgileri gerekir. Başarılı bir derlemeyi tek başına noter onayının kanıtı saymayın; `codesign` ve `spctl` ile doğrulayın. Parola veya sertifikaları kaynak koduna eklemeyin.

## Sürüm ve atıf

TrakCut 0.3.5 kaynak arşivinin DOI’si [10.5281/zenodo.24717437](https://doi.org/10.5281/zenodo.24717437) olarak kaydedilmiştir. Yazar sırası Metin Budak, Mustafa Yildiz'dır. Arayüzde **Nasıl atıf yapılır?** bölümünden 0.3.5’i seçerek bu DOI ile MDPI/IJMS, APA, Vancouver, BibTeX veya EndNote çıktısı alın. 0.3.4 ile yapılmış çalışmalar için önceki arşiv ve [10.5281/zenodo.24710925](https://doi.org/10.5281/zenodo.24710925) DOI’si korunmuştur; atıfta çalışmanızda kullanılan sürümü seçin. Zenodo 0.3.5 dosyaları açık erişimdedir; 0.3.4 dosyaları kısıtlı kalır. 0.3.5 masaüstü dağıtım/atıf güncellemesidir; bilimsel analiz işlevleri ve 722 kayıtlı gömülü katalog 0.3.4 ile aynıdır. TrakCut kaynak kodu MIT Lisansı ile yayımlanır (LICENSE); üçüncü taraf koşulları geçerlidir. Kaynak ZIP'i özgün sürüm commit'ini korur; bağımsız Zenodo rehberleri ve atıf dosyası güncel erişim ve yazarlık bilgilerini içerir.

Teknik kaynaklar: [çoklu platform derleme](https://www.electron.build/v26/docs/features/multi-platform-build/), [kod imzalama](https://www.electron.build/v26/docs/features/code-signing/), [Electron işletim sistemi değişiklikleri](https://www.electronjs.org/docs/latest/breaking-changes/), [GitHub artifact indirme](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts).
