# TrakCut Web Surumu

Bu klasor TrakCut'i bir web sitesinde calistirmak icin gereken dosyalari icerir.

## Dosyalar

- `index.html`: Ana arayuz
- `styles.css`: Tasarim dosyasi
- `app.js`: Analiz ve arayuz mantigi
- `server.js`: Web API ve statik dosya sunucusu
- `assets/`: Logo, ikon ve REBASE enzim onbellegi
- `package.json`: Node.js calistirma ayarlari

## Yerelde Calistirma

```bash
npm start
```

Sonra tarayicida su adresi acin:

```text
http://127.0.0.1:4173/index.html
```

## Web Sunucusuna Yayinlama

Node.js destekleyen bir sunucuya `web-export` klasorunun icindeki dosyalari yukleyin.
Sunucuda calistirma komutu:

```bash
npm start
```

Hosting ortami `PORT` degiskeni verirse uygulama onu otomatik kullanir. Vermezse varsayilan port `4173` olur.

## GitHub + Render Icin Onemli Not

GitHub'a `.zip` dosyasini tek dosya olarak yuklemeyin. Zip'i once cikarin; icindeki `index.html`, `app.js`, `styles.css`, `server.js`, `package.json`, `render.yaml` ve `assets/` klasorunu GitHub repository kok dizinine yukleyin.

Render eski gorunumu gostermeye devam ederse Render panelinden `Manual Deploy > Clear build cache & deploy` secenegini kullanin. Bu surumde `app.js`, `styles.css` ve logo linklerine surum etiketi eklendi; bu nedenle yeni deploy sonrasi tarayici eski dosyalari kullanmamali.

## GitHub Uzerinden Masaustu Guncellemesi

TrakCut masaustu uygulamasindaki `About > Check for updates` dugmesi bir GitHub manifest dosyasini okuyacak sekilde hazirlandi.

1. GitHub'da `v0.2.3` gibi bir Release olusturun.
2. `release/TrakCut-Setup-0.2.3.exe` dosyasini bu Release'e yukleyin.
3. `latest.example.json` dosyasini `latest.json` olarak kopyalayin ve `downloadUrl` ile `releaseUrl` alanlarini kendi GitHub adreslerinizle degistirin.
4. `latest.json` dosyasini repo kok dizinine yukleyin.
5. `package.json` icindeki `build.extraMetadata.trakcut.updateManifestUrl` alanina `latest.json` dosyasinin Raw GitHub adresini yazin ve exe'yi bir kez yeniden olusturun.

Not: Windows'ta "Verified publisher" olarak gorunmek icin Yildiz Inc. adina bir kod imzalama sertifikasi gerekir. Bu paket installer metadata'sina yayimci bilgisini yazar, ancak sertifika olmadan Windows bazi guvenlik ekranlarinda "Unknown publisher" gosterebilir.

## Render Free Hiz Ayari

Render ucretsiz web servisleri bir sure trafik almazsa uykuya gecebilir. Bu pakette Render icin hiz iyilestirmeleri hazirdir:

- `/api/health`: GitHub Actions keep-alive icin hafif kontrol endpoint'i
- Gzip: HTML, CSS, JS ve JSON yanitlari sikistirilir
- Cache-Control: logo ve statik dosyalar tarayici tarafinda onbellege alinir
- Logo: HTML icine gomulu base64 yerine `assets/trackcut.png` olarak sunulur

Keep-alive kullanmak icin GitHub reposunda su repository variable eklenebilir:

```text
TRAKCUT_RENDER_URL=https://SIZIN-TRAKCUT-ADRESINIZ.onrender.com
```

Sonra `.github/workflows/render-keepalive.yml` workflow'u her 10 dakikada bir `/api/health` adresini cagirir. Bu, Render Free soguk baslama beklemesini azaltir; ancak servis uyanik kaldigi icin aylik free instance saatini daha hizli tuketir. Tek bir web servisinde yaklasik 720 saat/ay kullanir, Render Free kotasi 750 saat/ay oldugu icin genelde yeterlidir. Birden fazla free servis varsa kota dolabilir.

Kalici ve en hizli cozum Render'da paid instance'a gecmektir; paid instance uykuya gecmez.

## Not

Sadece `index.html` dosyasini tek basina yuklemek tam analiz icin yeterli degildir.
rsID sorgulari, PubMed/NCBI veri cekme, REBASE enzim guncelleme ve update kontrolu icin `server.js` de calismalidir.
