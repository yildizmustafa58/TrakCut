# TrakCut 0.3.5 — Linux kurulumu

## Paket ve ortam

Bu dağıtım Intel/AMD 64 bit (`x86_64`) grafik masaüstü içindir. Debian/Ubuntu ailesinde `.deb`, diğer uygun dağıtımlarda AppImage kullanılabilir. Derleme Ubuntu 24.04 üzerinde yapılır; her Linux dağıtımı için çalışırlık iddiası yoktur. Wayland/X11, sistem kütüphaneleri ve AppImage için FUSE desteği dağıtıma bağlıdır. ARM64, 32 bit ve başsız sunucu bu hazır paketlerin hedefi değildir. Hazır pakette Node.js ayrıca kurulmaz.

Herkese açık [GitHub Release](https://github.com/yildizmustafa58/TrakCut/releases/tag/v0.3.5) sayfasından AppImage veya DEB paketini ve `SHA256SUMS.txt` dosyasını indirin. Alternatif olarak GitHub hesabınızla oturum açıp **Actions → TrakCut desktop packages → başarılı çalışma → Artifacts → TrakCut-linux-x64** arşivini indirin ve ZIP'i açın.

## SHA-256 denetimi

Actions arşivindeki dosyaların bulunduğu klasörde:

```bash
sha256sum -c SHA256SUMS-0.3.5-linux-x64.txt
```

Listelenen paketlerde `OK` beklenir. Release'ten paket indirdiyseniz `sha256sum DOSYA_ADI` çıktısını `SHA256SUMS.txt` listesindeki karşılığıyla karşılaştırın. Bu denetim dosya bütünlüğünü ölçer, yayıncı kimliğini doğrulamaz.

## Debian / Ubuntu

```bash
sudo apt install ./TrakCut-0.3.5-linux-amd64.deb
```

Uygulama menüsünden TrakCut'u açın. Kullanıcı olarak çalıştırın; uygulamayı `sudo` ile açmayın. Yeni sürümü aynı `apt install ./YENI_PAKET.deb` yöntemiyle kurabilirsiniz. Kaldırmak için:

```bash
sudo apt remove trakcut
```

## AppImage

```bash
chmod +x TrakCut-0.3.5-linux-x86_64.AppImage
./TrakCut-0.3.5-linux-x86_64.AppImage
```

FUSE hatası varsa dağıtımınızın belgelerinden uygun FUSE paketini kurun veya Debian/Ubuntu'da `.deb` kullanın. Sandbox hatasını `--no-sandbox` ile gizlemeyin; güncel dağıtım ve paket izinleri için bilgi işlem desteği alın. AppImage taşınabilir dosyadır; güncellemede kapatıp yeni dosyayı kullanın. Kaldırmak için uygulama kapalıyken AppImage dosyasını silebilirsiniz.

## İlk kontrol

Arayüzün altında sürümün `0.3.5` olduğunu kontrol edin. `243865` ile internet üzerinden sorgu yapın. Özel dizi `CCCCGAATT[C/T]TTTT` ve gömülü katalog çevrimdışı çalışabilir. Bütün dbSNP/Ensembl verileri çevrimdışı değildir. Pencereyi kapatınca uygulama ve yerel sunucu kapanır.

## Yerel web / sunucu kullanımı

Yalnızca tarayıcı sürümü için Node.js 24+ ve açık erişimli kaynak paketinde:

```bash
npm ci --omit=dev
HOST=127.0.0.1 PORT=4173 TRAKCUT_REBASE_PINNED=1 npm start
```

`http://127.0.0.1:4173/index.html` adresini açın. Terminal'de Ctrl+C ile durdurun. Bu komut yerel kullanım içindir. Kurumsal veya herkese açık yayın için HTTPS, ters vekil ve Host doğrulaması ayrıca yapılandırılmalıdır.

[Ortak kullanım, atıf ve derleme rehberi](README.md)
