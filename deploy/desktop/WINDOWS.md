# TrakCut 0.3.5 — Windows kurulumu

## Gereksinimler ve paket

Windows 10 veya 11, Intel/AMD 64 bit masaüstü ve canlı rsID sorguları için internet gerekir. Bu paket Windows ARM64 veya 32 bit için üretilmez. Node.js hazır kurucuya dahildir.

GitHub **Actions → TrakCut desktop packages → başarılı çalışma → Artifacts → TrakCut-windows-x64-test** arşivini indirin. Özel depoda hesabınıza depo erişimi verilmiş olmalıdır. ZIP'i açın. Kurucu `TrakCut-Test-0.3.5-windows-x64.exe` adını taşır; bu pilot kurucu yayıncı sertifikasıyla imzalanmamıştır. İmzalı üretim dosyasının adı `TrakCut-Setup-0.3.5.exe` olur ve ayrı imzalama gerektirir.

## Bütünlük kontrolü

Kurucunun bulunduğu klasörde PowerShell açın:

```powershell
Get-FileHash -Algorithm SHA256 .\TrakCut-Test-0.3.5-windows-x64.exe
```

Değeri aynı arşivdeki `SHA256SUMS-0.3.5-win32-x64.txt` dosyasında karşılaştırın. Hash eşitliği yayıncı imzası anlamına gelmez. İmza varsa aşağıdaki komutla durumu inceleyin:

```powershell
Get-AuthenticodeSignature .\TrakCut-Test-0.3.5-windows-x64.exe
```

## Kurulum ve açılış

1. Doğruladığınız kurucuyu çift tıklayın. SmartScreen veya kurum politikası engellerse uyarıyı inceleyin; gerekirse bilgi işlemden onaylı/imzalı paket isteyin. Güvenlik korumasını kapatmayın.
2. Kullanıcı hesabınıza kurulum yolunu seçip kurucuyu tamamlayın. Masaüstü veya Başlat menüsünden TrakCut'u açın.
3. Alt bölümde sürümün `0.3.5` olduğunu kontrol edin. `243865` ile canlı sorguyu, `CCCCGAATT[C/T]TTTT` ile özel dizi analizini deneyin.
4. Uygulamayı kapatınca yerel sunucu kapanır. Firewall'da gelen internet trafiği izni veya modemde port açma gerekmez; sunucu yalnızca bilgisayarınızda dinler.

Önceki TrakCut'u kapatıp yeni kurucuyu aynı kullanıcı hesabında çalıştırarak güncelleyebilirsiniz. Windows Ayarlar → Uygulamalar → TrakCut → Kaldır yolundan kaldırılır. Kaldırmadan önce dışa aktardığınız araştırma dosyalarını saklayın.

## Kurucu olmadan, yerel tarayıcı sürümü

Erişim izniniz olan kaynak ZIP'ini açın, Node.js 24+ kurun ve PowerShell'de kaynak klasöründe çalıştırın:

```powershell
npm.cmd ci --omit=dev
$env:HOST = '127.0.0.1'
$env:PORT = '4173'
$env:TRAKCUT_REBASE_PINNED = '1'
npm.cmd start
```

`http://127.0.0.1:4173/index.html` adresini açın. Terminal açık kalır; Ctrl+C ile durur. Port kullanımda ise PORT'u `4174` seçip tarayıcı adresini de aynı portla açın. Bu yöntem internete herkese açık yayın yapmaz.

[Ortak kullanım, atıf ve derleme rehberi](README.md)
