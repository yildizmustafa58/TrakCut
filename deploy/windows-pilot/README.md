# TrakCut Windows pilot

Bu paket, TrakCut web sürümünü 24 saat açık kalacak bir Windows bilgisayarda çalıştırmak içindir. Masaüstü EXE yerine Node.js sunucusunu kullanır. Kurulum için tüm kullanıcılar adına kurulmuş Node.js 24 LTS veya üzeri ve yönetici yetkisi gerekir. Deneme bilgisayarı ağ bağlantısını korumalı ve uyku moduna geçmemelidir.

1. ZIP dosyasını deneme bilgisayarında açın.
2. Çıkan klasörde Windows PowerShell'i yönetici olarak açın.
3. Şu komutu çalıştırın: powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Install-TrakCutPilot.ps1
4. O bilgisayarda http://127.0.0.1:4173/index.html adresini açın.
5. Veri kaynaklarını hemen sınamak için şu komutu çalıştırın: powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:ProgramData\TrakCutPilot\Measure-TrakCutPilot.ps1" -Mode Full

Kurucu uygulamayı %ProgramData%\TrakCutPilot klasörüne kopyalar. Windows açılışında web sunucusunu başlatan, beş dakikada bir erişimi ölçen ve günde bir kez rsID ile REBASE sorgusu yapan üç zamanlanmış görev oluşturur. Varsayılan dinleme adresi 127.0.0.1'dir. Kurulum güvenlik duvarını değiştirmez ve siteyi doğrudan internete açmaz.

Ölçümler %ProgramData%\TrakCutPilot\data\pilot-metrics.csv dosyasında, sunucu çıktısı %ProgramData%\TrakCutPilot\logs\server.log dosyasında tutulur. CSV yanıt süresini, erişilebilirliği, bellek kullanımını, toplam işlemci süresini ve günlük dış veri kontrolünü içerir. Paketteki çevrimdışı rs kataloğu sınırlıdır; farklı rsID'ler için NCBI ve Ensembl erişimi gerekir. Enzim kataloğu paket içindeki doğrulanmış görüntüyle çalışır; canlı REBASE yenilemesi HTTPS üzerinden ve sunucu adı denetimi açıkken yapılır. NEB sunucusunun göndermediği ara sertifika, paketteki sabitlenmiş sertifika ile tamamlanır; sertifika parmak izi ve onu imzalayan güvenilir kök açılışta doğrulanır.

Üniversite alan adıyla erişim için Bilgi İşlem'in DNS, HTTPS ve yönlendirme ayarlarını yapması gerekir. Bu aşamaya kadar uygulamayı deneme bilgisayarından yerel olarak kullanın. Farklı port için kurucuya -Port 4187 eklenebilir. Varsayılan olarak yalnızca bu bilgisayarda dinler. `-ListenAddress 0.0.0.0` seçeneğini yalnızca HTTPS, erişim denetimi ve hız sınırlaması sağlayan ters vekil arkasında kullanın; uygulamanın portunu doğrudan ağa/internete açmayın. Ters vekil gerçek istemci IP'sini aktarıyorsa yalnızca vekilin üzerine yazdığı başlığı `TRAKCUT_TRUSTED_CLIENT_IP_HEADER` ile belirtin; başlığı istemciden geldiği gibi kabul etmeyin.

Kurucu, `%ProgramData%\TrakCutPilot` klasöründe SYSTEM ve Administrators için yazma; Users için salt okunur/çalıştırma izinleri uygular. Güncelleme betiği de mevcut kurulumun izinlerini tekrar sınırlar. Bu klasöre uygulama dosyalarını ZIP dışından elle kopyalamayın.

## Mevcut pilotu güncelleme

Yeni pilot ZIP dosyasını kurulu bilgisayarda ayrı bir klasöre açın. O klasörde yönetici PowerShell penceresi açıp `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Update-TrakCutPilot.ps1` komutunu çalıştırın. İlk kurulum betiğini tekrar çalıştırmayın. Güncelleme mevcut portu ve zamanlanmış görevleri korur; web sunucusunda kısa bir kesinti oluşturur. Önce uygulama dosyalarını `%ProgramData%\TrakCutPilot\backups` altında yedekler, sonra yeni dosyaları kopyalar. Sağlık kontrolü geçmezse önceki dosyaları otomatik geri yüklemeyi ve sunucuyu yeniden başlatmayı dener. `data`, önbellek ve `logs` klasörlerine dokunmaz. İşlem sonucunu ve yedek yolunu ekrandan kontrol edin.

Güncelleme sonrası tam veri kontrolü için `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:ProgramData\TrakCutPilot\Measure-TrakCutPilot.ps1" -Mode Full` komutunu çalıştırın. Uzak bağlantı (ör. AnyDesk) kurulduğunda aynı adımlar o bilgisayarda uygulanabilir; bağlantı kimliği/parolası dosyaya veya GitHub'a eklenmemelidir.

Denemeyi durdurmak için yönetici PowerShell penceresinde şu komutu çalıştırın:
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$env:ProgramData\TrakCutPilot\Uninstall-TrakCutPilot.ps1"
Bu işlem görevleri kaldırır; uygulama, önbellek ve ölçümler inceleme için yerinde kalır.
