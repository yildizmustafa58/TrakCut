param(
  [string]$OutputPath = "TrakCut_Sunum_v0.2.0.pptx"
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$work = Join-Path $root ".cache\pptx-build"
$logo = Join-Path $root "assets\trackcut.png"
$out = if ([System.IO.Path]::IsPathRooted($OutputPath)) { $OutputPath } else { Join-Path $root $OutputPath }

if (Test-Path $work) { Remove-Item -LiteralPath $work -Recurse -Force }
New-Item -ItemType Directory -Force -Path $work | Out-Null

$dirs = @(
  "_rels",
  "docProps",
  "ppt",
  "ppt\_rels",
  "ppt\slides",
  "ppt\slides\_rels",
  "ppt\slideLayouts",
  "ppt\slideLayouts\_rels",
  "ppt\slideMasters",
  "ppt\slideMasters\_rels",
  "ppt\theme",
  "ppt\media"
)
foreach ($dir in $dirs) { New-Item -ItemType Directory -Force -Path (Join-Path $work $dir) | Out-Null }
Copy-Item -LiteralPath $logo -Destination (Join-Path $work "ppt\media\trackcut.png") -Force

function Save-XmlFile([string]$RelativePath, [string]$Content) {
  $path = Join-Path $work $RelativePath
  $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($path, $Content, $utf8NoBom)
}

function X([string]$text) {
  return [System.Security.SecurityElement]::Escape($text)
}

function Emu([double]$inch) {
  return [int][Math]::Round($inch * 914400)
}

function Text-Shape(
  [int]$Id,
  [double]$X,
  [double]$Y,
  [double]$W,
  [double]$H,
  [string[]]$Lines,
  [int]$Size = 2400,
  [string]$Color = "17332A",
  [bool]$Bold = $false,
  [string]$Font = "Aptos",
  [string]$Align = "l",
  [bool]$Bullets = $false
) {
  $xfrm = "<a:xfrm><a:off x=""$(Emu $X)"" y=""$(Emu $Y)""/><a:ext cx=""$(Emu $W)"" cy=""$(Emu $H)""/></a:xfrm>"
  $paras = ""
  foreach ($line in $Lines) {
    $mar = if ($Bullets) { " marL=""260000"" indent=""-180000""" } else { "" }
    $bullet = if ($Bullets) { "<a:buChar char=""•""/>" } else { "" }
    $paras += "<a:p><a:pPr algn=""$Align""$mar>$bullet</a:pPr><a:r><a:rPr lang=""tr-TR"" sz=""$Size"" b=""$([int]$Bold)""><a:solidFill><a:srgbClr val=""$Color""/></a:solidFill><a:latin typeface=""$Font""/><a:cs typeface=""$Font""/></a:rPr><a:t>$(X $line)</a:t></a:r></a:p>"
  }
  return @"
<p:sp>
  <p:nvSpPr><p:cNvPr id="$Id" name="Text $Id"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
  <p:spPr>$xfrm<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>
  <p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0"/><a:lstStyle/>$paras</p:txBody>
</p:sp>
"@
}

function Rect-Shape(
  [int]$Id,
  [double]$X,
  [double]$Y,
  [double]$W,
  [double]$H,
  [string]$Fill = "FFFFFF",
  [string]$Line = "FFFFFF",
  [int]$Alpha = 100000
) {
  return @"
<p:sp>
  <p:nvSpPr><p:cNvPr id="$Id" name="Shape $Id"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
  <p:spPr><a:xfrm><a:off x="$(Emu $X)" y="$(Emu $Y)"/><a:ext cx="$(Emu $W)" cy="$(Emu $H)"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom><a:solidFill><a:srgbClr val="$Fill"><a:alpha val="$Alpha"/></a:srgbClr></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="$Line"/></a:solidFill></a:ln></p:spPr>
  <p:txBody><a:bodyPr/><a:lstStyle/><a:p/></p:txBody>
</p:sp>
"@
}

function Picture-Shape([int]$Id, [double]$X, [double]$Y, [double]$W, [double]$H, [string]$Rid) {
  return @"
<p:pic>
  <p:nvPicPr><p:cNvPr id="$Id" name="TrakCut logo"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>
  <p:blipFill><a:blip r:embed="$Rid"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
  <p:spPr><a:xfrm><a:off x="$(Emu $X)" y="$(Emu $Y)"/><a:ext cx="$(Emu $W)" cy="$(Emu $H)"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:ln><a:noFill/></a:ln></p:spPr>
</p:pic>
"@
}

function Slide-Xml([string]$Bg, [string]$Body) {
  return @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="$Bg"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
      $Body
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>
"@
}

$slides = @()

$slides += @{
  Bg = "F4FAF3"
  Body = (Rect-Shape 2 0 0 13.33 7.5 "E7F4E8" "E7F4E8") +
    (Picture-Shape 3 3.35 0.45 6.6 3.5 "rId2") +
    (Text-Shape 4 1.15 4.35 11.05 0.55 @("TrakCut") 3600 "17633A" $true "Aptos Display" "c") +
    (Text-Shape 5 1.3 4.95 10.7 0.55 @("PCR-RFLP için SNP Analizi, Restriksiyon Enzimi Seçimi ve Mismatch Primer Tasarımı") 1900 "17332A" $true "Aptos" "c") +
    (Text-Shape 6 1.55 5.65 10.25 0.8 @("rsID veya SNP dizisi üzerinden doğal kesimleri, 1-2 baz mismatch seçeneklerini ve beklenen jel fragmentlerini tek akışta simüle eden modern biyoinformatik platform.") 1450 "41564E" $false "Aptos" "c")
}

$slides += @{
  Bg = "FFFFFF"
  Body = (Text-Shape 2 0.65 0.45 12 0.6 @("Neden TrakCut?") 3000 "17633A" $true "Aptos Display") +
    (Rect-Shape 3 0.75 1.35 3.65 4.9 "FFF5E8" "F2C078") +
    (Text-Shape 4 1.05 1.75 3.05 3.9 @("PCR-RFLP planlamasında kritik soru, SNP alellerini gerçekten ayıran enzimi bulmaktır.","Doğal kesim yoksa primer veya dizide 1-2 bazlık kontrollü değişim gerekir.","Klasik araçlar bu adımları parçalı ve çoğu zaman manuel bırakır.") 1500 "4A3320" $false "Aptos" "l" $true) +
    (Rect-Shape 5 4.85 1.35 3.65 4.9 "EEF8F2" "87B690") +
    (Text-Shape 6 5.15 1.75 3.05 3.9 @("TrakCut rsID, SNP dizisi ve FASTA girişlerini aynı kutuda kabul eder.","NCBI, Ensembl ve PubMed kaynaklarını özetler.","Sonuçları doğal RFLP, 1 baz ve 2 baz değişimli sekmeler halinde ayırır.") 1500 "17332A" $false "Aptos" "l" $true) +
    (Rect-Shape 7 8.95 1.35 3.65 4.9 "F2F6FA" "8BB4CE") +
    (Text-Shape 8 9.25 1.75 3.05 3.9 @("Ticari enzimler öne alınır.","IUPAC tek harf kodları doğru yorumlanır.","Aynı 61 bp pencerede SNP dışı ek kesimler ayırt ediciliği bozuyorsa görünür hale gelir.") 1500 "1B3F52" $false "Aptos" "l" $true)
}

$slides += @{
  Bg = "F7FBF7"
  Body = (Text-Shape 2 0.65 0.45 12 0.6 @("WatCut'tan TrakCut'a") 3000 "17633A" $true "Aptos Display") +
    (Text-Shape 3 0.85 1.35 5.3 0.45 @("WatCut mirası") 1900 "A54E00" $true) +
    (Text-Shape 4 0.9 1.95 5.2 2.2 @("Restriksiyon haritalama, sessiz mutasyon taraması ve SNP-RFLP fikrini tek araçta birleştirdi.","Ancak 100 bp sınırı, eski sunucu mimarisi ve sınırlı görselleştirme modern kullanım için yetersiz kaldı.") 1500 "3D3026" $false "Aptos" "l" $true) +
    (Text-Shape 5 7.0 1.35 5.3 0.45 @("TrakCut yaklaşımı") 1900 "17633A" $true) +
    (Text-Shape 6 7.05 1.95 5.2 2.2 @("REBASE tabanlı geniş enzim taraması.","Doğal, 1 baz ve 2 baz tasarımları ayrı analiz eder.","Web ve Electron masaüstü sürümüyle hızlı, yerel ve iki dilli çalışır.") 1500 "17332A" $false "Aptos" "l" $true) +
    (Rect-Shape 7 0.9 4.85 11.55 0.95 "FFFFFF" "D8E7DA") +
    (Text-Shape 8 1.15 5.1 11.1 0.35 @("Amaç: laboratuvara gitmeden önce hangi enzimin hangi aleli ayırdığını ve jelde beklenen fragment profilini güvenilir biçimde görmek.") 1450 "243E35" $true)
}

$slides += @{
  Bg = "FFFFFF"
  Body = (Text-Shape 2 0.65 0.45 12 0.6 @("Analiz Akışı") 3000 "17633A" $true "Aptos Display") +
    (Rect-Shape 3 0.85 1.4 2.1 1.1 "EAF5EC" "87B690") +
    (Text-Shape 4 1.05 1.72 1.7 0.35 @("Giriş") 1700 "17633A" $true "Aptos" "c") +
    (Rect-Shape 5 3.25 1.4 2.1 1.1 "FFF5E8" "F2C078") +
    (Text-Shape 6 3.45 1.62 1.7 0.55 @("Veri çekme") 1650 "A54E00" $true "Aptos" "c") +
    (Rect-Shape 7 5.65 1.4 2.1 1.1 "EEF3FA" "8BB4CE") +
    (Text-Shape 8 5.85 1.62 1.7 0.55 @("Alel dizisi") 1650 "1B3F52" $true "Aptos" "c") +
    (Rect-Shape 9 8.05 1.4 2.1 1.1 "F5EFF8" "B78AC9") +
    (Text-Shape 10 8.25 1.62 1.7 0.55 @("Enzim tarama") 1650 "53315E" $true "Aptos" "c") +
    (Rect-Shape 11 10.45 1.4 2.1 1.1 "EAF8F5" "70BFB1") +
    (Text-Shape 12 10.65 1.62 1.7 0.55 @("Sanal jel") 1650 "166153" $true "Aptos" "c") +
    (Text-Shape 13 0.95 3.15 11.4 2.6 @("rsID veya özel SNP notasyonu girilir: örn. rs1801133 ya da ACCC[C/G]TGGA.","Sistem referans ve alternatif alelleri çıkarır; diğer polimorfik allelleri gösterir ama kesim kararında hedef ref/alt çiftine odaklanır.","Enzimler bütün REBASE listesinde motif ve IUPAC kurallarıyla denenir.","Doğal RFLP, 1 baz mismatch ve 2 baz mismatch sonuçları ayrı sekmelerde raporlanır.") 1500 "243E35" $false "Aptos" "l" $true)
}

$slides += @{
  Bg = "F8FAFB"
  Body = (Text-Shape 2 0.65 0.45 12 0.6 @("Restriksiyon Enzimi Motoru") 3000 "17633A" $true "Aptos Display") +
    (Text-Shape 3 0.9 1.3 5.7 0.45 @("Veri kaynağı ve önceliklendirme") 1900 "17332A" $true) +
    (Text-Shape 4 1.0 1.9 5.55 2.0 @("REBASE/EMBOSS tabanlı 734 enzimlik yerel önbellek.","Tedarikçisi olan enzimler öne çıkar; tedarikçi sayısı gösterilir.","İzoşizomerler aynı tanıma motifi/kesim mantığıyla birlikte renklendirilir.") 1500 "243E35" $false "Aptos" "l" $true) +
    (Text-Shape 5 7.0 1.3 5.7 0.45 @("IUPAC hassasiyeti") 1900 "A54E00" $true) +
    (Text-Shape 6 7.1 1.9 5.45 2.0 @("R=A/G, Y=C/T, W=A/T, S=C/G, M=A/C, K=G/T, N=A/C/G/T.","N veya W gibi geniş kodlar SNP'yi gerçekten ayırmıyorsa sonuç dışı bırakılır.","SNP dışı ek kesimler ayırt edicilik açısından ayrıca işaretlenir.") 1500 "3D3026" $false "Aptos" "l" $true) +
    (Rect-Shape 7 1.0 4.65 11.35 1.05 "FFFFFF" "D8E7DA") +
    (Text-Shape 8 1.25 4.95 10.9 0.45 @("Ana kural: enzimin sadece motif eşleşmesi değil, polimorfizmi ayırıcı şekilde kesip kesmediği önemlidir.") 1550 "17633A" $true "Aptos" "c")
}

$slides += @{
  Bg = "FFFFFF"
  Body = (Text-Shape 2 0.65 0.45 12 0.6 @("Doğal, 1 Baz ve 2 Baz Tarama") 3000 "17633A" $true "Aptos Display") +
    (Rect-Shape 3 0.9 1.35 3.45 4.6 "EDF8F0" "75B980") +
    (Text-Shape 4 1.2 1.75 2.8 0.4 @("0 baz / doğal RFLP") 1700 "17633A" $true "Aptos" "c") +
    (Text-Shape 5 1.2 2.35 2.75 2.1 @("Orijinal dizide alele özgü kesim var mı?","Ek kesim noktaları varsa görünür olur.","Sanal jel doğrudan doğal fragmentleri gösterir.") 1400 "17332A" $false "Aptos" "l" $true) +
    (Rect-Shape 6 4.9 1.35 3.45 4.6 "FFF5E8" "F2C078") +
    (Text-Shape 7 5.2 1.75 2.8 0.4 @("1 baz değişimli") 1700 "A54E00" $true "Aptos" "c") +
    (Text-Shape 8 5.2 2.35 2.75 2.1 @("Primer veya hedef bölgede tek kontrollü değişiklik denenir.","Yalnız ticari enzim adayları raporlanır.","Satıra tıklanınca beklenen jel kesimi simüle edilir.") 1400 "4A3320" $false "Aptos" "l" $true) +
    (Rect-Shape 9 8.9 1.35 3.45 4.6 "F2F6FA" "8BB4CE") +
    (Text-Shape 10 9.2 1.75 2.8 0.4 @("2 baz değişimli") 1700 "1B3F52" $true "Aptos" "c") +
    (Text-Shape 11 9.2 2.35 2.75 2.1 @("Derinlik seçildiğinde iki baz kombinasyonları taranır.","Sonuçlar doğal ve 1 baz sonuçlarından ayrı tutulur.","Sadece anlamlı ve tedarikçili adaylar gösterilir.") 1400 "1B3F52" $false "Aptos" "l" $true)
}

$slides += @{
  Bg = "F7FBF7"
  Body = (Text-Shape 2 0.65 0.45 12 0.6 @("SNP Anotasyonu ve Literatür Özeti") 3000 "17633A" $true "Aptos Display") +
    (Text-Shape 3 0.95 1.35 11.5 2.1 @("NCBI dbSNP, Ensembl REST ve PubMed kaynaklarından gelen bilgiler birleştirilir.","Gen ve protein adı farklıysa gen/protein biçiminde gösterilir; aynıysa tek ad yazılır.","Literatürdeki kısa adlandırmalar yakalanabilir: örn. MMP9 -1562 C/T veya TIMP-2 -418 G/C.","SNP'nin intron, exon, promoter veya yakın düzenleyici bölgede olup olmadığı ayrıca gösterilebilir.") 1500 "243E35" $false "Aptos" "l" $true) +
    (Rect-Shape 4 1.0 4.35 11.25 1.25 "FFFFFF" "D8E7DA") +
    (Text-Shape 5 1.25 4.72 10.75 0.45 @("Amaç: kullanıcıya sadece enzim listesini değil, biyolojik bağlamı da aynı ekranda vermek.") 1550 "17633A" $true "Aptos" "c")
}

$slides += @{
  Bg = "FFFFFF"
  Body = (Text-Shape 2 0.65 0.45 12 0.6 @("Görselleştirme ve Kullanıcı Deneyimi") 3000 "17633A" $true "Aptos Display") +
    (Text-Shape 3 0.95 1.25 5.5 0.45 @("Dizi penceresi") 1900 "17633A" $true) +
    (Text-Shape 4 1.0 1.85 5.55 2.2 @("Standart ±30 bp görünüm korunur.","18-40 bp hızlı ölçek; 41-500 bp için sayı ile geniş pencere alınabilir.","Polimorfik nokta kırmızı belirteçle vurgulanır.") 1500 "243E35" $false "Aptos" "l" $true) +
    (Text-Shape 5 7.0 1.25 5.5 0.45 @("Kesim ve jel") 1900 "A54E00" $true) +
    (Text-Shape 6 7.05 1.85 5.35 2.2 @("Polimorfik motif yeşil, SNP dışı ek kesimler kırmızıyla belirginleşir.","Çoklu kesimler koyu ama göz yormayan renklerle ayrılır.","Sanal jel fragmentleri seçili enzim satırına göre güncellenir.") 1500 "3D3026" $false "Aptos" "l" $true) +
    (Text-Shape 7 1.0 5.05 11.2 0.55 @("Tasarım ilkesi: yoğun biyolojik veriyi okunabilir, tıklanabilir ve karar vermeye yakın tutmak.") 1550 "17633A" $true "Aptos" "c")
}

$slides += @{
  Bg = "F8FAFB"
  Body = (Text-Shape 2 0.65 0.45 12 0.6 @("Teknoloji ve Masaüstü Sürüm") 3000 "17633A" $true "Aptos Display") +
    (Text-Shape 3 0.95 1.35 11.4 3.0 @("Frontend: tek sayfa web uygulaması, erişilebilir font/kontrast düzeni ve iki dilli arayüz.","Backend: yerel Node HTTP servisleri; NCBI, Ensembl, PubMed ve REBASE bağlantıları.","Önbellek: REBASE ve rsID verileri yerel cache ile hızlandırılır; ağ yavaşsa paketli veri devreye girer.","Desktop: Electron tabanlı TrakCut.exe, masaüstü ikonu ve TR/EN kurulum seçeneği.") 1500 "243E35" $false "Aptos" "l" $true) +
    (Rect-Shape 4 1.0 5.15 11.25 0.85 "EEF8F2" "87B690") +
    (Text-Shape 5 1.25 5.4 10.8 0.35 @("Hedef: internet olsa da olmasa da temel enzim analizi hızlı, güvenli ve yerel çalışabilsin.") 1500 "17633A" $true "Aptos" "c")
}

$slides += @{
  Bg = "FFFFFF"
  Body = (Text-Shape 2 0.65 0.45 12 0.6 @("Test Edilen Örnek Senaryolar") 3000 "17633A" $true "Aptos Display") +
    (Text-Shape 3 0.95 1.35 11.5 3.15 @("rs2285053: HinfI gibi beklenen doğal kesimlerin yakalanması ve Sau96I/NlaIV gibi ayırt etmeyen motiflerin elenmesi.","rs243865: doğal, 1 baz ve 2 baz değişimli sekmelerin ayrılması; SNP dışı ek kesimlerin fragment etkisi.","rs8179090: AvaI ve ek kesim noktalarının daha okunabilir biçimde vurgulanması.","rs4898: aynı 61 bp pencerede çoklu kesim yapan enzimlerin ayırt edicilik açısından filtrelenmesi.","Özel SNP dizisi: FASTA veya uzun notasyon yapıştırıldığında boşlukların temizlenmesi ve [A/B] SNP kontrolü.") 1450 "243E35" $false "Aptos" "l" $true) +
    (Rect-Shape 4 1.0 5.25 11.25 0.65 "FFF5E8" "F2C078") +
    (Text-Shape 5 1.25 5.43 10.8 0.3 @("Bu örnekler, aracın yalnızca motif bulmadığını; polimorfizm ayırıcı biyolojik sonucu test ettiğini gösterir.") 1350 "A54E00" $true "Aptos" "c")
}

$slides += @{
  Bg = "F7FBF7"
  Body = (Text-Shape 2 0.65 0.45 12 0.6 @("Geliştirme Yol Haritası") 3000 "17633A" $true "Aptos Display") +
    (Text-Shape 3 0.95 1.25 11.45 3.2 @("Primer termodinamiği: Tm, GC yüzdesi, hairpin ve dimer risk puanlarının eklenmesi.","Toplu analiz: çoklu rsID ve FASTA listesini batch çalıştırma.","R/Python entegrasyonu: araştırmacıların script içinden TrakCut motorunu kullanabilmesi.","Raporlama: PDF/PowerPoint/CSV dışa aktarımı ve yöntem bölümüne hazır sonuç metni.","Offline veri paketi: seçili dbSNP/REBASE snapshot ile daha hızlı ve kontrollü kullanım.") 1500 "243E35" $false "Aptos" "l" $true) +
    (Rect-Shape 4 1.0 5.25 11.25 0.75 "FFFFFF" "D8E7DA") +
    (Text-Shape 5 1.25 5.48 10.8 0.3 @("Kısa vadeli öncelik: hız, doğrulama setleri ve masaüstü kullanıcı deneyimini cilalamak.") 1400 "17633A" $true "Aptos" "c")
}

$slides += @{
  Bg = "EAF5EC"
  Body = (Picture-Shape 2 3.7 0.75 5.95 3.15 "rId2") +
    (Text-Shape 3 1.2 4.25 10.95 0.55 @("TrakCut") 3300 "17633A" $true "Aptos Display" "c") +
    (Text-Shape 4 1.5 4.95 10.35 0.85 @("Sessiz mutasyon taraması ve SNP-RFLP tasarımı için modern, iki dilli ve masaüstüne taşınabilir bir analiz platformu.") 1650 "17332A" $false "Aptos" "c") +
    (Text-Shape 5 1.5 6.1 10.35 0.35 @("Demo akışı: rsID gir → enzimleri tara → doğal/1/2 baz sonuçlarını karşılaştır → sanal jelde doğrula.") 1350 "41564E" $true "Aptos" "c")
}

$slideCount = $slides.Count

$contentTypes = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>
  <Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
"@
for ($i = 1; $i -le $slideCount; $i++) {
  $contentTypes += "  <Override PartName=""/ppt/slides/slide$i.xml"" ContentType=""application/vnd.openxmlformats-officedocument.presentationml.slide+xml""/>`n"
}
$contentTypes += "</Types>"
Save-XmlFile "[Content_Types].xml" $contentTypes

Save-XmlFile "_rels\.rels" @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>
</Relationships>
"@

$now = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
Save-XmlFile "docProps\core.xml" @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
  <dc:title>TrakCut Sunumu</dc:title>
  <dc:subject>PCR-RFLP, SNP analizi ve mismatch primer tasarımı</dc:subject>
  <dc:creator>TrakCut</dc:creator>
  <cp:lastModifiedBy>TrakCut</cp:lastModifiedBy>
  <dcterms:created xsi:type="dcterms:W3CDTF">$now</dcterms:created>
  <dcterms:modified xsi:type="dcterms:W3CDTF">$now</dcterms:modified>
</cp:coreProperties>
"@

Save-XmlFile "docProps\app.xml" @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">
  <Application>TrakCut</Application>
  <PresentationFormat>On-screen Show (16:9)</PresentationFormat>
  <Slides>$slideCount</Slides>
  <Company>TrakCut</Company>
</Properties>
"@

$slideIdList = ""
$rels = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  <Relationship Id="rIdTheme" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
"@
for ($i = 1; $i -le $slideCount; $i++) {
  $rid = $i + 1
  $sid = 255 + $i
  $slideIdList += "    <p:sldId id=""$sid"" r:id=""rId$rid""/>`n"
  $rels += "  <Relationship Id=""rId$rid"" Type=""http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide"" Target=""slides/slide$i.xml""/>`n"
}
$rels += "</Relationships>"

Save-XmlFile "ppt\presentation.xml" @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst>
$slideIdList  </p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000" type="wide"/>
  <p:notesSz cx="6858000" cy="9144000"/>
  <p:defaultTextStyle/>
</p:presentation>
"@
Save-XmlFile "ppt\_rels\presentation.xml.rels" $rels

Save-XmlFile "ppt\theme\theme1.xml" @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="TrakCut">
  <a:themeElements>
    <a:clrScheme name="TrakCut"><a:dk1><a:srgbClr val="17332A"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="17633A"/></a:dk2><a:lt2><a:srgbClr val="F4FAF3"/></a:lt2><a:accent1><a:srgbClr val="17633A"/></a:accent1><a:accent2><a:srgbClr val="F29900"/></a:accent2><a:accent3><a:srgbClr val="C83C20"/></a:accent3><a:accent4><a:srgbClr val="2B8A3E"/></a:accent4><a:accent5><a:srgbClr val="1B6F93"/></a:accent5><a:accent6><a:srgbClr val="8A5AA8"/></a:accent6><a:hlink><a:srgbClr val="17633A"/></a:hlink><a:folHlink><a:srgbClr val="A54E00"/></a:folHlink></a:clrScheme>
    <a:fontScheme name="TrakCut"><a:majorFont><a:latin typeface="Aptos Display"/></a:majorFont><a:minorFont><a:latin typeface="Aptos"/></a:minorFont></a:fontScheme>
    <a:fmtScheme name="TrakCut"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
  </a:themeElements>
  <a:objectDefaults/><a:extraClrSchemeLst/>
</a:theme>
"@

Save-XmlFile "ppt\slideMasters\slideMaster1.xml" @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
  <p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles>
</p:sldMaster>
"@

Save-XmlFile "ppt\slideMasters\_rels\slideMaster1.xml.rels" @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>
"@

Save-XmlFile "ppt\slideLayouts\slideLayout1.xml" @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>
"@

Save-XmlFile "ppt\slideLayouts\_rels\slideLayout1.xml.rels" @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>
"@

for ($i = 1; $i -le $slideCount; $i++) {
  $slide = $slides[$i - 1]
  Save-XmlFile "ppt\slides\slide$i.xml" (Slide-Xml $slide.Bg $slide.Body)
  $slideRel = @"
<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
"@
  if ($i -eq 1 -or $i -eq $slideCount) {
    $slideRel += "  <Relationship Id=""rId2"" Type=""http://schemas.openxmlformats.org/officeDocument/2006/relationships/image"" Target=""../media/trackcut.png""/>`n"
  }
  $slideRel += "</Relationships>"
  Save-XmlFile "ppt\slides\_rels\slide$i.xml.rels" $slideRel
}

if (Test-Path $out) { Remove-Item -LiteralPath $out -Force }
$zip = [System.IO.Path]::ChangeExtension($out, ".zip")
if (Test-Path $zip) { Remove-Item -LiteralPath $zip -Force }

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::Open($zip, [System.IO.Compression.ZipArchiveMode]::Create)
try {
  Get-ChildItem -LiteralPath $work -File -Recurse | ForEach-Object {
    $relative = $_.FullName.Substring($work.Length + 1).Replace("\", "/")
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
      $archive,
      $_.FullName,
      $relative,
      [System.IO.Compression.CompressionLevel]::Optimal
    ) | Out-Null
  }
} finally {
  $archive.Dispose()
}
Move-Item -LiteralPath $zip -Destination $out -Force

Write-Output $out
