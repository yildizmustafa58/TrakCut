# TrakCut’u Linux ve macOS’ta çalıştırma

TrakCut’un masaüstü sürümü Node.js sunucusunu kendi içinde başlatır. Uygulamadan çıkıldığında sunucu da kapanır. Canlı rsID sorguları için internet erişimi gerekir.

Bu yönergelerdeki komutlar Terminal’de çalıştırılır. Kurulum dosyası üreteceğiniz bilgisayarda Node.js 24 veya üzeri ve npm kurulu olmalıdır. İndirilen kurulum paketlerini kullanacak bilgisayarda ayrıca Node.js kurulumuna gerek yoktur.

## Hazır kurulum dosyasını kullanma

### Linux

Ubuntu veya Debian tabanlı bir sistemde, indirilen `.deb` dosyasının bulunduğu klasörde şu komutu çalıştırın. Dosya adını indirdiğiniz sürümle eşleştirin.

```bash
sudo apt install ./TrakCut-0.2.13-linux-x64.deb
```

Kurulumdan sonra uygulama menüsünde TrakCut’u açın. AppImage dosyasını kullanmak için:

```bash
chmod +x TrakCut-0.2.13-linux-x64.AppImage
./TrakCut-0.2.13-linux-x64.AppImage
```

GitHub’dan indirilen AppImage dosyasına çalıştırma izni verilmesi gerekir. AppImage’ın açılması Linux dağıtımının FUSE ve masaüstü ortamı desteğine bağlıdır.

### macOS

Apple işlemcili bilgisayar için `mac-arm64.dmg`, Intel işlemcili bilgisayar için `mac-x64.dmg` dosyasını seçin. DMG’yi açıp TrakCut simgesini Applications klasörüne sürükleyin. Ardından Applications içinden başlatın.

GitHub Actions şablonunun ürettiği DMG dosyaları test içindir. Bunlar Apple Developer imzası ve noter onayı olmadan üretildiği için macOS açılışta güvenlik uyarısı gösterebilir. Dağıtım için Apple Developer kimliğiyle imzalama ve Apple noter onayı gerekir.

## Kaynaktan çalıştırma

Kaynak ZIP’ini açın veya GitHub deposunu bilgisayara alın. Terminal’de TrakCut klasörüne geçin:

```bash
npm ci
npm run desktop
```

`npm ci` sırasında Electron ve geliştirme bağımlılıkları indirilir. Sonraki açılışlarda aynı klasörde `npm run desktop` yeterlidir.

Tarayıcı üzerinden yerel çalıştırma da kullanılabilir:

```bash
HOST=127.0.0.1 npm start
```

Tarayıcıda `http://127.0.0.1:4173/index.html` adresini açın. Sunucuyu durdurmak için Terminal’de Ctrl+C tuşlarına basın.

## Kurulum dosyası üretme

Linux makinede kaynak klasöründe `npm ci` sonrasında:

```bash
npm run dist:linux
```

AppImage ve Debian paketleri `release/` klasörüne yazılır. Varsayılan hedef, derlemeyi yapan bilgisayarın mimarisidir. İsteğe bağlı olarak desteklenen ARM64 Linux üzerinde `npm run dist:linux -- --arm64` kullanılabilir.

macOS makinede kaynak klasöründe `npm ci` sonrasında, yerel deneme DMG’si için:

```bash
npm run dist:mac:test
```

Paket `release/` klasörüne yazılır. İmzalı dağıtım derlemesi için Apple Developer sertifikası ve noter onayı kimlik bilgileri ayarlandıktan sonra `npm run dist:mac` kullanılır. Bu komut imza gerektirir.

## GitHub Actions ile paket üretme

Bu klasörün bulunduğu depo GitHub’a gönderildikten sonra:

1. GitHub’daki TrakCut deposunda **Actions** sekmesini açın.
2. **TrakCut desktop packages** iş akışını seçin.
3. **Run workflow** ile güncel dalı seçip çalıştırın.
4. İş tamamlandığında sayfanın **Artifacts** bölümünden Linux, Apple Silicon veya Intel Mac paketini indirin.

İş akışı Linux x64 üzerinde AppImage ve `.deb`, macOS ARM64 ve Intel üzerinde ayrı test DMG’leri üretir. Paketleri GitHub Actions çalışma kaydına yükler. Mac test paketleri imzasızdır ve otomatik yayımlanmaz.

Uygulama içindeki Windows kurucu güncelleme denetimi Linux ve macOS paketlerinde etkin değildir. Bu platformlarda yeni sürümün uygun paketini üretip kurarak güncelleyin.
