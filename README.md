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

## Not

Sadece `index.html` dosyasini tek basina yuklemek tam analiz icin yeterli degildir.
rsID sorgulari, PubMed/NCBI veri cekme, REBASE enzim guncelleme ve update kontrolu icin `server.js` de calismalidir.
