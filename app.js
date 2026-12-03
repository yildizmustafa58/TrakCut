// Copyright (c) 2026 Mustafa Yildiz and Metin Budak. Released under the MIT License. See LICENSE.
const snpDatabase = {
  rs1801133: {
    id: "rs1801133",
    gene: "MTHFR",
    alleles: ["C", "T"],
    source: "Ensembl REST, GRCh38 1:11796276..11796366 reverse complement",
    flankLeft: "TTGAGGCTGACCTGAAGCACTTGAAGGAGAAGGTGTCTGCGGGAG",
    flankRight: "CGATTTCATCATCACGCAGCTTTTCTTTGAGGCTGACACATTCTT",
  },
  rs699: {
    id: "rs699",
    gene: "AGT",
    alleles: ["T", "C"],
    flankLeft: "CTGACTTTTCTGCTGTCCACACTGGACCCCAGGCAAGAGTG",
    flankRight: "GCCAGCAGAGAGGTTTGCCTTACCTTGGAAGTGGACGTAG",
  },
  rs4988235: {
    id: "rs4988235",
    gene: "MCM6/LCT",
    alleles: ["C", "T"],
    flankLeft: "AAATAACAGATAAGATAATGTAGCCCCTGGCCTCAAAGGAA",
    flankRight: "AGGAGGAGAGTTCCTTTGAGGCCAGGGGTATCTGTCTGTA",
  },
  // NCBI dbSNP rs6265 (BDNF) is kept as an offline safety net. The live
  // NCBI/Ensembl services remain the primary source; this record is used when
  // a local installation cannot reach those services.
  rs6265: {
    id: "rs6265",
    gene: "BDNF",
    alleles: ["C", "A", "G", "T"],
    displayAlleles: ["C", "A", "G", "T"],
    referenceAllele: "C",
    alternateAlleles: ["A", "G", "T"],
    referenceSpan: 1,
    variantType: "snv",
    alleleSequenceByLabel: { C: "C", A: "A", G: "G", T: "T" },
    source: "NCBI dbSNP rs6265, GRCh38.p14 chr11:27658369 (offline cache)",
    flankLeft: "TCCTCATCCAACAGCTCTTCTATCA",
    flankRight: "GTGTTCGAAAGTGTCAGCCAATGAT",
  },
  rs2285053: {
    id: "rs2285053",
    gene: "",
    alleles: ["C", "T"],
    displayAlleles: ["C", "T"],
    referenceAllele: "C",
    alternateAlleles: ["T"],
    referenceSpan: 1,
    variantType: "snv",
    alleleSequenceByLabel: { C: "C", T: "T" },
    source: "NCBI RefSNP rs2285053, GRCh38 NC_000016.10:55478465 (offline cache)",
    flankLeft: "CTATCTCATCCTGTGACCGAGAATGCGGACCCTCCTGGGAGTGCAGCCCAGCAGGTCTCAG".slice(0, 30),
    flankRight: "CTATCTCATCCTGTGACCGAGAATGCGGACCCTCCTGGGAGTGCAGCCCAGCAGGTCTCAG".slice(31),
  },
};

// The desktop build ships a small validated catalog so analyses remain useful
// when NCBI/Ensembl are unreachable (for example in a restricted lab network).
// It is loaded from assets instead of hard-coding every catalog row in the UI.
let offlineVariantCatalogPromise = null;

function normalizeOfflineVariantRecord(record) {
  const alleles = [...new Set((record?.alleles || []).map((allele) => String(allele || "").toUpperCase()).filter(Boolean))];
  if (alleles.length < 2 || !record?.flankLeft || !record?.flankRight) {
    return null;
  }
  const referenceAllele = String(record.referenceAllele || alleles[0]).toUpperCase();
  const alternateAlleles = (record.alternateAlleles || alleles.slice(1)).map((allele) => String(allele || "").toUpperCase());
  return {
    ...record,
    id: String(record.id || "").toLowerCase(),
    gene: record.gene || "",
    alleles,
    displayAlleles: alleles,
    referenceAllele,
    alternateAlleles,
    activeAlternateAllele: alternateAlleles.join("/") || alleles[1],
    referenceSpan: Number.isFinite(Number(record.referenceSpan)) ? Number(record.referenceSpan) : 1,
    variantType: record.variantType || "snv",
    alleleSequenceByLabel: record.alleleSequenceByLabel || Object.fromEntries(alleles.map((allele) => [allele, allele])),
  };
}

async function ensureOfflineVariantCatalog() {
  if (offlineVariantCatalogPromise) {
    return offlineVariantCatalogPromise;
  }
  offlineVariantCatalogPromise = fetch("/assets/offline-variants.json", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : null))
    .then((payload) => {
      Object.entries(payload?.variants || {}).forEach(([id, record]) => {
        const normalized = normalizeOfflineVariantRecord({ ...record, id });
        if (normalized && !snpDatabase[normalized.id]) {
          snpDatabase[normalized.id] = normalized;
        }
      });
      return payload;
    })
    .catch(() => null);
  return offlineVariantCatalogPromise;
}

const starterEnzymes = [
  { name: "EcoRI", motif: "GAATTC", cut: 1, cutPairs: [[1, 5]], set: "common" },
  { name: "BamHI", motif: "GGATCC", cut: 1, cutPairs: [[1, 5]], set: "common" },
  { name: "HindIII", motif: "AAGCTT", cut: 1, cutPairs: [[1, 5]], set: "common" },
  { name: "PstI", motif: "CTGCAG", cut: 5, cutPairs: [[5, 1]], set: "common" },
  { name: "XbaI", motif: "TCTAGA", cut: 1, cutPairs: [[1, 5]], set: "common" },
  { name: "MspI", motif: "CCGG", cut: 1, cutPairs: [[1, 3]], set: "common" },
  { name: "HaeIII", motif: "GGCC", cut: 2, cutPairs: [[2, 2]], set: "common" },
  { name: "BstUI", motif: "CGCG", cut: 2, cutPairs: [[2, 2]], set: "common" },
  { name: "NlaIII", motif: "CATG", cut: 4, cutPairs: [[4, -1]], set: "common" },
  { name: "AluI", motif: "AGCT", cut: 2, cutPairs: [[2, 2]], set: "common" },
  { name: "TaqI", motif: "TCGA", cut: 1, cutPairs: [[1, 3]], set: "all" },
  { name: "HinfI", motif: "GANTC", cut: 1, cutPairs: [[1, 4]], set: "all" },
  { name: "AciI", motif: "CCGC", cut: 1, cutPairs: [[1, 3]], set: "all" },
  { name: "DdeI", motif: "CTNAG", cut: 1, cutPairs: [[1, 4]], set: "all" },
  { name: "MboI", motif: "GATC", cut: -1, cutPairs: [[-1, 4]], set: "all" },
  { name: "RsaI", motif: "GTAC", cut: 2, cutPairs: [[2, 2]], set: "all" },
].map((enzyme) => ({
  ...enzyme,
  cuts: 2,
  cleavageAvailable: true,
  // All fast-panel enzymes have supplier N in the bundled REBASE snapshot.
  commercial: true,
  supplierCodes: ["N"],
  suppliers: ["New England Biolabs"],
}));

const iupac = {
  A: ["A"],
  C: ["C"],
  G: ["G"],
  T: ["T"],
  R: ["A", "G"],
  Y: ["C", "T"],
  S: ["G", "C"],
  W: ["A", "T"],
  K: ["G", "T"],
  M: ["A", "C"],
  B: ["C", "G", "T"],
  D: ["A", "G", "T"],
  H: ["A", "C", "T"],
  V: ["A", "C", "G"],
  N: ["A", "C", "G", "T"],
};

const complement = {
  A: "T",
  C: "G",
  G: "C",
  T: "A",
  R: "Y",
  Y: "R",
  S: "S",
  W: "W",
  K: "M",
  M: "K",
  B: "V",
  D: "H",
  H: "D",
  V: "B",
  N: "N",
};

const ENSEMBL_BASE_URL = "/api/ensembl";
const PUBLIC_TRAKCUT_URL = "https://trakcut.onrender.com/";
const MAX_BATCH_VARIANTS = 10;
// Known modified-substrate requirements (NEB, Thermo Fisher, SibEnzyme and
// published GlaI/PvuRts1I studies). This is not a complete methylation database.
const MODIFICATION_DEPENDENT_ENZYMES = new Set([
  "abasi", "aoxi", "aspbhi", "bisi", "blsi", "dpni", "elmi", "fspei", "glai", "glui", "kroi", "lpnpi",
  "mcrbc", "mspji", "mtei", "pcsi", "pkri", "pvurts1i", "rlai", "sgei", "sgrti",
]);
const DEFAULT_FLANK_SIZE = 30;
const MIN_FLANK_SIZE = 18;
const MAX_FLANK_SIZE = 40;
const MIN_CUSTOM_FLANK_SIZE = 41;
const MAX_CUSTOM_FLANK_SIZE = 500;
const PROMOTER_WINDOW_BP = 2000;
const OPTIONAL_REMOTE_TIMEOUT_MS = 6000;
const FEATURE_REMOTE_TIMEOUT_MS = 18000;
const REGION_REMOTE_TIMEOUT_MS = 20000;
const CRITICAL_REMOTE_TIMEOUT_MS = 55000;
const GENE_REMOTE_TIMEOUT_MS = 25000;
const RARE_ALLELE_PERCENT_THRESHOLD = 1;
const MAX_SNP_INPUT_LENGTH = 1000;
const SNP_INPUT_AUTOGROW_CHAR_LIMIT = 180;
const EMPTY_INPUT_MESSAGE = "SNP dizisi veya rsID girin.";
const INVALID_INPUT_MESSAGE = "Geçerli bir rsID ya da SNP dizisi girilmedi; analiz yapılamadı. SNP dizisi giriyorsanız polimorfik bazı [A/B] şeklinde belirtmelisiniz.";
const SUPPORTED_LANGUAGES = ["tr", "en"];
const TRAKCUT_OWNER = Object.freeze({
  owner: "Mustafa Yildiz",
  publisher: "YıldızLab",
  copyright: "Copyright © 2026 Mustafa Yildiz and Metin Budak. Released under the MIT License.",
});
Object.defineProperty(window, "TrakCutAttribution", {
  value: TRAKCUT_OWNER,
  enumerable: false,
  writable: false,
  configurable: false,
});

function getInitialLanguage() {
  try {
    const urlLanguage = new URLSearchParams(window.location.search).get("lang")?.toLowerCase();
    if (SUPPORTED_LANGUAGES.includes(urlLanguage)) {
      return urlLanguage;
    }
  } catch {
    // Ignore malformed URLs and fall back to saved preference.
  }
  return localStorage.getItem("trakcutLanguage") || "en";
}

let currentState = null;
let analysisRequestId = 0;
let analysisStatus = { key: "ready", params: {}, tone: "" };
let enzymes = starterEnzymes;
let enzymeCatalogState = "local";
let enzymeCatalogCount = starterEnzymes.length;
let enzymeCatalogSource = "";
let enzymeCatalogDate = "";
let enzymeCatalogSha256 = "";
let enzymeCleavageSource = null;
let enzymeCatalogPinned = false;
const siteData = { version: "", publicContact: "", hasSecurityContact: false, rebasePinned: false };
const ANALYSIS_PROVENANCE_COLUMNS = [
  "catalog_count", "catalog_enzymes_sha256", "catalog_pinned",
  "dbsnp_last_update_build_id", "refsnp_retrieved_at_utc",
  "ensembl_variant_reported_releases", "ensembl_variant_retrieved_at_utc", "ensembl_variant_release_reported_at_utc",
  "ensembl_sequence_reported_releases", "ensembl_sequence_retrieved_at_utc", "ensembl_sequence_release_reported_at_utc",
  "sequence_source", "ncbi_sequence_fallback", "ncbi_fallback_reason",
  "rebase_cleavage_release", "rebase_cleavage_retrieved_at_utc", "rebase_cleavage_source_sha256",
  "allele_source", "allele_fallback_reason", "analysis_alleles", "analyzed_left_flank_bp", "analyzed_right_flank_bp",
  "resolved_rsid",
];
let showAllNaturalCandidates = false;
let batchRunning = false;
let batchStopRequested = false;
let batchRows = [];
let batchRequestedCount = 0;
let batchStartedAtUtc = "";
let batchStatus = null;
let selectedDesign = null;
let currentLanguage = getInitialLanguage();
let enzymeCatalogPromise = null;
let enzymeCatalogRevision = 0;
const requestCache = new Map();
const snpResultCache = new Map();
const ncbiAlleleCache = new Map();
const pubmedCache = new Map();
// Leave one of the server's four per-client slots for catalog/update requests.
const MAX_BROWSER_REMOTE_REQUESTS = 3;
let activeBrowserRemoteRequests = 0;
const browserRemoteRequestQueue = [];
const MAX_CLIENT_CACHE_ENTRIES = 250;
const ENZYME_STORAGE_KEY = "trakcutEnzymeCatalogV3";

const translations = {
  tr: {
    pageTitle: "TrakCut | SNP-RFLP Tasarım Platformu",
    heroSubtitle: "SNP ve indel PCR-RFLP için restriksiyon bölgesi taraması",
    heroDescription:
      "Bir rsID veya varyant dizisinden doğal kesim bölgelerini bulun, baz değişimlerini ve fragman profillerini in silico simüle edin. TrakCut PCR primeri üretmez.",
    inputLabel: "rsID, yalnızca numara veya SNP dizisi",
    inputHelpAria: "Giriş örneği ve IUPAC kodları",
    inputPlaceholder: "rs243865, 243865 veya SNP dizisi girin",
    analyze: "Analiz",
    ready: "Hazır",
    scanDepth: "Tarama derinliği",
    depthOne: "En çok 1 baz",
    depthTwo: "En çok 2 baz",
    flankWindow: "Dizi penceresi",
    customFlankLabel: "Özel yan dizi uzunluğu (bp)",
    enzymeSet: "Enzim seti",
    allRebase: "REBASE (tümü)",
    fastPanel: "Hızlı panel",
    helpHtml:
      "Örnek: rs1801133 veya ACCCCGGGGTCCCTTCGAGCCCAGC[C/G]TCGGGGCGAGCCAAGGGGTGTCCTT<br />İndel örneği: AACTTTGGACCTCAGCCACAACC[AACT/DEL]GACCACTGTCCCTGAGAGATTATCCAACTGTTCCAGAAGCCTCAAGAATCTGATTC. Delesyon için [AACT/DEL] veya [AACT/-], insersiyon için eklenmiş alel dizisini doğrudan [TTA/TTATCTTA] ya da INS: ile [TTA/INS:TTATCTTA] yazabilirsiniz.<br />IUPAC: R=A/G, Y=C/T, W=A/T, S=C/G, M=A/C, K=G/T, N=A/C/G/T.<br />41 bp'den büyük pencere istiyorsanız, dizi penceresi altında 41-500 bp arasında bir sayı yazın.",
    snpSummary: "SNP Özeti",
    gene: "Gen",
    region: "Bölge",
    alleles: "Aleller",
    frequency: "Frekans",
    literature: "Literatür",
    context: "Bağlam",
    source: "Kaynak",
    detail: "Detay",
    close: "Kapat",
    open: "Aç",
    naturalTab: "Doğal RFLP",
    oneBaseTab: "1 Baz",
    twoBaseTab: "2 Baz",
    gelTab: "Sanal Jel",
    viewsAria: "Analiz görünümleri",
    naturalEyebrow: "Doğal Kesim",
    naturalTitle: "Alele özgü restriksiyon enzimleri",
    mismatchEyebrow: "Simüle edilmiş baz değişimi",
    oneBaseTitle: "Ticari 1 baz değişimli öneriler",
    twoBaseTitle: "Ticari 2 baz değişimli öneriler",
    naturalGroup: "Doğal",
    noChangeNatural: "Yok (doğal RFLP)",
    motifStart: "Motif başlangıcı {position}",
    baseUnit: "baz",
    mismatchOriginalSequence: "Orijinal sekans",
    mismatchMutatedSequence: "Mismatch sonrası sekans",
    introducedMismatch: "Mismatch bazı",
    engineeredCutMotif: "Oluşturulan kesim motifi",
    showVirtualGel: "Sanal jelde göster",
    gelEyebrow: "Elektroforez",
    gelTitle: "Beklenen PCR-RFLP jel paterni",
    virtualGel: "Sanal jel",
    thEnzyme: "Enzim",
    thMotif: "Motif",
    thIsomer: "İzoşizomer",
    thSnpAllele: "SNP aleli",
    thSupply: "Tedarik",
    thMatch: "Eşleşme",
    thDetail: "Detay",
    thTargetAllele: "Hedef alel",
    thBaseChange: "Baz değişimi",
    thChange: "Değişiklik",
    thLocus: "Motif başlangıcı",
    thDesignScore: "Sezgisel puan",
    thEngineeredMotif: "Yapay motif",
    emptyInput: "SNP dizisi veya rsID girin.",
    invalidInput:
      "Geçerli bir rsID ya da SNP dizisi girilmedi; analiz yapılamadı. SNP dizisi giriyorsanız polimorfik bazı [A/B] şeklinde belirtmelisiniz.",
    maxInput: "Maksimum {count} karakter girilebilir.",
    maxInputPaste: "Maksimum {count} karakter girilebilir; yapıştırılan metin kısaltıldı.",
    analyzing: "Analiz ediliyor...",
    loadingVariant: "NCBI / Ensembl: varyant kaydı alınıyor...",
    loadingContext: "NCBI / Ensembl: dizi ve bölge anotasyonu alınıyor...",
    loadingEnzymes: "Enzim kataloğu hazırlanıyor...",
    scanningEnzymes: "{count} enzim taranıyor...",
    analysisProgress: "Analiz aşaması",
    retryAnalysis: "Tekrar dene",
    featuredTitle: "Öne çıkan hesaplamalı aday",
    featuredNaturalBasis: "Ticari doğal adaylar; hedef aleldeki ek kesim sayısı, katalog önceliği ve ad sırasıyla karşılaştırıldı.",
    featuredEngineeredBasis: "Ticari uyumsuzluk adayları; değişiklik sayısı, tasarım puanı ve katalog önceliğiyle karşılaştırıldı.",
    featuredCaution: "Bu bir deneysel öneri değildir. Sonuçlar girilen dizi penceresine aittir; gerçek PCR ürünü, primerler ve enzim koşulları laboratuvarda doğrulanmalıdır.",
    featuredSuppliers: "Katalog tedarikçileri",
    featuredFragments: "Beklenen pencere fragmanları",
    featuredAdditionalCuts: "Hedef alelde {count} ek kesim var; jel ayrımı ve küçük fragmanların görünürlüğünü kontrol edin.",
    gelSimulationNote: "In silico dizi penceresi simülasyonu; deneysel jel veya doğrulanmış PCR amplikonu değildir.",
    gelNoResults: "Jel için önce bir analiz yapın.",
    gelUncut: "Kesilmemiş",
    gelSchematicNote: "Bantlar üst zincir uzunluğunu gösterir; çıkıntılı uçlarda eşleşmiş baz sayısı değişir. Göç ve parlaklık şematiktir.",
    downloadGel: "PNG olarak indir",
    gelDownloadFailed: "Jel görseli oluşturulamadı; tekrar deneyin.",
    analyzed: "{id} analiz edildi; {count} enzim tarandı ({source})",
    analysisError: "Analiz sırasında hata oluştu",
    liveDataUnavailable: "NCBI/Ensembl verisi şu anda alınamadı. Servis veya bağlantı geçici olarak kullanılamıyor; lütfen tekrar deneyin.",
    referenceMismatch: "Referans alel ile alınan dizi uyuşmuyor. Analiz tamamlanamadı; veri kaynaklarını kontrol edip tekrar deneyin.",
    variantNotFound: "{id} için kayıt bulunamadı. rsID numarasını kontrol edin.",
    upstreamBusy: "Veri servisi şu anda yoğun veya istek sınırına ulaşıldı. Lütfen biraz sonra tekrar deneyin.",
    noGrch38Match: "{id} için GRCh38 kromozom eşleşmesi bulunamadı",
    singleBaseAllelesMissing: "{id} için analiz edilebilir en az iki alel bulunamadı",
    dbsnpUnsupported: "dbSNP, {id} için güncel destek bildirmiyor ve Ensembl’den analiz edilebilir veri alınamadı.",
    dbsnpWithdrawn: "dbSNP, {id} kaydını geri çekmiş.",
    dbsnpMergeAmbiguous: "dbSNP, {id} kaydını birden fazla rsID ile birleştirmiş. Analiz için güncel bir rsID girin.",
    rebaseError: "REBASE enzim kataloğu alınamadı: {status}",
    rebasePinned: "Doğrulama için REBASE kataloğu sabitlendi.",
    rebasePinnedUnavailable: "Sabit REBASE kataloğu yüklenemedi.",
    rebaseFallback: "REBASE geçici olarak alınamadı; hızlı panelle devam ediliyor.",
    enzymeSourceLocal: "Yerel hızlı panel",
    enzymeSourceRebase: "REBASE EMBOSS, {count} enzim",
    enzymeSourceCached: "REBASE EMBOSS, {count} enzim (önbellek)",
    refreshEnzymes: "Enzim verisini güncelle",
    checkAppUpdate: "Güncellemeleri kontrol et",
    about: "Hakkında",
    aboutEyebrow: "Program",
    aboutTitle: "TrakCut Hakkında",
    aboutVersion: "Sürüm",
    aboutUpdate: "Güncelleme",
    aboutOwner: "Sahip",
    aboutPublisher: "Yayımcı",
    aboutCopyright: "Telif",
    aboutOwnerValue: "Mustafa Yıldız",
    aboutPublisherValue: "YıldızLab",
    aboutCopyrightValue: "© 2026 Mustafa Yıldız ve Metin Budak. MIT Lisansı ile yayımlanmıştır.",
    aboutOk: "Tamam",
    aboutUpdateIdle: "Henüz güncelleme kontrolü yapılmadı.",
    downloadUpdate: "Güncellemeyi indir",
    updatingEnzymes: "REBASE enzim verisi güvenli HTTPS bağlantısıyla güncelleniyor...",
    enzymeUpdateDone: "Enzim verisi güncellendi; {count} enzim hazır.",
    enzymeUpdateError: "Enzim verisi güncellenemedi: {message}",
    enzymeUpdateCooldown: "Ortak güncelleme aralığı dolmadı. Yaklaşık {seconds} sn sonra tekrar deneyin; mevcut katalog korundu.",
    enzymeUpdateSecureFallback: "Güvenli REBASE bağlantısı şu anda kullanılamıyor; mevcut {count} enzimlik katalog korundu.",
    checkingAppUpdate: "Program güncellemesi kontrol ediliyor...",
    appUpdateNotConfigured: "Program güncellemesi için yayın adresi henüz tanımlı değil. Yeni installer yayınlandığında bu kontrol otomatik güncellemeye bağlanabilir.",
    appUpdateCurrent: "TrakCut güncel görünüyor. Sürüm: {version}",
    appUpdateAvailable: "Yeni TrakCut sürümü mevcut: {version}.",
    appUpdateAvailableWithDownload: "Yeni TrakCut sürümü mevcut: {version}. Kurmadan önce indirilen dosyanın SHA-256 değerini doğrulayın: {sha256}",
    appUpdateError: "Program güncellemesi kontrol edilemedi: {message}",
    none: "yok",
    unknown: "bilinmiyor",
    noLocation: "Konum verisi yok",
    noLocationTitle: "Genomik bölge sınıflaması için rsID tabanlı Ensembl konumu gerekir.",
    optionalRegionTimeout: "Ensembl bölge sorgusu zaman aşımına uğradı. Bölge sınıflaması bilinmiyor; tekrar deneyin.",
    regionFetchFailed: "Ensembl bölge sınıflaması geçici olarak alınamadı. Bu durum varyantın bir bölgede bulunmadığı anlamına gelmez; tekrar deneyin.",
    regionUnavailable: "Bölge verisi alınamadı",
    regionUnknown: "Bölge bulunamadı",
    relevantGene: "ilgili gen",
    regionCoding: "Ekzon (CDS)",
    regionExon: "Ekzon",
    regionUtr: "UTR",
    regionIntron: "İntron",
    regionPromoter: "Promotör",
    regionIntergenic: "İntergenik",
    sourceRegion: "Bölge {label}: {detail}",
    sourceNcbi: "NCBI dbSNP analiz alelleri {reference}>{alternate}; NCBI gözlenen {observed}; yerleşim {reference}>{alternates}; ",
    sourceEnsembl: "Ensembl alelleri {alleles}; Ensembl REST canlı, {assembly} {region}, zincir +1{regionSource}",
    sourceEnsemblSequence: "genom dizisi Ensembl REST ({assembly} {region})",
    sourceNcbiSequenceFallback: "genom dizisi NCBI RefSeq yedeğinden ({assembly} {region})",
    codingDetail: "{feature} kodlayan ekzon içinde",
    utrDetail: "{feature} çevrilmeyen bölge içinde",
    exonDetail: "{feature} ekzonu içinde",
    regulatoryPromoterDetail: "{feature} Ensembl regulatory promoter anotasyonu",
    transcriptNote: "; ayrıca {feature} transkript içinde anotasyon var",
    promoterDetail: "{feature} TSS yukarısında {distance} bp{note}",
    intronDetail: "{feature} gen/transkript içinde, ekzon/CDS/UTR dışında",
    geneDistanceDetail: "{feature} genine {distance} bp mesafede",
    nearbyGenePromoterMissing: "Yakın gen/promotör anotasyonu bulunamadı",
    literatureRegionDetail: "Literatürde {notation} olarak geçiyor; Ensembl sınıflaması: {label}{detail}",
    geneNotFound: "Gen bulunamadı",
    geneTitleLiterature: "PubMed/literatür adı: {name}",
    geneTitleCombined: "Ensembl gen: {gene} | PubMed/literatür adı: {name}",
    pubmedUnavailable: "PubMed taranamadı",
    shortNameMissing: "Kısa ad bulunamadı",
    noPubmed: "PubMed kaydı yok",
    localExample: "Yerel örnek veri",
    liveSourceUnavailable: "Canlı NCBI/Ensembl erişilemedi; yerel yedek kullanıldı",
    offlineCatalogUsed: "Yerel doğrulanmış katalog kullanıldı",
    localUserSequence: "Kullanıcı dizisi",
    customSnp: "Özel varyant",
    sequenceContext: "{count} bp lokal pencere",
    alleleSummary: "Dizi {display} | Analiz Ref {reference} / Alt {alternate}",
    frequencyMissing: "NCBI frekansı yok",
    frequencyRare: "NCBI frekansı <{threshold}; düşük/nadir alel",
    frequencySource: "NCBI frekans kaynağı: {source}; {count}/{total}",
    frequencySourceRatio: "NCBI frekans kaynağı: {source}; bildirilen oran; n={total}",
    frequencyCountBasis: "alel sayımı",
    frequencyRatioBasis: "bildirilen oran",
    frequencyCohortNote: "Frekans seçilen çalışmanın örneklemine aittir; tüm toplumların oranı değildir.",
    frequencyOpenNcbi: "NCBI kaydı",
    initialEmpty: "Analiz için SNP dizisi veya rsID girin.",
    noNatural: "Polimorfizmi ayıran doğal kesim bulunamadı. Uyumsuz primer tasarımı sekmesindeki yapay seçenekler değerlendirilebilir.",
    noOneBase: "Ticari 1 baz önerisi bulunamadı.",
    noTwoBase: "Ticari 2 baz önerisi bulunamadı.",
    twoBaseDisabled: "2 baz değişimi taranmadı. Tarama derinliğini En çok 2 baz olarak seçin.",
    single: "Tekil",
    researchRecord: "Araştırma kaydı",
    supplierCountOne: "{count} tedarikçi",
    supplierCountOther: "{count} tedarikçi",
    commercial: "Ticari",
    research: "Araştırma",
    discriminatory: "Ayırt edici",
    extraCut: "Ek kesim",
    type: "Tip",
    position: "Pozisyon",
    windowFragments: "Pencere fragmanları",
    cutSequence: "Kesim sekansı",
    polymorphicMotif: "Polimorfik motif",
    nonSnpExtraCut: "SNP dışı ek kesim",
    extraCutStarts: "Ek kesim başlangıçları: {positions}",
    noExtraCut: "SNP dışında ek kesim yok",
    multiCutWarning: "Dikkat: bu enzim {length} bp pencerede SNP dışı {count} ek noktada da keser ({positions}). Jel paterni temiz ayırt edici olmayabilir.",
    allele: "{allele} aleli",
    snpBase: "SNP bazı",
    gelTitleSelected: "{enzyme} seçimi için sanal jel",
    gelTitleDefault: "Sanal PCR-RFLP jel simülasyonu",
    ladder: "Marker",
    contactEyebrow: "İletişim",
    contactTitle: "Hata bildirimi ve destek",
    contactBody: "Hatalar, veri sorunları veya ek özellik istekleri için iletişime geçebilirsiniz.",
    contactName: "Mustafa Yıldız",
    contactPublisher: "YıldızLab",
    contactAffiliation: "Trakya Üniversitesi Tıp Fakültesi, Biyofizik Anabilim Dalı",
    contactAddress: "22030 AD Merkez/Edirne",
    contactUnavailable: "TrakCut geliştirme ve bakım bilgileri.",
    securityContact: "Güvenlik açığı bildirimi",
    footerVersion: "TrakCut sürümü",
    citationTitle: "Nasıl atıf yapılır?",
    footerRebase: "REBASE katalog tarihi (UTC)",
    footerCleavageRelease: "REBASE kesim verisi sürümü",
    footerEnsembl: "Ensembl’in bildirdiği veri sürümü",
    footerReleaseNote: "Gösterilen Ensembl sürümü, veri alımına yakın zamanda hizmetin bildirdiği sürümdür.",
    footerRebaseCount: "REBASE katalog kaydı",
    sourceDbsnpBuild: "RefSNP son güncelleme derlemesi {build}",
    alleleSource_dbsnp: "Analiz alelleri NCBI dbSNP RefSNP kaydından alındı.",
    alleleSource_dbsnp_merged: "dbSNP, {requested} kaydını {resolved} kaydıyla birleştirmiş. Analizde güncel RefSNP alelleri kullanıldı.",
    alleleSource_ensembl_fallback: "NCBI RefSNP alınamadı. Analizde Ensembl yedek alel kümesi kullanıldı.",
    alleleSource_ensembl_unsupported: "dbSNP bu rsID için güncel destek bildirmiyor. Analizde Ensembl yedek alel kümesi kullanıldı.",
    alleleSource_offline: "Analiz alelleri çevrimdışı TrakCut kaydından alındı.",
    sourceEnsemblVariantRelease: "Ensembl varyant kaydı, bildirilen sürüm {release}",
    sourceEnsemblSequenceRelease: "Ensembl komşu dizisi, bildirilen sürüm {release}",
    sourceRetrievedAt: "Alınma zamanı {date} (UTC)",
    resultsAria: "Analiz sonuçları",
    downloadCsv: "CSV indir",
    copyLink: "rsID bağlantısını kopyala",
    copyLinkAria: "Paylaşılabilir rsID bağlantısı",
    linkCopied: "rsID bağlantısı kopyalandı.",
    linkCopyFallback: "Bağlantıyı aşağıdaki kutudan kopyalayabilirsiniz.",
    csvFailed: "CSV oluşturulamadı. Lütfen tekrar deneyin.",
    showAllNatural: "Tüm katalog eşleşmelerini göster",
    showPrimaryNatural: "Yalnızca filtrelenmiş ticari adaylar",
    naturalCount: "{visible} / {total} enzim grubu",
    noPrimaryNatural: "Varsayılan ticari filtreye uyan doğal aday yok. Keşif amaçlı eşleşmeleri görmek için tümünü gösterin.",
    naturalCutLegend: "Vurgulanan satırlarda varyant bölgesi dışında da kesim beklenir.",
    naturalScopeNote: "Keşif eşleşmeleri kısa motif, modifikasyon bağımlılığı veya tedarik kaydı eksikliği içerebilir. Motif eşleşmesi tek başına kesimi doğrulamaz.",
    mismatchScope: "Sezgisel puan, simüle edilmiş motif değişikliklerini sıralar; primer kalitesi veya deney performansı ölçmez.",
    modificationDependent: "Modifiye DNA gerektirir",
    shortMotif: "Kısa motif",
    noCatalogSupplier: "Katalogda tedarikçi yok",
    candidateDetails: "{enzyme} ayrıntıları",
    batchTitle: "Toplu rsID analizi",
    batchHint: "Boşluk, virgül veya satır sonuyla ayrılmış en çok 10 rsID girin. Mevcut tarama ayarları kullanılır; varyantlar sırayla işlenir.",
    batchInput: "rsID listesi",
    batchRun: "Toplu analizi başlat",
    batchStop: "Bu varyanttan sonra durdur",
    batchDownloadExcluded: "Dışlananları indir",
    batchSummary: "İşlenen: {processed}/{requested} · Referans uyuşmazlığı nedeniyle dışlanan: {excluded} · NCBI yedek dizisi kullanılan: {fallback} (uyuşmazlık sonrası: {recovered}) · Çevrimdışı varyant kaydı: {offline}",
    batchResult: "Sonuç / kaynak",
    batchNatural: "Doğal gruplar",
    batchMismatch: "Baz değişimi grupları",
    batchTopCandidate: "Öne çıkan aday",
    batchInvalid: "Yalnızca rsID veya rakamsal varyant kimlikleri girin.",
    batchLimit: "Bir çalıştırmada en çok {count} benzersiz rsID kullanılabilir.",
    batchProgress: "{done}/{total} — {id} işleniyor…",
    batchStopping: "Mevcut varyant tamamlanınca duracak.",
    batchFinished: "{done}/{total} varyant işlendi.",
    batchStopped: "Durduruldu; {done}/{total} varyant işlendi.",
    batchProviderBusy: "Veri servisi yoğun. Kalan sorgular gönderilmedi; daha sonra tekrar deneyin.",
    batchComplete: "Analiz tamamlandı",
    batchOffline: "Çevrimdışı varyant kaydı kullanıldı",
    urlTrimmed: "URL girdisi maksimum {count} karaktere kısaltıldı.",
  },
  en: {
    pageTitle: "TrakCut | SNP-RFLP Design Platform",
    heroSubtitle: "Restriction-site screening for SNP and indel PCR-RFLP",
    heroDescription:
      "Find natural restriction sites or simulate base changes and fragment profiles from an rsID or a variant sequence. TrakCut does not generate PCR primers.",
    inputLabel: "rsID, number or SNP sequence",
    inputHelpAria: "Input example and IUPAC codes",
    inputPlaceholder: "Enter rs243865, 243865 or an SNP sequence",
    analyze: "Analyze",
    ready: "Ready",
    scanDepth: "Scan depth",
    depthOne: "Up to 1 base",
    depthTwo: "Up to 2 bases",
    flankWindow: "Sequence window",
    customFlankLabel: "Custom flank length (bp)",
    enzymeSet: "Enzyme set",
    allRebase: "REBASE (all)",
    fastPanel: "Fast panel",
    helpHtml:
      "Example: rs1801133 or ACCCCGGGGTCCCTTCGAGCCCAGC[C/G]TCGGGGCGAGCCAAGGGGTGTCCTT<br />Indel example: AACTTTGGACCTCAGCCACAACC[AACT/DEL]GACCACTGTCCCTGAGAGATTATCCAACTGTTCCAGAAGCCTCAAGAATCTGATTC. For deletion, use [AACT/DEL] or [AACT/-]; for insertion, enter the inserted allele sequence directly as [TTA/TTATCTTA] or with INS: as [TTA/INS:TTATCTTA].<br />IUPAC: R=A/G, Y=C/T, W=A/T, S=C/G, M=A/C, K=G/T, N=A/C/G/T.<br />If you need a window larger than 41 bp, enter a value between 41-500 bp below the sequence window.",
    snpSummary: "SNP Summary",
    gene: "Gene",
    region: "Region",
    alleles: "Alleles",
    frequency: "Frequency",
    literature: "Literature",
    context: "Context",
    source: "Source",
    detail: "Details",
    close: "Close",
    open: "Open",
    naturalTab: "Natural RFLP",
    oneBaseTab: "1-base",
    twoBaseTab: "2-base",
    gelTab: "Virtual Gel",
    viewsAria: "Analysis views",
    naturalEyebrow: "Natural Digest",
    naturalTitle: "Allele-specific restriction enzymes",
    mismatchEyebrow: "Simulated mismatch",
    oneBaseTitle: "Commercial 1-base mismatch candidates",
    twoBaseTitle: "Commercial 2-base mismatch candidates",
    naturalGroup: "Natural",
    noChangeNatural: "None (natural RFLP)",
    motifStart: "Motif start {position}",
    baseUnit: "base",
    mismatchOriginalSequence: "Original sequence",
    mismatchMutatedSequence: "Sequence after mismatch",
    introducedMismatch: "Introduced mismatch base",
    engineeredCutMotif: "Engineered cut motif",
    showVirtualGel: "Show virtual gel",
    gelEyebrow: "Electrophoresis",
    gelTitle: "Expected PCR-RFLP gel pattern",
    virtualGel: "Virtual gel",
    thEnzyme: "Enzyme",
    thMotif: "Motif",
    thIsomer: "Isoschizomer",
    thSnpAllele: "SNP allele",
    thSupply: "Supply",
    thMatch: "Match",
    thDetail: "Details",
    thTargetAllele: "Target allele",
    thBaseChange: "Base change",
    thChange: "Change",
    thLocus: "Motif start",
    thDesignScore: "Heuristic score",
    thEngineeredMotif: "Engineered motif",
    emptyInput: "Enter an SNP sequence or rsID.",
    invalidInput:
      "A valid rsID or SNP sequence was not entered; analysis could not be performed. If entering a sequence, mark the polymorphic base as [A/B].",
    maxInput: "A maximum of {count} characters can be entered.",
    maxInputPaste: "A maximum of {count} characters can be entered; pasted text was shortened.",
    analyzing: "Analyzing...",
    loadingVariant: "NCBI / Ensembl: retrieving the variant record...",
    loadingContext: "NCBI / Ensembl: retrieving sequence and region annotations...",
    loadingEnzymes: "Preparing the enzyme catalog...",
    scanningEnzymes: "Scanning {count} enzymes...",
    analysisProgress: "Analysis stage",
    retryAnalysis: "Try again",
    featuredTitle: "Featured computational candidate",
    featuredNaturalBasis: "Commercial natural candidates were compared by extra cuts in the target allele, catalog priority and enzyme name.",
    featuredEngineeredBasis: "Commercial mismatch candidates were compared by change count, design score and catalog priority.",
    featuredCaution: "Not an experimentally validated recommendation. Results describe the input sequence window; the actual PCR product, primers and enzyme conditions require laboratory validation.",
    featuredSuppliers: "Catalog suppliers",
    featuredFragments: "Expected window fragments",
    featuredAdditionalCuts: "There are {count} extra cuts in the target allele; check band separation and small-fragment visibility.",
    gelSimulationNote: "In silico sequence-window simulation; not an experimental gel or a validated PCR amplicon.",
    gelNoResults: "Run an analysis before viewing the gel.",
    gelUncut: "Uncut",
    gelSchematicNote: "Bands show top-strand lengths; overhangs change the number of paired bases. Migration and brightness are schematic.",
    downloadGel: "Download PNG",
    gelDownloadFailed: "The gel image could not be generated; please try again.",
    analyzed: "{id} analyzed; {count} enzymes scanned ({source})",
    analysisError: "An error occurred during analysis",
    liveDataUnavailable: "NCBI/Ensembl data could not be retrieved. The service or connection is temporarily unavailable; please try again.",
    referenceMismatch: "The reference allele does not match the retrieved sequence. The analysis could not be completed; check the data sources and try again.",
    variantNotFound: "No record was found for {id}. Please check the rsID number.",
    upstreamBusy: "The data service is busy or the request limit was reached. Please try again later.",
    noGrch38Match: "No GRCh38 chromosome mapping was found for {id}.",
    singleBaseAllelesMissing: "At least two analyzable alleles were not found for {id}.",
    dbsnpUnsupported: "dbSNP reports no current support for {id}, and usable Ensembl data could not be retrieved.",
    dbsnpWithdrawn: "dbSNP has withdrawn {id}.",
    dbsnpMergeAmbiguous: "dbSNP merged {id} into multiple records. Enter a current rsID to analyze.",
    rebaseError: "REBASE enzyme catalog could not be loaded: {status}",
    rebasePinned: "The REBASE catalog is pinned for validation.",
    rebasePinnedUnavailable: "The pinned REBASE catalog could not be loaded.",
    rebaseFallback: "REBASE could not be loaded temporarily; continuing with the fast panel.",
    enzymeSourceLocal: "Local fast panel",
    enzymeSourceRebase: "REBASE EMBOSS, {count} enzymes",
    enzymeSourceCached: "REBASE EMBOSS, {count} enzymes (cache)",
    refreshEnzymes: "Update enzyme data",
    checkAppUpdate: "Check for updates",
    about: "About",
    aboutEyebrow: "Application",
    aboutTitle: "About TrakCut",
    aboutVersion: "Version",
    aboutUpdate: "Update",
    aboutOwner: "Owner",
    aboutPublisher: "Publisher",
    aboutCopyright: "Copyright",
    aboutOwnerValue: "Mustafa Yildiz",
    aboutPublisherValue: "YıldızLab",
    aboutCopyrightValue: "© 2026 Mustafa Yildiz and Metin Budak. Released under the MIT License.",
    aboutOk: "OK",
    aboutUpdateIdle: "No update check has been run yet.",
    downloadUpdate: "Download update",
    updatingEnzymes: "Updating REBASE enzyme data over a secure HTTPS connection...",
    enzymeUpdateDone: "Enzyme data updated; {count} enzymes are ready.",
    enzymeUpdateError: "Enzyme data could not be updated: {message}",
    enzymeUpdateCooldown: "The shared refresh interval has not elapsed. Try again in about {seconds} s; the existing catalog was retained.",
    enzymeUpdateSecureFallback: "The secure REBASE connection is unavailable; the current {count}-enzyme catalog was retained.",
    checkingAppUpdate: "Checking for app updates...",
    appUpdateNotConfigured: "No app update feed is configured yet. When a new installer feed is published, this control can be connected to automatic updates.",
    appUpdateCurrent: "TrakCut appears to be up to date. Version: {version}",
    appUpdateAvailable: "A new TrakCut version is available: {version}.",
    appUpdateAvailableWithDownload: "A new TrakCut version is available: {version}. Verify the downloaded file's SHA-256 before installing: {sha256}",
    appUpdateError: "App update check failed: {message}",
    none: "none",
    unknown: "unknown",
    noLocation: "No location data",
    noLocationTitle: "An rsID-based Ensembl location is required for genomic region classification.",
    optionalRegionTimeout: "The Ensembl region query timed out. Region classification is unknown; please try again.",
    regionFetchFailed: "Ensembl region classification is temporarily unavailable. This does not mean the variant is outside an annotated region; please try again.",
    regionUnavailable: "Region data unavailable",
    regionUnknown: "Region not found",
    relevantGene: "the relevant gene",
    regionCoding: "Exon (CDS)",
    regionExon: "Exon",
    regionUtr: "UTR",
    regionIntron: "Intron",
    regionPromoter: "Promoter",
    regionIntergenic: "Intergenic",
    sourceRegion: "Region {label}: {detail}",
    sourceNcbi: "NCBI dbSNP analysis alleles {reference}>{alternate}; NCBI observed {observed}; placement {reference}>{alternates}; ",
    sourceEnsembl: "Ensembl alleles {alleles}; Ensembl REST live, {assembly} {region}, strand +1{regionSource}",
    sourceEnsemblSequence: "genomic sequence from Ensembl REST ({assembly} {region})",
    sourceNcbiSequenceFallback: "genomic sequence from NCBI RefSeq fallback ({assembly} {region})",
    codingDetail: "{feature} within coding exon",
    utrDetail: "{feature} within untranslated region",
    exonDetail: "{feature} within exon",
    regulatoryPromoterDetail: "{feature} Ensembl regulatory promoter annotation",
    transcriptNote: "; also annotated within {feature} transcript",
    promoterDetail: "{feature} {distance} bp upstream of TSS{note}",
    intronDetail: "{feature} within gene/transcript, outside exon/CDS/UTR",
    geneDistanceDetail: "{distance} bp from {feature} gene",
    nearbyGenePromoterMissing: "No nearby gene/promoter annotation found",
    literatureRegionDetail: "Reported in the literature as {notation}; Ensembl classification: {label}{detail}",
    geneNotFound: "Gene not found",
    geneTitleLiterature: "PubMed/literature name: {name}",
    geneTitleCombined: "Ensembl gene: {gene} | PubMed/literature name: {name}",
    pubmedUnavailable: "PubMed not scanned",
    shortNameMissing: "Short name not found",
    noPubmed: "No PubMed record",
    localExample: "Local example data",
    liveSourceUnavailable: "Live NCBI/Ensembl unavailable; local fallback used",
    offlineCatalogUsed: "Validated offline catalog used",
    localUserSequence: "User sequence",
    customSnp: "Custom variant",
    sequenceContext: "{count} bp local window",
    alleleSummary: "Sequence {display} | Analysis Ref {reference} / Alt {alternate}",
    frequencyMissing: "No NCBI frequency",
    frequencyRare: "NCBI frequency <{threshold}; low/rare allele",
    frequencySource: "NCBI frequency source: {source}; {count}/{total}",
    frequencySourceRatio: "NCBI frequency source: {source}; reported ratio; n={total}",
    frequencyCountBasis: "allele counts",
    frequencyRatioBasis: "reported ratio",
    frequencyCohortNote: "This frequency describes the selected study cohort, not every population.",
    frequencyOpenNcbi: "NCBI record",
    initialEmpty: "Enter an SNP sequence or rsID for analysis.",
    noNatural: "No natural polymorphism-discriminating digest was found. Artificial options in the mismatch design tabs can be evaluated.",
    noOneBase: "No commercial 1-base candidate was found.",
    noTwoBase: "No commercial 2-base candidate was found.",
    twoBaseDisabled: "Two-base changes were not scanned. Select Up to 2 bases to include them.",
    single: "Single",
    researchRecord: "Research record",
    supplierCountOne: "{count} supplier",
    supplierCountOther: "{count} suppliers",
    commercial: "Commercial",
    research: "Research",
    discriminatory: "Discriminatory",
    extraCut: "Extra cut",
    type: "Type",
    position: "Position",
    windowFragments: "Window fragments",
    cutSequence: "Cut sequence",
    polymorphicMotif: "Polymorphic motif",
    nonSnpExtraCut: "Non-SNP extra cut",
    extraCutStarts: "Extra cut starts: {positions}",
    noExtraCut: "No extra cut outside the SNP",
    multiCutWarning: "Caution: this enzyme also cuts {count} non-SNP site(s) in the {length} bp window ({positions}). The gel pattern may not be cleanly discriminatory.",
    allele: "{allele} allele",
    snpBase: "SNP base",
    gelTitleSelected: "Virtual gel for {enzyme}",
    gelTitleDefault: "Virtual PCR-RFLP gel simulation",
    ladder: "Ladder",
    contactEyebrow: "Contact",
    contactTitle: "Feedback and support",
    contactBody: "For error reports, data issues, or additional feature requests, please get in touch.",
    contactName: "Mustafa Yildiz",
    contactPublisher: "YıldızLab",
    contactAffiliation: "Trakya University Faculty of Medicine, Department of Biophysics",
    contactAddress: "22030 AD Merkez/Edirne, Turkey",
    contactUnavailable: "TrakCut development and maintenance information.",
    securityContact: "Report a security issue",
    footerVersion: "TrakCut version",
    citationTitle: "How to cite",
    footerRebase: "REBASE catalog date (UTC)",
    footerCleavageRelease: "REBASE cleavage data release",
    footerEnsembl: "Ensembl reported data release",
    footerReleaseNote: "The Ensembl release is the one reported by the service around retrieval.",
    footerRebaseCount: "REBASE catalog records",
    sourceDbsnpBuild: "RefSNP last update build {build}",
    alleleSource_dbsnp: "Analysis alleles were taken from the NCBI dbSNP RefSNP record.",
    alleleSource_dbsnp_merged: "dbSNP merged {requested} into {resolved}. The analysis used the current RefSNP alleles.",
    alleleSource_ensembl_fallback: "NCBI RefSNP was unavailable. The analysis used the Ensembl fallback allele set.",
    alleleSource_ensembl_unsupported: "dbSNP reports no current support for this rsID. The analysis used the Ensembl fallback allele set.",
    alleleSource_offline: "Analysis alleles were taken from the offline TrakCut record.",
    sourceEnsemblVariantRelease: "Ensembl variant record, reported release {release}",
    sourceEnsemblSequenceRelease: "Ensembl flanking sequence, reported release {release}",
    sourceRetrievedAt: "Retrieved {date} (UTC)",
    resultsAria: "Analysis results",
    downloadCsv: "Download CSV",
    copyLink: "Copy rsID link",
    copyLinkAria: "Shareable rsID link",
    linkCopied: "rsID link copied.",
    linkCopyFallback: "You can copy the link from the field below.",
    csvFailed: "Could not create the CSV. Please try again.",
    showAllNatural: "Show all catalog matches",
    showPrimaryNatural: "Show only filtered commercial candidates",
    naturalCount: "{visible} / {total} enzyme groups",
    noPrimaryNatural: "No natural candidate matches the default commercial filter. Show all matches to explore catalog hits.",
    naturalCutLegend: "Highlighted rows also cut outside the variant site.",
    naturalScopeNote: "Exploratory rows can include short motifs, modification-dependent enzymes or enzymes without a catalog supplier. Motif matching alone does not establish cleavage.",
    mismatchScope: "The heuristic score ranks simulated cut-site changes, not primer quality or experimental performance.",
    modificationDependent: "Requires modified DNA",
    shortMotif: "Short motif",
    noCatalogSupplier: "No catalog supplier",
    candidateDetails: "{enzyme} details",
    batchTitle: "Batch rsID analysis",
    batchHint: "Enter up to 10 rsIDs separated by spaces, commas or newlines. The current scan settings apply; variants are processed one at a time.",
    batchInput: "rsID list",
    batchRun: "Run batch",
    batchStop: "Stop after current variant",
    batchDownloadExcluded: "Download exclusions",
    batchSummary: "Processed: {processed}/{requested} · Excluded due to reference mismatch: {excluded} · NCBI fallback sequence used: {fallback} (after mismatch: {recovered}) · Offline variant record: {offline}",
    batchResult: "Result / source",
    batchNatural: "Natural groups",
    batchMismatch: "Mismatch groups",
    batchTopCandidate: "Top candidate",
    batchInvalid: "Enter only rsIDs or numeric variant identifiers.",
    batchLimit: "Each run can contain up to {count} unique rsIDs.",
    batchProgress: "{done}/{total} — processing {id}…",
    batchStopping: "Stopping after the current variant.",
    batchFinished: "Processed {done}/{total} variants.",
    batchStopped: "Stopped after {done}/{total} variants.",
    batchProviderBusy: "The data service is busy. Remaining queries were not sent; try again later.",
    batchComplete: "Analysis complete",
    batchOffline: "Used an offline variant record",
    urlTrimmed: "URL input was shortened to {count} characters.",
  },
};

function t(key, replacements = {}) {
  const template = translations[currentLanguage]?.[key] || translations.tr[key] || key;
  return Object.entries(replacements).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    template,
  );
}

const form = document.querySelector("#analysisForm");
const tabs = document.querySelectorAll(".tab");
const snpInput = document.querySelector("#snpInput");
const submitButton = form.querySelector("button[type='submit']");
const submitButtonLabel = submitButton.querySelector(".button-label");
const statusLine = document.querySelector("#statusLine");
const flankSizeInput = document.querySelector("#flankSize");
const flankSizeCustomInput = document.querySelector("#flankSizeCustom");
const flankSizeValue = document.querySelector("#flankSizeValue");
const refreshEnzymesButton = document.querySelector("#refreshEnzymesButton");
const checkAppUpdateButton = document.querySelector("#checkAppUpdateButton");
const aboutDialog = document.querySelector("#aboutDialog");
const aboutCloseButton = document.querySelector("#aboutCloseButton");
const aboutOkButton = document.querySelector("#aboutOkButton");
const aboutCheckUpdateButton = document.querySelector("#aboutCheckUpdateButton");
const aboutVersionValue = document.querySelector("#aboutVersionValue");
const aboutUpdateStatus = document.querySelector("#aboutUpdateStatus");
const aboutDownloadLink = document.querySelector("#aboutDownloadLink");
let submitCompletionTimer;

function applyLanguage() {
  currentLanguage = translations[currentLanguage] ? currentLanguage : "en";
  localStorage.setItem("trakcutLanguage", currentLanguage);
  document.documentElement.lang = currentLanguage;
  document.title = t("pageTitle");

  setText(".hero-subtitle", t("heroSubtitle"));
  const heroDescription = document.querySelector(".hero-copy p:last-child");
  if (heroDescription) heroDescription.textContent = t("heroDescription");
  setText("label[for='snpInput']", t("inputLabel"));
  const inputHelpToggle = document.querySelector("#inputHelpToggle");
  if (inputHelpToggle) inputHelpToggle.setAttribute("aria-label", t("inputHelpAria"));
  if (snpInput) snpInput.placeholder = t("inputPlaceholder");
  setText(".button-label", t("analyze"));
  setText("#retryAnalysisButton", t("retryAnalysis"));
  setText("#downloadGelButton", t("downloadGel"));
  setText("#gelSimulationNote", `${t("gelSimulationNote")} ${t("gelSchematicNote")}`);
  document.querySelector("#featuredCandidate")?.setAttribute("aria-label", t("featuredTitle"));
  document.querySelector("#analysisProgress")?.setAttribute("aria-label", t("analysisProgress"));
  if (refreshEnzymesButton) {
    refreshEnzymesButton.title = t("refreshEnzymes");
    refreshEnzymesButton.setAttribute("aria-label", t("refreshEnzymes"));
  }
  setText("#checkAppUpdateButton", t("checkAppUpdate"));
  setText("#aboutEyebrow", t("aboutEyebrow"));
  setText("#aboutTitle", t("aboutTitle"));
  setText("#aboutVersionLabel", t("aboutVersion"));
  setText("#aboutUpdateLabel", t("aboutUpdate"));
  setText("#aboutOwnerLabel", t("aboutOwner"));
  setText("#aboutOwnerValue", t("aboutOwnerValue") || TRAKCUT_OWNER.owner);
  setText("#aboutPublisherLabel", t("aboutPublisher"));
  setText("#aboutPublisherValue", t("aboutPublisherValue") || TRAKCUT_OWNER.publisher);
  setText("#aboutCopyrightLabel", t("aboutCopyright"));
  setText("#aboutCopyrightValue", t("aboutCopyrightValue") || TRAKCUT_OWNER.copyright);
  setText("#aboutCheckUpdateButton", t("checkAppUpdate"));
  setText("#aboutDownloadLink", t("downloadUpdate"));
  setText("#aboutOkButton", t("aboutOk"));
  setText("#contactEyebrow", t("contactEyebrow"));
  setText("#contactTitle", t("contactTitle"));
  setText("#contactBody", t("contactBody"));
  setText("#contactName", t("contactName"));
  setText("#contactPublisher", t("contactPublisher"));
  setText("#contactAffiliation", t("contactAffiliation"));
  setText("#contactAddress", t("contactAddress"));
  document.querySelectorAll("[data-i18n]").forEach((node) => { node.textContent = t(node.dataset.i18n); });
  document.querySelector("#analysisResults")?.setAttribute("aria-label", t("resultsAria"));
  document.querySelector("#shareLinkField")?.setAttribute("aria-label", t("copyLinkAria"));
  document.querySelector(".batch-table")?.setAttribute("aria-label", t("batchTitle"));
  renderSiteData();
  renderBatch();
  if (aboutUpdateStatus && aboutUpdateStatus.textContent.trim() === "-") {
    aboutUpdateStatus.textContent = t("aboutUpdateIdle");
  }
  if (aboutCloseButton) aboutCloseButton.setAttribute("aria-label", t("close"));
  setLabelTextForControl("scanDepth", t("scanDepth"));
  setSelectOptionText("#scanDepth", "1", t("depthOne"));
  setSelectOptionText("#scanDepth", "2", t("depthTwo"));
  setText("#enzymeSetLabelText", t("enzymeSet"));
  flankSizeCustomInput?.setAttribute("aria-label", t("customFlankLabel"));
  setSelectOptionText("#enzymeSet", "all", t("allRebase"));
  setSelectOptionText("#enzymeSet", "common", t("fastPanel"));
  const inputHelpDetail = document.querySelector("#inputHelpDetail");
  if (inputHelpDetail) inputHelpDetail.innerHTML = t("helpHtml");
  setText(".snp-card .eyebrow", t("snpSummary"));
  setTextForMeta("geneName", t("gene"));
  setTextForMeta("regionName", t("region"));
  setTextForMeta("alleles", t("alleles"));
  setTextForMeta("frequencyMeta", t("frequency"));
  setTextForMeta("literatureName", t("literature"));
  setTextForMeta("contextLength", t("context"));
  setTextForMeta(null, t("source"), "#sourceToggle");
  setText("#sourceToggle", document.querySelector("#sourceDetail")?.hidden === false ? t("close") : t("detail"));

  const tabsNode = document.querySelector(".tabs");
  if (tabsNode) tabsNode.setAttribute("aria-label", t("viewsAria"));
  setText("[data-tab='natural']", t("naturalTab"));
  setText("[data-tab='oneBase']", t("oneBaseTab"));
  setText("[data-tab='twoBase']", t("twoBaseTab"));
  setText("[data-tab='gel']", t("gelTab"));
  setPanelHead("#naturalPanel", t("naturalEyebrow"), t("naturalTitle"));
  setPanelHead("#oneBasePanel", t("mismatchEyebrow"), t("oneBaseTitle"));
  setPanelHead("#twoBasePanel", t("mismatchEyebrow"), t("twoBaseTitle"));
  setPanelHead("#gelPanel", t("gelEyebrow"), t("gelTitle"));
  const gelCanvas = document.querySelector("#gelCanvas");
  if (gelCanvas) gelCanvas.setAttribute("aria-label", t("virtualGel"));
  setTableHeaders("#naturalPanel", [
    t("thEnzyme"),
    t("thMotif"),
    t("thIsomer"),
    t("thSnpAllele"),
    t("thSupply"),
    t("thMatch"),
    t("thDetail"),
  ]);
  setTableHeaders("#oneBasePanel", designTableHeaders());
  setTableHeaders("#twoBasePanel", designTableHeaders());

  updateFlankSizeLabel();
  document.querySelectorAll("[data-language]").forEach((button) => {
    button.classList.toggle("active", button.dataset.language === currentLanguage);
    button.setAttribute("aria-pressed", String(button.dataset.language === currentLanguage));
  });

  if (currentState) {
    renderSnp(currentState.snp);
    renderNatural(currentState.natural);
    renderEngineered(currentState.prioritized);
    drawGel(currentState);
    renderFeaturedCandidate(currentState);
  } else {
    resetAnalysisView();
    if (analysisStatus.tone === "loading") renderLoadingResults();
  }
  renderAnalysisStatus();
}

function setText(selector, text) {
  const element = document.querySelector(selector);
  if (element) element.textContent = text;
}

function setLabelTextForControl(controlId, text) {
  const label = document.querySelector(`label:has(#${controlId})`);
  if (!label) {
    return;
  }

  const textNode = [...label.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
  if (textNode) {
    textNode.textContent = `${text}\n              `;
  }
}

function setTextForMeta(ddId, label, fallbackSelector = null) {
  const dd = ddId ? document.querySelector(`#${ddId}`) : document.querySelector(fallbackSelector);
  const row = dd?.closest(".meta-list > div");
  const dt = row?.querySelector("dt");
  if (dt) dt.textContent = label;
}

function setPanelHead(panelSelector, eyebrow, title) {
  const panel = document.querySelector(panelSelector);
  if (!panel) return;
  const head = panel.querySelector(".section-head");
  const eyebrowNode = head?.querySelector(".eyebrow");
  const titleNode = head?.querySelector("h2");
  if (eyebrowNode) eyebrowNode.textContent = eyebrow;
  if (titleNode) titleNode.textContent = title;
}

function setTableHeaders(panelSelector, headers) {
  const headerNodes = document.querySelectorAll(`${panelSelector} th`);
  headers.forEach((header, index) => {
    if (headerNodes[index]) headerNodes[index].textContent = header;
  });
}

function setSelectOptionText(selector, value, text) {
  const option = document.querySelector(`${selector} option[value='${value}']`);
  if (option) option.textContent = text;
}

function designTableHeaders() {
  return [
    t("thEnzyme"),
    t("thIsomer"),
    t("thTargetAllele"),
    t("thBaseChange"),
    t("thChange"),
    t("thLocus"),
    t("thDesignScore"),
    t("thSupply"),
    t("thEngineeredMotif"),
      t("thDetail"),
  ];
}

document.querySelectorAll("[data-language]").forEach((button) => {
  button.addEventListener("click", () => {
    currentLanguage = button.dataset.language || "tr";
    applyLanguage();
  });
});

document.querySelector("#retryAnalysisButton")?.addEventListener("click", () => {
  if (typeof form.requestSubmit === "function") form.requestSubmit();
  else runAnalysis({ scrollToResults: true });
});

document.querySelector("#showAllNatural")?.addEventListener("click", () => {
  if (!currentState) return;
  showAllNaturalCandidates = !showAllNaturalCandidates;
  if (!showAllNaturalCandidates && selectedDesign?.type === "natural" && !isPrimaryCandidate(selectedDesign)) {
    selectedDesign = null;
    drawGel(currentState);
  }
  setText("#exportStatus", "");
  renderNatural(currentState.natural);
  renderResultActions();
});
document.querySelector("#downloadResults")?.addEventListener("click", downloadAnalysisCsv);
document.querySelector("#copyResultLink")?.addEventListener("click", copyResultLink);
document.querySelector("#batchForm")?.addEventListener("submit", (event) => {
  event.preventDefault();
  void runBatchAnalysis();
});
document.querySelector("#stopBatch")?.addEventListener("click", () => {
  if (!batchRunning) return;
  batchStopRequested = true;
  setBatchStatus("batchStopping");
});
document.querySelector("#downloadBatch")?.addEventListener("click", downloadBatchCsv);
document.querySelector("#downloadBatchExcluded")?.addEventListener("click", downloadBatchExcludedCsv);

document.querySelector("#featuredCandidate")?.addEventListener("click", (event) => {
  if (!event.target.closest("[data-preview-candidate]") || !currentState) return;
  selectedDesign = chooseFeaturedDesign(currentState);
  drawGel(currentState);
  document.querySelector("[data-tab='gel']")?.click();
});

document.querySelector("#downloadGelButton")?.addEventListener("click", downloadGel);

async function downloadGel() {
  const state = currentState;
  if (!state) return;
  try {
    if (document.fonts) await document.fonts.ready;
    if (state !== currentState) return;
    const design = selectedDesign || chooseFeaturedDesign(state);
    const exportLanguage = currentLanguage;
    drawGel(state);
    const canvas = document.querySelector("#gelCanvas");
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("PNG encoding failed");
    if (state !== currentState) return;
    const name = `TrakCut-${state.snp.id}-${design?.enzyme || "uncut"}-${exportLanguage}`.replace(/[^a-z0-9_-]/gi, "-");
    const link = document.createElement("a");
    const objectUrl = URL.createObjectURL(blob);
    link.href = objectUrl;
    link.download = `${name}.png`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  } catch (error) {
    console.error(error);
    setStatus(t("gelDownloadFailed"), "error");
  }
}

flankSizeInput?.addEventListener("input", () => {
  if (flankSizeCustomInput) {
    flankSizeCustomInput.value = "";
  }
  updateFlankSizeLabel();
});

flankSizeCustomInput?.addEventListener("input", () => {
  updateFlankSizeLabel();
});

snpInput?.addEventListener("paste", (event) => {
  const pasted = event.clipboardData?.getData("text") || "";
  const normalizedPaste = normalizeSnpInputPaste(pasted);
  const selectedLength = snpInput.selectionEnd - snpInput.selectionStart;
  event.preventDefault();
  const allowedLength = Math.max(0, MAX_SNP_INPUT_LENGTH - (snpInput.value.length - selectedLength));
  const replacement = normalizedPaste.slice(0, allowedLength);
  const start = snpInput.selectionStart;
  const end = snpInput.selectionEnd;
  snpInput.setRangeText(replacement, start, end, "end");
  resizeSnpInput();
  if (normalizedPaste.length > allowedLength) {
    setStatus(t("maxInputPaste", { count: MAX_SNP_INPUT_LENGTH }));
  }
});

snpInput?.addEventListener("input", () => {
  if (snpInput.value.length <= MAX_SNP_INPUT_LENGTH) {
    resizeSnpInput();
    return;
  }
  snpInput.value = snpInput.value.slice(0, MAX_SNP_INPUT_LENGTH);
  resizeSnpInput();
  setStatus(t("maxInput", { count: MAX_SNP_INPUT_LENGTH }));
});

snpInput?.addEventListener("keydown", (event) => {
  if (event.key !== "Enter" || event.isComposing) {
    return;
  }

  event.preventDefault();
  if (typeof form.requestSubmit === "function") {
    form.requestSubmit();
  } else {
    submitButton.click();
  }
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (batchRunning) return;
  const input = normalizeSnpInput(snpInput.value);
  snpInput.value = input;
  resizeSnpInput();
  setVariantInLocation(input);
  void runAnalysis({ scrollToResults: true });
});

tabs.forEach((tab, index) => {
  tab.addEventListener("click", () => {
    tabs.forEach((item) => {
      item.classList.toggle("active", item === tab);
      item.setAttribute("aria-selected", String(item === tab));
      item.tabIndex = item === tab ? 0 : -1;
    });
    document.querySelector(".tab-panel.active").classList.remove("active");
    document.querySelector(`#${tab.dataset.tab}Panel`).classList.add("active");
    if (tab.dataset.tab === "gel" && currentState) {
      drawGel(currentState);
    }
  });
  tab.addEventListener("keydown", (event) => {
    const next = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (!Number.isInteger(next)) return;
    event.preventDefault();
    tabs[next].focus();
    tabs[next].click();
  });
});

document.querySelector("#sourceToggle")?.addEventListener("click", () => {
  const detail = document.querySelector("#sourceDetail");
  const button = document.querySelector("#sourceToggle");
  if (!detail || !button) {
    return;
  }
  const isOpening = detail.hidden;
  detail.hidden = !isOpening;
  button.textContent = isOpening ? t("close") : t("detail");
  button.setAttribute("aria-expanded", String(isOpening));
});

refreshEnzymesButton?.addEventListener("click", refreshEnzymeCatalogFromServer);
checkAppUpdateButton?.addEventListener("click", checkAppUpdate);
window.addEventListener("trakcut-open-about", openAboutDialog);
aboutCloseButton?.addEventListener("click", closeAboutDialog);
aboutOkButton?.addEventListener("click", closeAboutDialog);
aboutCheckUpdateButton?.addEventListener("click", checkAppUpdate);
aboutDialog?.addEventListener("click", (event) => {
  if (event.target === aboutDialog) {
    closeAboutDialog();
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && aboutDialog && !aboutDialog.hidden) {
    closeAboutDialog();
  }
});

document.querySelector("#inputHelpToggle")?.addEventListener("click", () => {
  const detail = document.querySelector("#inputHelpDetail");
  const button = document.querySelector("#inputHelpToggle");
  if (!detail || !button) {
    return;
  }
  const isOpening = detail.hidden;
  detail.hidden = !isOpening;
  button.textContent = "?";
  button.setAttribute("aria-expanded", String(isOpening));
});

async function runAnalysis({ scrollToResults = false } = {}) {
  if (batchRunning) return;
  const requestId = ++analysisRequestId;
  resetAnalysisView();
  setAnalysisBusy(false);
  if (submitCompletionTimer) window.clearTimeout(submitCompletionTimer);
  submitButton.classList.remove("is-complete");
  const input = normalizeSnpInput(snpInput.value);
  if (snpInput.value !== input) {
    snpInput.value = input;
    resizeSnpInput();
  }
  if (!input) {
    setAnalysisStatus("emptyInput", {}, "error");
    snpInput.focus();
    return;
  }
  if (input.length > MAX_SNP_INPUT_LENGTH) {
    setAnalysisStatus("maxInput", { count: MAX_SNP_INPUT_LENGTH }, "error");
    snpInput.focus();
    return;
  }
  if (!isValidSnpInput(input)) {
    setAnalysisStatus("invalidInput", {}, "error");
    snpInput.focus();
    return;
  }

  const maxChanges = Number(document.querySelector("#scanDepth")?.value || 2);
  const enzymeSet = document.querySelector("#enzymeSet").value;
  const flankSize = getSelectedFlankSize();

  setAnalysisBusy(true);
  setAnalysisStatus("analyzing", {}, "loading");

  try {
    const onProgress = (key, stage) => {
      if (requestId === analysisRequestId) setAnalysisStatus(key, {}, "loading", stage);
    };
    const snp = await parseSnpInput(input, flankSize, onProgress);
    if (requestId !== analysisRequestId) return;
    onProgress("loadingEnzymes", 3);
    await ensureEnzymeCatalog(enzymeSet);
    if (requestId !== analysisRequestId) return;
    const activeEnzymes = withIsomerMetadata(enzymes.filter((enzyme) => enzymeSet === "all" || enzyme.set === "common"));
    const catalog = catalogProvenance(enzymeSet);
    setAnalysisStatus("scanningEnzymes", { count: activeEnzymes.length }, "loading", 4);
    // Give the browser a paint opportunity before the synchronous motif scan.
    if (window.requestAnimationFrame) {
      await new Promise((resolve) => window.requestAnimationFrame(() => window.setTimeout(resolve, 0)));
      if (requestId !== analysisRequestId) return;
    }
    const natural = findNaturalRflp(snp, activeEnzymes);
    const engineered = findEngineeredCuts(snp, activeEnzymes, maxChanges);
    const prioritized = buildPrioritizedDesigns(natural, engineered, maxChanges, activeEnzymes);

    currentState = { snp, queryId: input, natural, engineered, prioritized, activeEnzymes, catalog, flankSize, maxChanges, enzymeCount: activeEnzymes.length };
    renderSnp(snp);
    renderNatural(natural);
    renderEngineered(prioritized);
    drawGel(currentState);
    renderFeaturedCandidate(currentState);
    renderResultActions();
    renderSiteData();
    setAnalysisStatus("analyzed", {}, "success");
    submitButton.classList.add("is-complete");
    submitCompletionTimer = window.setTimeout(() => {
      submitButton.classList.remove("is-complete");
      submitCompletionTimer = undefined;
    }, 1400);
    if (scrollToResults && window.matchMedia?.("(max-width: 640px)").matches) {
      const results = document.querySelector("#analysisResults");
      results?.focus({ preventScroll: true });
      results?.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  } catch (error) {
    if (requestId !== analysisRequestId) return;
    console.error(error);
    resetAnalysisView();
    setAnalysisStatus(analysisErrorKey(error), { id: input }, "error");
  } finally {
    if (requestId === analysisRequestId) {
      setAnalysisBusy(false);
      if (submitButtonLabel) submitButtonLabel.textContent = t("analyze");
    }
  }
}

function setAnalysisBusy(busy) {
  submitButton.disabled = busy;
  const batchButton = document.querySelector("#runBatch");
  if (batchButton) batchButton.disabled = busy || batchRunning;
  submitButton.classList.toggle("is-loading", busy);
  document.querySelector("#analysisWorkspace")?.setAttribute("aria-busy", String(busy));
  if (busy) renderLoadingResults();
}

function renderLoadingResults() {
  for (const [selector, columns] of [["#naturalResults", 7], ["#oneBaseDesignResults", 10], ["#twoBaseDesignResults", 10]]) {
    const body = document.querySelector(selector);
    if (body) body.innerHTML = Array.from({ length: 3 }, () => `<tr class="loading-row" aria-hidden="true"><td colspan="${columns}"><span class="skeleton-bar"></span></td></tr>`).join("");
  }
}

function setAnalysisStatus(key, params = {}, tone = "", stage = 1) {
  analysisStatus = { key, params, tone, stage };
  renderAnalysisStatus();
}

function renderAnalysisStatus() {
  const { key, params, tone } = analysisStatus;
  const values = key === "analyzed" && currentState
    ? { id: variantDisplayId(currentState.snp), count: currentState.enzymeCount, source: enzymeSourceText(currentState.catalog) }
    : params;
  setStatus(t(key, values), tone);
  snpInput.setAttribute("aria-invalid", String(tone === "error"));
  resizeSnpInput();
  const retryable = tone === "error" && ["liveDataUnavailable", "upstreamBusy", "referenceMismatch"].includes(key);
  statusLine.classList.toggle("status-not-found", tone === "error" && key === "variantNotFound");
  statusLine.classList.toggle("status-retryable", retryable);
  const retry = document.querySelector("#retryAnalysisButton");
  if (retry) retry.hidden = !retryable;
  const progress = document.querySelector("#analysisProgress");
  if (progress) {
    progress.hidden = tone !== "loading";
    progress.value = analysisStatus.stage || 1;
  }
}

function analysisError(code) {
  return Object.assign(new Error(code), { code });
}

function analysisErrorKey(error) {
  if (error?.code === "VARIANT_NOT_FOUND") return "variantNotFound";
  if (error?.code === "DBSNP_UNSUPPORTED") return "dbsnpUnsupported";
  if (error?.code === "DBSNP_WITHDRAWN") return "dbsnpWithdrawn";
  if (error?.code === "DBSNP_MERGE_AMBIGUOUS") return "dbsnpMergeAmbiguous";
  if (["UPSTREAM_BUSY", "RATE_LIMITED"].includes(error?.code)) return "upstreamBusy";
  if (error?.code === "NO_GRCH38_MATCH") return "noGrch38Match";
  if (error?.code === "REFERENCE_MISMATCH") return "referenceMismatch";
  if (error?.code === "ALLELES_UNAVAILABLE") return "singleBaseAllelesMissing";
  if (error?.code === "INVALID_INPUT") return "invalidInput";
  if (error?.code === "REBASE_PINNED_UNAVAILABLE") return "rebasePinnedUnavailable";
  return "liveDataUnavailable";
}

function getSelectedFlankSize() {
  const custom = Number(flankSizeCustomInput?.value || "");
  if (Number.isFinite(custom) && custom >= MIN_CUSTOM_FLANK_SIZE) {
    return Math.min(MAX_CUSTOM_FLANK_SIZE, Math.max(MIN_CUSTOM_FLANK_SIZE, Math.round(custom)));
  }

  const selected = Number(flankSizeInput?.value || DEFAULT_FLANK_SIZE);
  if (!Number.isFinite(selected)) {
    return DEFAULT_FLANK_SIZE;
  }
  return Math.min(MAX_FLANK_SIZE, Math.max(MIN_FLANK_SIZE, Math.round(selected)));
}

function updateFlankSizeLabel() {
  if (!flankSizeValue) {
    return;
  }
  const labelNode = [...(flankSizeValue.closest("span")?.childNodes || [])].find((node) => node.nodeType === Node.TEXT_NODE);
  if (labelNode) {
    labelNode.textContent = `${t("flankWindow")} `;
  }
  flankSizeValue.textContent = `±${getSelectedFlankSize()} bp`;
}

function isValidSnpInput(input) {
  const value = normalizeSnpInput(input);
  if (!value || value.length > MAX_SNP_INPUT_LENGTH) {
    return false;
  }
  if (/^rs\d{1,12}$/i.test(value)) {
    return true;
  }
  const match = value.toUpperCase().match(/^([ACGT]+)\[([A-Z:()=-]+(?:\/[A-Z:()=-]+){1,5})\]([ACGT]+)$/);
  return Boolean(match && parseAlleles(match[2]).length >= 2);
}

function normalizeSnpInput(input) {
  const value = String(input || "").trim();
  if (/^\d{1,12}$/.test(value)) {
    return `rs${value}`;
  }
  return /^rs\d{1,12}$/i.test(value) ? value.toLowerCase() : value;
}

function normalizeSnpInputPaste(text) {
  const trimmed = text.trim();
  if (/^(?:rs)?\d{1,12}$/i.test(trimmed)) {
    return normalizeSnpInput(trimmed);
  }

  return text
    .replace(/\r/g, "\n")
    .split("\n")
    .filter((line) => !line.trim().startsWith(">"))
    .join("")
    .replace(/\s+/g, "")
    .toUpperCase();
}

function resizeSnpInput() {
  if (!snpInput || snpInput.tagName !== "TEXTAREA") {
    return;
  }
  const shouldGrow = snpInput.value.length <= SNP_INPUT_AUTOGROW_CHAR_LIMIT;
  snpInput.style.height = "44px";
  const maxAutoHeight = shouldGrow ? 180 : 96;
  const borderHeight = snpInput.offsetHeight - snpInput.clientHeight;
  const nextHeight = Math.min(maxAutoHeight, Math.max(44, snpInput.scrollHeight + borderHeight));
  snpInput.style.height = `${nextHeight}px`;
  snpInput.style.overflowY = snpInput.scrollHeight > snpInput.clientHeight ? "auto" : "hidden";
}

async function ensureEnzymeCatalog(enzymeSet) {
  await siteDataReady;
  if (siteData.rebasePinned || enzymeCatalogPinned) {
    try {
      enzymeCatalogPromise ??= loadEnzymeCatalog();
      await enzymeCatalogPromise;
      if (!enzymeCatalogPinned) throw new Error("Expected pinned REBASE catalog");
    } catch {
      enzymeCatalogPromise = null;
      throw analysisError("REBASE_PINNED_UNAVAILABLE");
    }
    return;
  }

  if (enzymeSet !== "all" || enzymeCatalogState !== "local") {
    return;
  }

  if (restoreEnzymeCatalogFromStorage()) {
    refreshEnzymeCatalogInBackground();
    return;
  }

  if (!enzymeCatalogPromise) {
    enzymeCatalogPromise = loadEnzymeCatalog();
  }

  try {
    await enzymeCatalogPromise;
  } catch (error) {
    enzymeCatalogPromise = null;
  }
}

async function loadEnzymeCatalog() {
  const revision = enzymeCatalogRevision;
  const response = await fetch("/api/rebase/enzymes", { cache: "no-store" });
  if (!response.ok) {
    throw new Error(t("rebaseError", { status: response.status }));
  }
  const data = await response.json();
  if (revision !== enzymeCatalogRevision) return;
  applyEnzymeCatalog(data, "rebase");
  saveEnzymeCatalogToStorage(data);
}

function applyEnzymeCatalog(data, state) {
  if (data.schemaVersion !== 2 || !Array.isArray(data.enzymes) || !data.enzymes.length ||
      data.enzymes.some((enzyme) => !Array.isArray(enzyme.cutPairs) ||
        (enzyme.cleavageAvailable !== false && enzyme.cutPairs.length !== enzyme.cuts / 2))) {
    throw new Error("Incompatible enzyme catalog");
  }
  const commonByName = new Map(starterEnzymes.map((enzyme) => [enzyme.name, enzyme]));
  enzymes = data.enzymes.map((enzyme) => ({
    ...enzyme,
    set: commonByName.has(enzyme.name) ? "common" : "rebase",
  }));
  enzymeCatalogState = state;
  enzymeCatalogCount = data.count || enzymes.length;
  enzymeCatalogSource = typeof data.source === "string" ? data.source : "REBASE/EMBOSS";
  const time = Date.parse(data.refreshedAt);
  enzymeCatalogDate = Number.isFinite(time) ? new Date(time).toISOString() : "";
  enzymeCatalogSha256 = /^[a-f0-9]{64}$/.test(data.sha256 || "") ? data.sha256 : "";
  enzymeCleavageSource = data.cleavageSource || null;
  enzymeCatalogPinned = data.pinned === true;
  renderSiteData();
}

function restoreEnzymeCatalogFromStorage() {
  try {
    const cached = JSON.parse(localStorage.getItem(ENZYME_STORAGE_KEY) || "null");
    if (!cached?.enzymes?.length || cached.pinned) {
      return false;
    }
    applyEnzymeCatalog(cached, "rebase-cache");
    return true;
  } catch {
    return false;
  }
}

async function refreshEnzymeCatalogFromServer() {
  if (!refreshEnzymesButton) {
    return;
  }
  refreshEnzymesButton.disabled = true;
  setStatus(t("updatingEnzymes"));
  try {
    const response = await fetch("/api/rebase/refresh", {
      method: "POST",
      cache: "no-store",
      headers: { "X-TrakCut-Refresh": "1" },
    });
    const data = await response.json();
    if (response.status === 409 && data.code === "REBASE_PINNED") {
      siteData.rebasePinned = true;
      setStatus(t("rebasePinned"));
      return;
    }
    if (response.status === 429) {
      const seconds = Number(response.headers.get("Retry-After"));
      setStatus(t("enzymeUpdateCooldown", { seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : 600 }), "error");
      return;
    }
    if (response.status === 503 && data.reason === "unavailable") {
      if (Array.isArray(data.enzymes) && data.enzymes.length && enzymeCatalogState === "local") {
        applyEnzymeCatalog(data, "rebase");
        saveEnzymeCatalogToStorage(data);
      }
      setStatus(t("enzymeUpdateSecureFallback", { count: enzymeCatalogCount }), "error");
      return;
    }
    if (!response.ok || !data.updated) throw new Error(String(response.status));
    if (!Array.isArray(data.enzymes) || !data.enzymes.length) {
      throw new Error("empty catalog");
    }
    enzymeCatalogRevision += 1;
    applyEnzymeCatalog(data, "rebase");
    saveEnzymeCatalogToStorage(data);
    enzymeCatalogPromise = null;
    setStatus(t("enzymeUpdateDone", { count: enzymeCatalogCount }));
  } catch (error) {
    setStatus(t("enzymeUpdateError", { message: error.message || error }), "error");
  } finally {
    refreshEnzymesButton.disabled = siteData.rebasePinned || enzymeCatalogPinned;
  }
}

async function checkAppUpdate() {
  setUpdateButtonsDisabled(true);
  setStatus(t("checkingAppUpdate"));
  if (aboutUpdateStatus) {
    aboutUpdateStatus.textContent = t("checkingAppUpdate");
  }
  try {
    const data = await fetchAppUpdateInfo();
    const message = appUpdateMessage(data);
    setStatus(message);
    renderAppUpdateInfo(data, message);
  } catch (error) {
    const message = t("appUpdateError", { message: error.message || error });
    setStatus(message, "error");
    if (aboutUpdateStatus) {
      aboutUpdateStatus.textContent = message;
    }
    updateDownloadLink();
  } finally {
    setUpdateButtonsDisabled(false);
  }
}

async function openAboutDialog() {
  if (!aboutDialog) {
    return;
  }
  aboutDialog.hidden = false;
  if (aboutUpdateStatus && aboutUpdateStatus.textContent.trim() === "-") {
    aboutUpdateStatus.textContent = t("aboutUpdateIdle");
  }
  try {
    const data = await fetchAppUpdateInfo();
    renderAppUpdateInfo(data, aboutUpdateStatus?.textContent || t("aboutUpdateIdle"));
  } catch {
    if (aboutVersionValue) {
      aboutVersionValue.textContent = "?";
    }
    updateDownloadLink();
  }
  aboutCheckUpdateButton?.focus();
}

function closeAboutDialog() {
  if (aboutDialog) {
    aboutDialog.hidden = true;
  }
}

async function fetchAppUpdateInfo() {
  const response = await fetch("/api/app/update-check", { cache: "no-store" });
  if (!response.ok) {
    throw new Error(response.status);
  }
  return response.json();
}

function renderAppUpdateInfo(data, message) {
  if (aboutVersionValue) {
    aboutVersionValue.textContent = data.currentVersion || "?";
  }
  if (aboutUpdateStatus) {
    aboutUpdateStatus.textContent = message;
  }
  updateDownloadLink(data);
}

function appUpdateMessage(data) {
  if (!data.configured) {
    return t("appUpdateNotConfigured");
  }
  if (data.updateAvailable) {
    if (data.downloadUrl && /^[a-f0-9]{64}$/i.test(String(data.sha256 || ""))) {
      return t("appUpdateAvailableWithDownload", { version: data.latestVersion || "?", sha256: String(data.sha256).toLowerCase() });
    }
    return t("appUpdateAvailable", { version: data.latestVersion || "?" });
  }
  return t("appUpdateCurrent", { version: data.currentVersion || "?" });
}

function updateDownloadLink(data = {}) {
  if (!aboutDownloadLink) {
    return;
  }
  const hasDownload = Boolean(data.updateAvailable &&
    data.downloadUrl &&
    /^[a-f0-9]{64}$/i.test(String(data.sha256 || "")) &&
    isSafeDownloadUrl(data.downloadUrl, data.latestVersion));
  aboutDownloadLink.hidden = !hasDownload;
  aboutDownloadLink.textContent = t("downloadUpdate");
  if (hasDownload) {
    aboutDownloadLink.href = data.downloadUrl;
  } else {
    aboutDownloadLink.removeAttribute("href");
  }
}

function isSafeDownloadUrl(value, version) {
  try {
    const safeVersion = String(version || "");
    if (!/^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(safeVersion)) return false;
    const parsed = new URL(value);
    const segments = decodeURIComponent(parsed.pathname).split("/");
    return parsed.protocol === "https:" &&
      parsed.hostname === "github.com" &&
      !parsed.username &&
      !parsed.password &&
      !parsed.port &&
      !parsed.search &&
      !parsed.hash &&
      segments.length === 7 &&
      segments[1]?.toLowerCase() === "yildizmustafa58" &&
      segments[2]?.toLowerCase() === "trakcut" &&
      segments[3] === "releases" &&
      segments[4] === "download" &&
      segments[5] === `v${safeVersion}` &&
      segments[6] === `TrakCut-Setup-${safeVersion}.exe` &&
      segments.every((segment) => segment !== "." && segment !== ".." && !segment.includes("\\"));
  } catch {
    return false;
  }
}

function setUpdateButtonsDisabled(disabled) {
  if (checkAppUpdateButton) checkAppUpdateButton.disabled = disabled;
  if (aboutCheckUpdateButton) aboutCheckUpdateButton.disabled = disabled;
}

function saveEnzymeCatalogToStorage(data) {
  try {
    localStorage.setItem(
      ENZYME_STORAGE_KEY,
      JSON.stringify({
        savedAt: new Date().toISOString(),
        refreshedAt: data.refreshedAt || "",
        source: data.source || "",
        count: data.count || data.enzymes?.length || 0,
        sha256: data.sha256 || "",
        schemaVersion: data.schemaVersion,
        cleavageSource: data.cleavageSource || null,
        pinned: data.pinned === true,
        enzymes: data.enzymes || [],
      }),
    );
  } catch {
    // Local storage is only a speed boost; analysis still works without it.
  }
}

function setBoundedCache(cache, key, value, maxEntries = MAX_CLIENT_CACHE_ENTRIES) {
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, value);
  while (cache.size > maxEntries) {
    cache.delete(cache.keys().next().value);
  }
}

function refreshEnzymeCatalogInBackground() {
  if (enzymeCatalogPromise) {
    return;
  }
  enzymeCatalogPromise = loadEnzymeCatalog().catch(() => {
    enzymeCatalogPromise = null;
  });
}

function catalogProvenance(enzymeSet) {
  return {
    state: enzymeCatalogState,
    source: enzymeCatalogSource || "TrakCut fast panel",
    date: enzymeCatalogDate,
    count: enzymeCatalogCount,
    sha256: enzymeCatalogSha256,
    cleavageSource: enzymeCleavageSource,
    pinned: enzymeCatalogPinned,
    enzymeSet,
  };
}

function enzymeSourceText(catalog = catalogProvenance()) {
  if (catalog.state === "rebase") {
    return t("enzymeSourceRebase", { count: catalog.count });
  }
  if (catalog.state === "rebase-cache") {
    return t("enzymeSourceCached", { count: catalog.count });
  }
  return t("enzymeSourceLocal");
}

function renderSiteData() {
  setText("#footerVersion", siteData.version || "—");
  window.TrakCutCitation?.update({ version: siteData.version, language: currentLanguage });
  const catalog = currentState ? currentState.catalog : catalogProvenance();
  const date = catalog?.date;
  const pinned = siteData.rebasePinned || enzymeCatalogPinned;
  const releases = ensemblReportedReleases(currentState?.snp);
  setText("#footerRebase", date ? date.slice(0, 10) : "—");
  setText("#footerRebaseCount", date ? catalog.count : "—");
  setText("#footerCleavageRelease", catalog?.cleavageSource?.release || "—");
  setText("#footerRebasePinned", pinned ? t("rebasePinned") : "");
  setText("#footerEnsembl", releases || "—");
  document.querySelector("#footerRebasePinned").hidden = !pinned;
  document.querySelector("#footerReleaseNote").hidden = !releases;
  if (refreshEnzymesButton && pinned) refreshEnzymesButton.disabled = true;
  setText("#contactBody", t(siteData.publicContact ? "contactBody" : "contactUnavailable"));
  const contact = document.querySelector("#contactEmail");
  if (contact) {
    contact.textContent = siteData.publicContact;
    contact.hidden = !siteData.publicContact;
    if (siteData.publicContact) contact.href = `mailto:${siteData.publicContact}`;
    else contact.removeAttribute("href");
  }
  const security = document.querySelector("#securityContact");
  if (security) security.hidden = !siteData.hasSecurityContact;
}

async function loadSiteData() {
  const response = await fetch("/api/app/info", { signal: AbortSignal.timeout(6000) }).catch(() => null);
  if (!response?.ok) return;
  const data = await response.json().catch(() => null);
  if (!data) return;
  siteData.version = /^\d+\.\d+\.\d+(?:[-+][a-z0-9.+-]+)?$/i.test(data.version) ? data.version : "";
  siteData.publicContact = /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(data.publicContact)
    ? data.publicContact : "";
  siteData.hasSecurityContact = Boolean(siteData.publicContact && data.hasSecurityContact === true);
  siteData.rebasePinned = data.rebasePinned === true;
  renderSiteData();
}

function setVariantInLocation(input) {
  const url = new URL(window.location.href);
  if (/^rs\d{1,12}$/i.test(input)) url.searchParams.set("rs", input.toLowerCase());
  else url.searchParams.delete("rs");
  // A custom sequence is analyzed locally and never placed in a share URL.
  window.history.replaceState({}, "", url);
}

function shareableVariantUrl(value) {
  if (!/^rs\d{1,12}$/i.test(value || "")) return "";
  const url = new URL(PUBLIC_TRAKCUT_URL);
  url.searchParams.set("rs", value.toLowerCase());
  return url.href;
}

function renderResultActions() {
  const controls = document.querySelector("#resultsActions");
  if (controls) controls.hidden = !currentState;
  const copyButton = document.querySelector("#copyResultLink");
  if (copyButton) copyButton.hidden = !shareableVariantUrl(currentState?.queryId);
  const exportButton = document.querySelector("#downloadResults");
  if (exportButton) {
    exportButton.disabled = !currentState || !(
      currentState.snp.mergedFrom || currentState.snp.alleleSource === "ensembl_fallback" ||
      displayedNaturalResults(currentState.natural).length ||
      currentState.prioritized.some((item) => item.type === "engineered")
    );
  }
}

async function copyResultLink() {
  const state = currentState;
  const url = shareableVariantUrl(state?.queryId);
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    if (state !== currentState) return;
    setText("#exportStatus", t("linkCopied"));
    const field = document.querySelector("#shareLinkField");
    if (field) field.hidden = true;
  } catch {
    if (state !== currentState) return;
    const field = document.querySelector("#shareLinkField");
    if (!field) return;
    field.hidden = false;
    field.value = url;
    field.focus();
    field.select();
    setText("#exportStatus", t("linkCopyFallback"));
  }
}

function csvCell(value) {
  let text = String(value ?? "");
  // Spreadsheet programs may interpret untrusted labels as formulas even
  // inside quoted CSV cells. Preserve numeric fields as numbers.
  if (typeof value !== "number" && /^(?:[\s\u0000-\u001f\u007f\uFEFF]*[=+\-@]|[\t\r\n])/u.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function downloadCsv(rows, filename) {
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv, "\r\n"], { type: "text/csv;charset=utf-8" }));
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function ensemblReportedReleases(snp) {
  const { ensemblVariant, ensemblSequence } = snp?.provenance || {};
  return [...new Set([...(ensemblVariant?.releases || []), ...(ensemblSequence?.releases || [])])].join(" / ");
}

function analysisProvenanceValues(snp, catalog) {
  const { dbsnp, ensemblVariant, ensemblSequence } = snp?.provenance || {};
  return [
    catalog?.count, catalog?.sha256, catalog ? String(Boolean(catalog.pinned)) : "",
    dbsnp?.build, dbsnp?.retrievedAtUtc,
    ...[ensemblVariant, ensemblSequence].flatMap((record) => [
      record?.releases?.join(" / "), record?.retrievedAtUtc, record?.releaseReportedAtUtc,
    ]),
    snp?.sequenceSource, snp?.sequenceSource ? String(snp.sequenceSource === "ncbi") : "",
    snp?.sequenceSource === "ncbi" ? snp.sequenceFallbackReason || "" : "",
    catalog?.cleavageSource?.release, catalog?.cleavageSource?.retrievedAt, catalog?.cleavageSource?.sha256,
    snp?.alleleSource, snp?.alleleFallbackReason || "", snp?.alleles?.join("/"),
    snp?.flankLeft?.length, snp?.flankRight?.length,
    /^rs\d{1,12}$/i.test(snp?.id || "") ? snp.id : "",
  ];
}

function buildAnalysisCsvRows(state, natural, version) {
  const { snp, catalog, flankSize, maxChanges } = state;
  const rsId = /^rs\d{1,12}$/i.test(state.queryId || "") ? state.queryId : "";
  const rows = [[
    "rsid", "candidate_type", "enzymes", "motif", "target_allele", "motif_start_1based",
    "changes", "heuristic_score_out_of_100", "target_fragments_bp", "target_extra_sites",
    "catalog_suppliers", "catalog_caution", "window_bp", "assembly", "requested_flank_bp",
    "max_mismatches", "variant_source", "trakcut_version", "enzyme_set", "catalog_source",
    "catalog_date_utc", "ensembl_reported_releases", ...ANALYSIS_PROVENANCE_COLUMNS,
  ]];
  const metadata = [
    snp.assembly || snp.build || "", snp.isCustom ? "" : flankSize, maxChanges, variantSourceText(snp),
    version, catalog?.enzymeSet, catalog?.source, catalog?.date, ensemblReportedReleases(snp),
    ...analysisProvenanceValues(snp, catalog),
  ];
  for (const group of groupNaturalResults(natural, snp)) {
    for (const hit of group.results) {
      const canSimulate = hit.catalogCaution !== "modificationDependent";
      rows.push([
        rsId, "natural", group.enzymeNames.join(" / "), hit.motif, hit.allele, hit.position, "", "",
        canSimulate ? hit.fragments.join(" / ") : "", canSimulate ? hit.nonSnpCuts?.length || 0 : "", supplierListText(group),
        hit.catalogCaution ? t(hit.catalogCaution) : "", hit.sequenceLength, ...metadata,
      ]);
    }
  }
  for (const design of state.prioritized.filter((item) => item.type === "engineered")) {
    const windowLength = alleleSequenceLength(snp, design.allele);
    const bands = bandsForSelectedDesign(snp, design.allele, design, windowLength, state);
    rows.push([
      rsId, "mismatch", groupedEnzymeLabel(design), design.motif, design.allele, design.locus,
      design.changeText, scoreValue(design), bands.join(" / "), 0,
      supplierListText(design), "", windowLength, ...metadata,
    ]);
  }
  if (rows.length === 1 && (snp.mergedFrom || snp.alleleSource === "ensembl_fallback")) {
    rows.push([rsId, "", "", "", "", "", "", "", "", "", "", "", referenceSequenceLength(snp), ...metadata]);
  }
  return rows;
}

function downloadAnalysisCsv() {
  if (!currentState) return;
  try {
    const id = /^rs\d{1,12}$/i.test(currentState.queryId) ? currentState.queryId : "custom";
    const rows = buildAnalysisCsvRows(currentState, displayedNaturalResults(currentState.natural), siteData.version);
    if (rows.length > 1) downloadCsv(rows, `trakcut-${id}.csv`);
  } catch {
    setText("#exportStatus", t("csvFailed"));
  }
}

function parseBatchInput(value) {
  const input = String(value || "").trim();
  if (!input || input.length > 512) throw analysisError("batchInvalid");
  const variants = input.split(/[\s,;]+/).filter(Boolean).map(normalizeSnpInput);
  if (!variants.length || variants.some((id) => !/^rs\d{1,12}$/i.test(id))) throw analysisError("batchInvalid");
  const ids = [...new Set(variants.map((id) => id.toLowerCase().replace(/^rs0+(?=\d)/, "rs")))];
  if (ids.length > MAX_BATCH_VARIANTS) throw analysisError("batchLimit");
  return ids;
}

function setBatchStatus(key, params = {}) {
  batchStatus = { key, params };
  renderBatch();
}

function isBatchExcluded(row) {
  return Boolean(row.status) && !["batchComplete", "batchOffline"].includes(row.status);
}

function summarizeBatch(rows, requested) {
  return {
    requested: Math.max(requested || 0, rows.length),
    processed: rows.length,
    excluded: rows.filter((row) => isBatchExcluded(row) && row.errorCode === "REFERENCE_MISMATCH").length,
    fallback: rows.filter((row) => row.snp?.sequenceSource === "ncbi").length,
    recovered: rows.filter((row) => row.snp?.sequenceSource === "ncbi" &&
      row.snp.sequenceFallbackReason === "REFERENCE_MISMATCH").length,
    offline: rows.filter((row) => row.snp?.sequenceSource === "offline").length,
  };
}

function renderBatch() {
  setText("#batchStatus", batchStatus ? t(batchStatus.key, batchStatus.params) : "");
  const summary = document.querySelector("#batchSummary");
  if (summary) {
    summary.hidden = !batchRows.length;
    summary.textContent = batchRows.length ? t("batchSummary", summarizeBatch(batchRows, batchRequestedCount)) : "";
  }
  const body = document.querySelector("#batchResults");
  if (body) {
    body.innerHTML = batchRows.map((row) => `<tr>
      <th scope="row">${escapeHtml(row.id)}</th>
      <td>${escapeHtml(t(row.status, { id: row.id }))}${row.snp ? `<small>${escapeHtml(variantSourceText(row.snp))}</small>` : ""}</td>
      <td>${escapeHtml(row.natural ?? "—")}</td><td>${escapeHtml(row.mismatch ?? "—")}</td>
      <td>${escapeHtml(row.candidate || "—")}</td>
    </tr>`).join("");
  }
  const table = document.querySelector("#batchTableWrap");
  if (table) table.hidden = !batchRows.length;
  const exportButton = document.querySelector("#downloadBatch");
  if (exportButton) exportButton.hidden = batchRunning || !batchRows.length;
  const excludedButton = document.querySelector("#downloadBatchExcluded");
  if (excludedButton) excludedButton.hidden = batchRunning || !batchRows.some(isBatchExcluded);
  const stopButton = document.querySelector("#stopBatch");
  if (stopButton) {
    stopButton.hidden = !batchRunning;
    stopButton.disabled = batchStopRequested;
  }
}

async function runBatchAnalysis() {
  if (batchRunning || submitButton.disabled) return;
  let ids;
  try {
    ids = parseBatchInput(document.querySelector("#batchInput")?.value);
  } catch (error) {
    setBatchStatus(error.code || "batchInvalid", { count: MAX_BATCH_VARIANTS });
    return;
  }
  const enzymeSet = document.querySelector("#enzymeSet").value;
  const maxChanges = Number(document.querySelector("#scanDepth").value);
  const flankSize = getSelectedFlankSize();
  const runButton = document.querySelector("#runBatch");
  batchRunning = true;
  batchStopRequested = false;
  batchRows = [];
  batchRequestedCount = ids.length;
  batchStartedAtUtc = new Date().toISOString();
  runButton.disabled = true;
  submitButton.disabled = true;
  const total = ids.length;
  setBatchStatus("batchProgress", { id: ids[0], done: 0, total });
  let providerBusy = false;
  try {
    await ensureEnzymeCatalog(enzymeSet);
    const activeEnzymes = withIsomerMetadata(enzymes.filter((enzyme) => enzymeSet === "all" || enzyme.set === "common"));
    const catalog = catalogProvenance(enzymeSet);
    for (const id of ids) {
      if (batchStopRequested) break;
      setBatchStatus("batchProgress", { id, done: batchRows.length, total });
      let snp;
      try {
        snp = await parseSnpInput(id, flankSize);
        const natural = findNaturalRflp(snp, activeEnzymes);
        const engineered = findEngineeredCuts(snp, activeEnzymes, maxChanges);
        const prioritized = buildPrioritizedDesigns(natural, engineered, maxChanges, activeEnzymes);
        const candidate = chooseFeaturedDesign({ natural, prioritized });
        batchRows.push({
          id, snp, status: snp.usedOfflineFallback ? "batchOffline" : "batchComplete", catalog, flankSize, maxChanges,
          natural: groupNaturalResults(natural.filter(isPrimaryCandidate), snp).length,
          mismatch: prioritized.filter((item) => item.type === "engineered").length,
          candidate: candidate ? groupedEnzymeLabel(candidate) : "",
        });
        providerBusy = snp.usedOfflineFallback && ["UPSTREAM_BUSY", "RATE_LIMITED"].includes(snp.fallbackReason);
      } catch (error) {
        const status = analysisErrorKey(error);
        const errorCode = /^[A-Z][A-Z0-9_]{0,63}$/.test(error?.code || "") ? error.code : "UNKNOWN_ERROR";
        batchRows.push({ id, snp, status, errorCode, catalog, flankSize, maxChanges });
        providerBusy = status === "upstreamBusy";
      }
      renderBatch();
      if (providerBusy || batchStopRequested) break;
      if (batchRows.length < total) await new Promise((resolve) => window.setTimeout(resolve, 500));
    }
    setBatchStatus(providerBusy ? "batchProviderBusy" : batchStopRequested ? "batchStopped" : "batchFinished",
      { done: batchRows.length, total });
  } catch {
    setBatchStatus("liveDataUnavailable");
  } finally {
    batchRunning = false;
    batchStopRequested = false;
    runButton.disabled = false;
    submitButton.disabled = false;
    renderBatch();
  }
}

function buildBatchCsvRows(rows, summary) {
  return [[
      "rsid", "status", "variant_source", "filtered_natural_groups", "mismatch_groups", "top_candidate",
      "requested_flank_bp", "max_mismatches", "enzyme_set", "catalog_source", "catalog_date_utc", "trakcut_version",
      ...ANALYSIS_PROVENANCE_COLUMNS,
      "error_code", "exclusion_reason", "reference_mismatch_excluded", "batch_started_at_utc", "batch_requested", "batch_processed",
      "batch_reference_mismatch_excluded", "batch_ncbi_sequence_fallbacks", "batch_ncbi_fallback_after_reference_mismatch",
      "batch_offline_variant_records",
    ], ...rows.map((row) => [
      row.id, row.status, row.snp ? variantSourceText(row.snp) : "", row.natural, row.mismatch, row.candidate,
      row.flankSize, row.maxChanges, row.catalog?.enzymeSet, row.catalog?.source, row.catalog?.date, siteData.version,
      ...analysisProvenanceValues(row.snp, row.catalog),
      row.errorCode || "", isBatchExcluded(row) ? t(row.status, { id: row.id }) : "",
      String(isBatchExcluded(row) && row.errorCode === "REFERENCE_MISMATCH"), batchStartedAtUtc,
      summary.requested, summary.processed, summary.excluded, summary.fallback, summary.recovered, summary.offline,
    ])];
}

function downloadBatchCsv() {
  if (!batchRows.length || batchRunning) return;
  try {
    downloadCsv(buildBatchCsvRows(batchRows, summarizeBatch(batchRows, batchRequestedCount)), "trakcut-batch.csv");
  } catch {
    setBatchStatus("csvFailed");
  }
}

function downloadBatchExcludedCsv() {
  const excluded = batchRows.filter(isBatchExcluded);
  if (!excluded.length || batchRunning) return;
  try {
    downloadCsv(buildBatchCsvRows(excluded, summarizeBatch(batchRows, batchRequestedCount)), "trakcut-batch-excluded.csv");
  } catch {
    setBatchStatus("csvFailed");
  }
}

async function parseSnpInput(input, flankSize, onProgress = () => {}) {
  const normalized = normalizeSnpInput(input).toLowerCase();
  if (/^rs\d{1,12}$/i.test(normalized)) {
    await ensureOfflineVariantCatalog();
    try {
      return await fetchSnpFromEnsembl(normalized, flankSize, onProgress);
    } catch (error) {
      const offline = snpDatabase[normalized];
      if (offline && !["VARIANT_NOT_FOUND", "REFERENCE_MISMATCH", "DBSNP_UNSUPPORTED", "DBSNP_WITHDRAWN",
        "DBSNP_MERGE_AMBIGUOUS"].includes(error?.code)) {
        return {
          ...offline,
          region: offline.region || { tone: "unavailable", detailKey: "regionFetchFailed" },
          usedOfflineFallback: true,
          sequenceSource: "offline",
          alleleSource: "offline",
          alleleFallbackReason: error?.code || "UPSTREAM_UNAVAILABLE",
          fallbackReason: error?.code || "",
          flankLeft: offline.flankLeft.slice(-flankSize),
          flankRight: offline.flankRight.slice(0, flankSize),
        };
      }
      throw error;
    }
  }

  const match = input.toUpperCase().match(/^([ACGT]+)\[([A-Z:()=-]+(?:\/[A-Z:()=-]+){1,5})\]([ACGT]+)$/);
  if (!match) {
    throw analysisError("INVALID_INPUT");
  }
  const alleles = parseAlleles(match[2]);
  if (alleles.length < 2) {
    throw analysisError("INVALID_INPUT");
  }

  return {
    id: "custom",
    isCustom: true,
    sequenceSource: "custom",
    alleleSource: "custom",
    alleles,
    displayAlleles: alleles,
    referenceAllele: alleles[0],
    alternateAlleles: alleles.slice(1),
    alleleSequenceByLabel: buildAlleleSequenceByLabel(alleles),
    referenceSpan: alleleSequenceValueFromLabel(alleles[0]).length,
    variantType: isSingleBaseAlleleSet(alleles, buildAlleleSequenceByLabel(alleles)) ? "snv" : "indel",
    flankLeft: match[1],
    flankRight: match[3],
  };
}

async function fetchSnpFromEnsembl(rsId, flankSize, onProgress = () => {}) {
  const cacheKey = `${rsId.toLowerCase()}|${flankSize}`;
  if (snpResultCache.has(cacheKey)) {
    return snpResultCache.get(cacheKey);
  }

  const request = fetchSnpFromEnsemblLive(rsId, flankSize, onProgress).then((snp) => {
    if (snp.alleleSource === "ensembl_fallback" ||
        snp.region?.tone === "unavailable" || snp.region?.baseRegion?.tone === "unavailable") {
      snpResultCache.delete(cacheKey);
    }
    return snp;
  }).catch((error) => {
    snpResultCache.delete(cacheKey);
    throw error;
  });
  setBoundedCache(snpResultCache, cacheKey, request);
  return request;
}

function expectedReferenceSequence(ncbi, mapping) {
  if (typeof ncbi?.referenceSequence === "string") return ncbi.referenceSequence.toUpperCase();
  if (typeof ncbi?.reference === "string" && /^[ACGT]+$/i.test(ncbi.reference)) {
    return ncbi.reference.toUpperCase();
  }
  if (ncbi || mapping?.strand !== 1) return null;
  const firstAllele = String(mapping.allele_string || "").split("/")[0].toUpperCase();
  return /^[ACGT]+$/.test(firstAllele) ? firstAllele : null;
}

async function fetchSnpFromEnsemblLive(rsId, flankSize, onProgress = () => {}) {
  onProgress("loadingVariant", 1);
  // The placement route has the RefSNP allele set without the frequency and gene lookups.
  const [placementLookup, variationLookup] = await Promise.allSettled([
    fetchJson(`/api/ncbi/placement/${rsId}`),
    fetchJson(`${ENSEMBL_BASE_URL}/variation/human/${rsId}?`),
  ]);
  const ncbi = placementLookup.value;
  const placementError = placementLookup.reason?.code;
  if (["DBSNP_WITHDRAWN", "DBSNP_MERGE_AMBIGUOUS"].includes(placementError)) {
    throw analysisError(placementError);
  }
  const requestedId = rsId.replace(/^rs0+(?=\d)/i, "rs");
  const ensemblRecord = variationLookup.value;
  const expectedEnsemblId = ncbi?.id || (placementError === "DBSNP_UNSUPPORTED" ? requestedId : "");
  const variation = expectedEnsemblId && ensemblRecord?.name && expectedEnsemblId !== ensemblRecord.name
    ? null : ensemblRecord;
  const ensemblMapping = chooseBestMapping(variation?.mappings || [], ncbi);
  const mapping = ensemblMapping || mappingFromNcbi(ncbi);

  if (!mapping) {
    if (placementError === "DBSNP_UNSUPPORTED") throw analysisError(placementError);
    const confirmedEnsemblRecord = variation && (typeof variation.name === "string" || Array.isArray(variation.mappings));
    if (!ncbi && !confirmedEnsemblRecord) {
      const lookupErrors = [placementLookup.reason, variationLookup.reason];
      // A missing record is only reported when a provider confirmed it. A
      // timeout, 502 or empty response alone is not biological evidence.
      if (lookupErrors.some((error) => error?.code === "VARIANT_NOT_FOUND")) {
        throw analysisError("VARIANT_NOT_FOUND");
      }
      throw analysisError(lookupErrors.some((error) => ["UPSTREAM_BUSY", "RATE_LIMITED"].includes(error?.code))
        ? "UPSTREAM_BUSY" : "UPSTREAM_UNAVAILABLE");
    }
    throw analysisError("NO_GRCH38_MATCH");
  }

  onProgress("loadingContext", 2);
  const preliminaryStart = ncbi?.position1 || mapping.start;
  const preliminaryReferenceSpan = ncbi?.referenceSpan != null && Number.isFinite(Number(ncbi.referenceSpan))
    ? Math.max(0, Number(ncbi.referenceSpan))
    : Math.max(1, mapping.end - mapping.start + 1);
  const leftStart = Math.max(1, preliminaryStart - flankSize);
  const rightEnd = preliminaryStart + Math.max(preliminaryReferenceSpan, 1) - 1 + flankSize;
  const sequencePromise = fetchJson(
    `${ENSEMBL_BASE_URL}/sequence/region/human/${mapping.seq_region_name}:${leftStart}..${rightEnd}:1?`,
  ).then((data) => {
    if (typeof data?.seq !== "string" || data.seq.length !== rightEnd - leftStart + 1) {
      throw analysisError("UPSTREAM_UNAVAILABLE");
    }
    const referenceSequence = expectedReferenceSequence(ncbi, mapping);
    const referenceOffset = preliminaryStart - leftStart;
    if (referenceSequence && (
      referenceSequence.length !== preliminaryReferenceSpan ||
      data.seq.slice(referenceOffset, referenceOffset + preliminaryReferenceSpan).toUpperCase() !== referenceSequence
    )) {
      throw analysisError("REFERENCE_MISMATCH");
    }
    return { seq: data.seq, leftStart, rightEnd, source: "ensembl", provenance: data.trakcutProvenance };
  }).catch(async (ensemblError) => {
    try {
      const backup = await fetchJson(`/api/ncbi/sequence/${rsId}?flank=${flankSize}`, 90000);
      const placement = backup?.placement;
      const matchedPlacement = placement &&
        (!ncbi?.id || placement.id === ncbi.id) &&
        /^NC_\d+\.\d+$/.test(String(backup.seqId || "")) &&
        /^GRCh38(?:\.|$)/i.test(String(backup.assembly || "")) &&
        String(mapping.seq_region_name).toUpperCase() === String(backup.chromosome || "").toUpperCase() &&
        Number(mapping.start) === Number(backup.position1) &&
        Number(placement.position1) === Number(backup.position1) &&
        Number(placement.referenceSpan) === Number(backup.referenceSpan) &&
        String(placement.seqId) === String(backup.seqId) &&
        Number.isSafeInteger(backup.referenceSpan) && backup.referenceSpan >= 0 &&
        Number.isSafeInteger(backup.leftStart) && Number.isSafeInteger(backup.rightEnd) &&
        backup.leftStart === Math.max(1, backup.position1 - flankSize) &&
        backup.rightEnd === backup.position1 + Math.max(backup.referenceSpan, 1) - 1 + flankSize &&
        typeof backup.seq === "string" && backup.seq.length === backup.rightEnd - backup.leftStart + 1;
      if (!matchedPlacement) {
        throw new Error("NCBI ve Ensembl GRCh38 yerleşimleri uyuşmuyor");
      }
      const referenceSequence = expectedReferenceSequence(placement, null);
      const referenceOffset = backup.position1 - backup.leftStart;
      if (referenceSequence && (
        referenceSequence.length !== backup.referenceSpan ||
        backup.seq.slice(referenceOffset, referenceOffset + backup.referenceSpan).toUpperCase() !== referenceSequence
      )) {
        throw analysisError("REFERENCE_MISMATCH");
      }
      return {
        seq: backup.seq,
        leftStart: backup.leftStart,
        rightEnd: backup.rightEnd,
        source: "ncbi",
        fallbackReason: ["REFERENCE_MISMATCH", "UPSTREAM_BUSY", "RATE_LIMITED", "UPSTREAM_TIMEOUT"].includes(ensemblError?.code)
          ? ensemblError.code : "UPSTREAM_UNAVAILABLE",
        assembly: backup.assembly,
        placement,
      };
    } catch (ncbiError) {
      if ([ensemblError, ncbiError].some((error) => error?.code === "REFERENCE_MISMATCH")) {
        throw analysisError("REFERENCE_MISMATCH");
      }
      const busy = [ensemblError, ncbiError].some((error) => ["UPSTREAM_BUSY", "RATE_LIMITED"].includes(error?.code));
      throw analysisError(busy ? "UPSTREAM_BUSY" : "UPSTREAM_UNAVAILABLE");
    }
  });
  const enrichmentPromise = ncbi
    ? withSoftTimeout(fetchNcbiAlleles(rsId).catch(() => null), OPTIONAL_REMOTE_TIMEOUT_MS, null)
      .then((model) => ncbi.retrievedAtUtc && model && model.id === ncbi.id &&
        model.retrievedAtUtc === ncbi.retrievedAtUtc ? model : null)
    : Promise.resolve(null);
  const genePromise = withSoftTimeout(
    enrichmentPromise.then((model) => fetchGeneName(mapping, variation, model || ncbi)),
    GENE_REMOTE_TIMEOUT_MS,
    t("geneNotFound"),
  );
  const literaturePromise = withSoftTimeout(fetchPubMedLiterature(rsId), OPTIONAL_REMOTE_TIMEOUT_MS, null);
  const regionPromise = withSoftTimeout(fetchFunctionalRegion(mapping), REGION_REMOTE_TIMEOUT_MS, {
    tone: "unavailable",
    detailKey: "optionalRegionTimeout",
  });
  const [sequenceResult, gene, literature, region, enrichment] = await Promise.all([
    sequencePromise,
    genePromise,
    literaturePromise,
    regionPromise,
    enrichmentPromise,
  ]);
  // Sequence coordinates and alleles must come from the same placement. A late
  // NCBI response may differ from Ensembl's span (notably for insertions).
  const resolvedNcbi = sequenceResult.placement || ncbi;
  const frequencyModel = enrichment && enrichment.id === resolvedNcbi?.id &&
    enrichment.retrievedAtUtc === resolvedNcbi?.retrievedAtUtc && enrichment.alleleFrequencies
    ? enrichment.alleleFrequencies : resolvedNcbi?.alleleFrequencies || null;
  const displayedAlleles = parseAlleles(mapping.allele_string);
  const isIndel = resolvedNcbi?.variantType === "indel";
  const ncbiObservedAlleles = !isIndel && resolvedNcbi?.observedAlleles?.length ? resolvedNcbi.observedAlleles : null;
  const analysisAlleles = buildAnalysisAlleles(resolvedNcbi, displayedAlleles);
  const analysisAlternates = analysisAlleles.filter((allele) => allele !== (resolvedNcbi?.reference || analysisAlleles[0]));
  const displayAlleles = isIndel && analysisAlleles.length
    ? analysisAlleles
    : ncbiObservedAlleles || (displayedAlleles.length ? displayedAlleles : analysisAlleles);
  const sourceObservedAlleles = isIndel ? analysisAlleles : ncbiObservedAlleles;
  const alleles = analysisAlleles;
  if (alleles.length < 2) {
    throw analysisError(placementError === "DBSNP_UNSUPPORTED" ? placementError : "ALLELES_UNAVAILABLE");
  }
  const start = resolvedNcbi?.position1 || mapping.start;
  const referenceSpan = resolvedNcbi?.referenceSpan != null && Number.isFinite(Number(resolvedNcbi.referenceSpan))
    ? Math.max(0, Number(resolvedNcbi.referenceSpan))
    : preliminaryReferenceSpan;
  const snpOffset = start - sequenceResult.leftStart;
  const left = sequenceResult.seq.slice(0, snpOffset).toUpperCase();
  const right = sequenceResult.seq.slice(snpOffset + referenceSpan).toUpperCase();
  const regionWithContext = regionWithLiteratureContext(region, literature);
  const sourceParts = [];
  if (resolvedNcbi) {
    sourceParts.push({ key: "sourceNcbi", params: {
        reference: resolvedNcbi.reference,
        alternate: analysisAlternates.join("/"),
        observed: displayAlleleText(sourceObservedAlleles),
        alternates: resolvedNcbi.alternates.join("/"),
    } });
  }
  if (ensemblMapping && displayedAlleles.length) {
    sourceParts.push({ key: "sourceEnsembl", params: {
      alleles: displayedAlleles.join("/"),
      assembly: mapping.assembly_name,
      region: `${mapping.seq_region_name}:${leftStart}..${rightEnd}`,
    }, includeRegion: true });
  }
  if (sequenceResult.source === "ncbi") {
    sourceParts.push({ key: "sourceNcbiSequenceFallback", params: {
        assembly: sequenceResult.assembly,
        region: `${mapping.seq_region_name}:${sequenceResult.leftStart}..${sequenceResult.rightEnd}`,
    } });
  } else if (!ensemblMapping || !displayedAlleles.length) {
    sourceParts.push({ key: "sourceEnsemblSequence", params: {
        assembly: mapping.assembly_name,
        region: `${mapping.seq_region_name}:${leftStart}..${rightEnd}`,
    } });
  }

  return {
    id: resolvedNcbi?.id || variation?.name || rsId,
    mergedFrom: resolvedNcbi?.id && resolvedNcbi.id !== requestedId ? requestedId : "",
    assembly: sequenceResult.assembly || mapping.assembly_name || resolvedNcbi?.assembly || "",
    sequenceSource: sequenceResult.source,
    sequenceFallbackReason: sequenceResult.fallbackReason || "",
    alleleSource: resolvedNcbi ? "dbsnp" : "ensembl_fallback",
    alleleFallbackReason: resolvedNcbi ? "" : placementError || "UPSTREAM_UNAVAILABLE",
    gene,
    region: regionWithContext,
    alleles,
    displayAlleles,
    referenceAllele: resolvedNcbi?.reference || alleles[0],
    alternateAlleles: analysisAlternates,
    activeAlternateAllele: analysisAlternates.join("/") || alleles[1],
    alleleSequenceByLabel: resolvedNcbi?.alleleSequenceByLabel || buildAlleleSequenceByLabel(alleles),
    referenceSpan,
    variantType: resolvedNcbi?.variantType || (isSingleBaseAlleleSet(alleles, resolvedNcbi?.alleleSequenceByLabel) ? "snv" : "indel"),
    alleleFrequencies: remapAlleleFrequenciesForAnalysis(frequencyModel, analysisAlleles, resolvedNcbi),
    literature,
    sourceParts,
    provenance: {
      dbsnp: resolvedNcbi?.retrievedAtUtc
        ? { build: resolvedNcbi.dbsnpLastUpdateBuildId, retrievedAtUtc: resolvedNcbi.retrievedAtUtc } : undefined,
      ensemblVariant: variation?.trakcutProvenance,
      ensemblSequence: sequenceResult.provenance,
    },
    flankLeft: left,
    flankRight: right,
  };
}

function buildAnalysisAlleles(ncbi, displayedAlleles) {
  if (!ncbi?.reference) {
    return displayedAlleles;
  }

  if (ncbi.variantType === "indel" && ncbi.activeAlternates?.length) {
    return uniqueAlleleLabels([ncbi.reference, ...ncbi.activeAlternates]);
  }

  const observedAlleles = uniqueAlleleLabels(ncbi.observedAlleles || []);
  const ordered = observedAlleles.length >= 2
    ? [
        ncbi.reference,
        ...(ncbi.activeAlternates || []),
        ...observedAlleles,
      ]
    : [
        ncbi.reference,
        ...(ncbi.activeAlternates || []),
        ...(ncbi.alternates || []),
      ];
  return uniqueAlleleLabels(ordered);
}

function remapAlleleFrequenciesForAnalysis(frequencyModel, analysisAlleles, ncbi) {
  if (!frequencyModel?.values || !analysisAlleles?.length) {
    return frequencyModel;
  }
  const directValues = {};
  const sourceEntries = Object.entries(frequencyModel.values)
    .map(([allele, value]) => [normalizeAlleleLabel(allele), value])
    .filter(([allele, value]) => allele && isValidFrequencyEntry(value));

  sourceEntries.forEach(([allele, value]) => {
    if (analysisAlleles.includes(allele)) {
      directValues[allele] = value;
    }
  });

  if (ncbi?.variantType !== "indel") {
    return {
      ...frequencyModel,
      values: directValues,
    };
  }

  const values = { ...directValues };
  const alignedValues = alignIndelFrequencyValues(sourceEntries, analysisAlleles);
  Object.entries(alignedValues || {}).forEach(([allele, value]) => {
    if (!values[allele]) values[allele] = value;
  });

  return {
    ...frequencyModel,
    values,
  };
}

function alignIndelFrequencyValues(sourceEntries, analysisAlleles) {
  // dbSNP and the analysis placement may differ by a common anchor base.
  // Require an exact one-to-one sequence match after removing that anchor;
  // lengths alone are not evidence that the frequencies belong to an allele.
  if (sourceEntries.length < 2 || sourceEntries.length !== analysisAlleles.length) return null;
  const sourceSequences = sourceEntries.map(([allele]) => alleleSequenceValueFromLabel(allele));
  const targetSequences = analysisAlleles.map(alleleSequenceValueFromLabel);
  const offset = Math.min(...targetSequences.map((sequence) => sequence.length)) -
    Math.min(...sourceSequences.map((sequence) => sequence.length));
  if (offset === 0) return null;

  for (const edge of ["prefix", "suffix"]) {
    const longer = offset > 0 ? targetSequences : sourceSequences;
    const anchorLength = Math.abs(offset);
    const anchor = edge === "prefix"
      ? longer[0].slice(0, anchorLength)
      : longer[0].slice(-anchorLength);
    if (!anchor || !longer.every((sequence) =>
      edge === "prefix" ? sequence.startsWith(anchor) : sequence.endsWith(anchor))) continue;
    const trim = (sequence) => edge === "prefix"
      ? sequence.slice(anchorLength)
      : sequence.slice(0, -anchorLength);
    const normalizedSources = offset < 0 ? sourceSequences.map(trim) : sourceSequences;
    const normalizedTargets = offset > 0 ? targetSequences.map(trim) : targetSequences;
    const values = {};
    const usedTargets = new Set();
    let valid = true;
    sourceEntries.forEach(([, value], index) => {
      const matches = normalizedTargets
        .map((sequence, targetIndex) => sequence === normalizedSources[index] ? targetIndex : -1)
        .filter((targetIndex) => targetIndex >= 0);
      if (matches.length !== 1 || usedTargets.has(matches[0])) {
        valid = false;
        return;
      }
      usedTargets.add(matches[0]);
      values[analysisAlleles[matches[0]]] = value;
    });
    if (valid && usedTargets.size === analysisAlleles.length) return values;
  }
  return null;
}

function isValidFrequencyEntry(entry) {
  if (!entry || entry.percent == null || entry.total == null) return false;
  const percent = Number(entry.percent);
  const total = Number(entry.total);
  const count = entry.count == null ? null : Number(entry.count);
  return Number.isFinite(percent) && percent >= 0 && percent <= 100 &&
    Number.isFinite(total) && total > 0 &&
    (count === null || (Number.isFinite(count) && count >= 0 && count <= total));
}

function uniqueAlleleLabels(values) {
  return [...new Set((values || []).map(normalizeAlleleLabel).filter(Boolean))];
}

function withSoftTimeout(promise, timeoutMs, fallback) {
  return Promise.race([
    promise,
    new Promise((resolve) => {
      window.setTimeout(() => resolve(fallback), timeoutMs);
    }),
  ]);
}

async function withRemoteRequestSlot(task) {
  await new Promise((resolve) => {
    if (activeBrowserRemoteRequests < MAX_BROWSER_REMOTE_REQUESTS) {
      activeBrowserRemoteRequests += 1;
      resolve();
    } else {
      browserRemoteRequestQueue.push(resolve);
    }
  });
  try {
    return await task();
  } finally {
    const next = browserRemoteRequestQueue.shift();
    if (next) next();
    else activeBrowserRemoteRequests -= 1;
  }
}

function fetchWithTimeout(url, options = {}, timeoutMs = CRITICAL_REMOTE_TIMEOUT_MS) {
  return withRemoteRequestSlot(async () => {
    const controller = new AbortController();
    const timer = window.setTimeout(
      () => controller.abort(analysisError("UPSTREAM_TIMEOUT")),
      timeoutMs,
    );
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      window.clearTimeout(timer);
    }
  });
}

async function fetchNcbiAlleles(rsId) {
  const cacheKey = rsId.toLowerCase();
  if (ncbiAlleleCache.has(cacheKey)) {
    return ncbiAlleleCache.get(cacheKey);
  }

  const request = fetchJson(`/api/ncbi/refsnp/${rsId.replace(/^rs/i, "")}`).catch((error) => {
    ncbiAlleleCache.delete(cacheKey);
    throw error;
  });
  setBoundedCache(ncbiAlleleCache, cacheKey, request);
  return request;
}

async function fetchPubMedLiterature(rsId) {
  const cacheKey = rsId.toLowerCase();
  if (pubmedCache.has(cacheKey)) {
    return pubmedCache.get(cacheKey);
  }

  try {
    const request = fetchWithTimeout(`/api/pubmed/rs/${rsId.replace(/^rs/i, "")}`, {}, 15000)
      .then((response) => {
        if (!response.ok) {
          return null;
        }
        return response.json();
      })
      .catch(() => {
        pubmedCache.delete(cacheKey);
        return null;
      });
    setBoundedCache(pubmedCache, cacheKey, request);
    return request;
  } catch {
    pubmedCache.delete(cacheKey);
    return null;
  }
}

function chooseBestMapping(mappings, ncbi) {
  const grch38ChromosomeMappings = mappings.filter(
    (mapping) =>
      mapping.assembly_name === "GRCh38" &&
      mapping.coord_system === "chromosome" &&
      mapping.seq_region_name &&
      Number.isFinite(mapping.start),
  );
  const ncbiMatchedMapping = grch38ChromosomeMappings.find(
    (mapping) =>
      ncbi?.chromosome &&
      String(mapping.seq_region_name).toUpperCase() === String(ncbi.chromosome).toUpperCase() &&
      Number(mapping.start) === Number(ncbi.position1),
  );

  // A mapping at a different chromosome/coordinate must not be combined with
  // NCBI alleles and sequence. Prefer the verified NCBI placement instead.
  return ncbi?.chromosome ? ncbiMatchedMapping || null : grch38ChromosomeMappings[0];
}

function mappingFromNcbi(ncbi) {
  if (!ncbi?.chromosome || !/^GRCh38(?:\.|$)/i.test(String(ncbi.assembly || "")) ||
      !Number.isFinite(Number(ncbi.position1))) {
    return null;
  }
  const start = Number(ncbi.position1);
  const referenceSpan = Math.max(1, Number(ncbi.referenceSpan) || 1);
  return {
    assembly_name: ncbi.assembly || "GRCh38",
    coord_system: "chromosome",
    seq_region_name: ncbi.chromosome,
    start,
    end: start + referenceSpan - 1,
  };
}

function parseAlleles(alleleString) {
  return uniqueAlleleLabels((alleleString || "").split("/"));
}

function displayAlleleText(alleles) {
  return alleles?.length ? alleles.join("/") : t("none");
}

function normalizeAlleleLabel(allele) {
  if (allele == null) {
    return "";
  }
  const normalized = String(allele).trim().toUpperCase();
  const insertionMatch =
    /^INS(?:ERTION)?[:=]([ACGT]+)$/.exec(normalized) ||
    /^INS(?:ERTION)?\(([ACGT]+)\)$/.exec(normalized);
  if (insertionMatch) {
    return insertionMatch[1];
  }
  if (!normalized || normalized === "-" || normalized === "DEL" || normalized === "DELETION") {
    return "DEL";
  }
  return /^[ACGT]+$/.test(normalized) ? normalized : "";
}

function alleleSequenceValueFromLabel(allele) {
  const label = normalizeAlleleLabel(allele);
  return label === "DEL" ? "" : label;
}

function buildAlleleSequenceByLabel(alleles) {
  const map = {};
  (alleles || []).forEach((allele) => {
    const label = normalizeAlleleLabel(allele);
    if (label) {
      map[label] = alleleSequenceValueFromLabel(label);
    }
  });
  return map;
}

function isSingleBaseAlleleSet(alleles, sequenceByLabel = {}) {
  return (alleles || []).every((allele) => {
    const label = normalizeAlleleLabel(allele);
    const sequence = Object.prototype.hasOwnProperty.call(sequenceByLabel, label)
      ? sequenceByLabel[label]
      : alleleSequenceValueFromLabel(label);
    return sequence.length === 1;
  });
}

async function fetchGeneName(mapping, variation = null, ncbi = null) {
  const ncbiDirectGene = geneNameFromNcbiModel(ncbi);
  if (ncbiDirectGene && !isPlaceholderGeneSymbol(ncbiDirectGene)) {
    return ncbiDirectGene;
  }

  const variationGene = geneNameFromVariation(variation);
  if (variationGene) {
    return combinedGeneName(ncbiDirectGene, variationGene);
  }

  const ncbiGene = geneNameFromNcbiPlacements(ncbi);
  if (ncbiGene) {
    return combinedGeneName(ncbiDirectGene, ncbiGene);
  }

  const remoteGene = await Promise.any([
    fetchGeneNameFromNearbyGenes(mapping).then((gene) => {
      if (!gene) throw new Error("Yakın gen adı bulunamadı");
      return gene;
    }),
    fetchGeneNameFromTranscripts(mapping).then((gene) => {
      if (!gene) throw new Error("Transkript gen adı bulunamadı");
      return gene;
    }),
  ]).catch(() => "");
  if (remoteGene) {
    return combinedGeneName(ncbiDirectGene, remoteGene);
  }

  return ncbiDirectGene || t("geneNotFound");
}

function geneNameFromNcbiModel(ncbi, { allowPlaceholder = true } = {}) {
  const candidates = [
    ncbi?.gene,
    ...(ncbi?.geneCandidates || []),
  ].map(cleanGeneSymbol).filter(Boolean);
  const namedGene = candidates.find((gene) => !isPlaceholderGeneSymbol(gene));
  return namedGene || (allowPlaceholder ? candidates[0] || "" : "");
}

function isPlaceholderGeneSymbol(gene) {
  return /^LOC\d+$/i.test(String(gene || ""));
}

function combinedGeneName(primary, secondary) {
  const first = cleanGeneSymbol(primary);
  const second = cleanGeneSymbol(secondary);
  if (isPlaceholderGeneSymbol(first) && second) {
    return second;
  }
  if (first && second && normalizeNameForComparison(first) !== normalizeNameForComparison(second)) {
    return `${first}/${second}`;
  }
  return second || first || "";
}

function geneNameFromVariation(variation) {
  const consequenceSources = [
    ...(variation?.transcript_consequences || []),
    ...(variation?.colocated_variants || []).flatMap((variant) => variant?.transcript_consequences || []),
  ];
  const candidates = consequenceSources
    .map((item) => item.gene_symbol || item.gene_name || item.symbol || item.external_name)
    .map(cleanGeneSymbol)
    .filter(Boolean);
  return candidates[0] || "";
}

function geneNameFromFeature(feature) {
  return cleanGeneSymbol(feature?.external_name || feature?.display_name || feature?.gene_name) ||
    geneNameFromDescription(feature?.description);
}

async function fetchGeneNameFromTranscripts(mapping) {
  if (!mapping?.seq_region_name || !Number.isFinite(Number(mapping.start))) {
    return "";
  }
  const position = Number(mapping.start);
  const transcripts = await fetchJson(
    `${ENSEMBL_BASE_URL}/overlap/region/human/${mapping.seq_region_name}:${position}-${position}?feature=transcript`,
  );
  const bestTranscript = bestTranscriptCandidate(transcripts);
  if (!bestTranscript) {
    return "";
  }

  const transcriptName = geneNameFromTranscript(bestTranscript);
  if (transcriptName) {
    return transcriptName;
  }

  if (bestTranscript.Parent) {
    const gene = await fetchJson(`${ENSEMBL_BASE_URL}/lookup/id/${bestTranscript.Parent}?`);
    return geneNameFromFeature(gene);
  }

  return "";
}

async function fetchGeneNameFromNearbyGenes(mapping) {
  if (!mapping?.seq_region_name || !Number.isFinite(Number(mapping.start))) {
    return "";
  }
  const searchRadii = [500, 5000, 20000, 100000];
  for (const radius of searchRadii) {
    const regionStart = Math.max(1, mapping.start - radius);
    const regionEnd = mapping.end + radius;
    const genes = await fetchJson(
      `${ENSEMBL_BASE_URL}/overlap/region/human/${mapping.seq_region_name}:${regionStart}-${regionEnd}?feature=gene`,
    ).catch(() => []);
    const namedGenes = genes.filter((gene) => geneNameFromFeature(gene));
    if (!namedGenes.length) {
      continue;
    }

    const bestGene = bestNearbyGene(namedGenes, mapping.start);
    if (bestGene) {
      return geneNameFromFeature(bestGene);
    }
  }
  return "";
}

function bestTranscriptCandidate(transcripts) {
  return [...(transcripts || [])]
    .filter((transcript) => transcript?.Parent || transcript?.external_name)
    .sort(
      (a, b) =>
        transcriptPriorityScore(b) - transcriptPriorityScore(a) ||
        String(a.external_name || a.transcript_id || "").localeCompare(String(b.external_name || b.transcript_id || "")),
    )[0];
}

function transcriptPriorityScore(transcript) {
  const tags = transcriptTags(transcript);
  return (
    Number(transcript.biotype === "protein_coding") * 100 +
    Number(tags.includes("MANE_Select")) * 60 +
    Number(tags.includes("Ensembl_canonical")) * 45 +
    Number(transcript.is_canonical === 1 || transcript.is_canonical === true) * 35 +
    Number(tags.includes("gencode_primary")) * 20 +
    Number(Boolean(transcript.external_name)) * 10
  );
}

function transcriptTags(transcript) {
  return Array.isArray(transcript?.tag) ? transcript.tag : [];
}

function geneNameFromTranscript(transcript) {
  return cleanGeneSymbol(String(transcript?.external_name || "").replace(/-\d+$/, ""));
}

function geneNameFromNcbiPlacements(ncbi) {
  const accessions = [
    ncbi?.seqId,
    ...(ncbi?.refseqAccessions || []),
    ...(ncbi?.placements || []),
  ];
  const knownRefSeqGenes = [
    [/^NM_018965\b/i, "TREM2"],
    [/^NG_011561\b/i, "TREM2"],
    [/^NP_061838\b/i, "TREM2"],
  ];
  for (const accession of accessions.filter(Boolean)) {
    const match = knownRefSeqGenes.find(([pattern]) => pattern.test(String(accession)));
    if (match) {
      return match[1];
    }
  }
  return "";
}

function cleanGeneSymbol(value) {
  const symbol = String(value || "").trim();
  if (!symbol || /^ENS[GT]\d+/i.test(symbol) || /^ENST\d+/i.test(symbol)) {
    return "";
  }
  return symbol;
}

function geneNameFromDescription(description) {
  const text = String(description || "");
  const overlapMatch = /\b(?:sense overlapping|overlapping|overlaps|overlap(?:s)? with|antisense to)\s+([A-Z][A-Z0-9-]{1,15})\b/i.exec(text);
  return overlapMatch ? cleanGeneSymbol(overlapMatch[1].toUpperCase()) : "";
}

function bestNearbyGene(genes, position) {
  return [...genes].sort(
    (a, b) =>
      Number(b.biotype === "protein_coding") - Number(a.biotype === "protein_coding") ||
      geneDistance(a, position) - geneDistance(b, position) ||
      String(geneNameFromFeature(a)).localeCompare(String(geneNameFromFeature(b))),
  )[0];
}

function geneDistance(gene, position) {
  if (position >= gene.start && position <= gene.end) {
    return 0;
  }
  return Math.min(Math.abs(position - gene.start), Math.abs(position - gene.end));
}

async function fetchFunctionalRegion(mapping) {
  try {
    const position = Number(mapping.start);
    const chromosome = mapping.seq_region_name;
    const promoterStart = Math.max(1, position - PROMOTER_WINDOW_BP);
    const promoterEnd = position + PROMOTER_WINDOW_BP;
    const [pointResult, nearbyResult] = await Promise.allSettled([
      fetchEnsemblFeatures(chromosome, position, position, ["cds", "exon", "transcript", "regulatory"]),
      fetchEnsemblFeatures(chromosome, promoterStart, promoterEnd, ["gene"]),
    ]);
    if (pointResult.status === "rejected" && nearbyResult.status === "rejected") {
      throw new Error("Ensembl bölge anotasyonu alınamadı");
    }
    const pointFeatures = pointResult.status === "fulfilled" ? pointResult.value.features : [];
    const completedPointTypes = pointResult.status === "fulfilled" ? pointResult.value.completedTypes : [];
    const nearbyGenes = nearbyResult.status === "fulfilled" ? nearbyResult.value.features : [];
    const codingFeatureFound = pointFeatures.some((feature) => feature.requestedFeature === "cds");
    const criticalPointTypesComplete = ["cds", "exon", "transcript", "regulatory"].every((type) => completedPointTypes.includes(type));
    if (!codingFeatureFound && (!criticalPointTypesComplete || nearbyResult.status === "rejected")) {
      throw new Error("Ensembl bölge anotasyonu eksik");
    }

    return classifyFunctionalRegion(pointFeatures, nearbyGenes, position);
  } catch {
    return {
      tone: "unavailable",
      detailKey: "regionFetchFailed",
    };
  }
}

async function fetchEnsemblFeatures(chromosome, start, end, featureTypes) {
  const groups = await Promise.allSettled(
    featureTypes.map(async (featureType) => {
      const features = await withSoftTimeout(
        fetchJson(`${ENSEMBL_BASE_URL}/overlap/region/human/${chromosome}:${start}-${end}?feature=${featureType}`),
        FEATURE_REMOTE_TIMEOUT_MS,
        null,
      );
      if (!Array.isArray(features)) {
        throw new Error("Ensembl bölge anotasyonu zaman aşımına uğradı");
      }
      return features.map((feature) => ({ ...feature, requestedFeature: featureType }));
    }),
  );

  const successfulGroups = groups.filter((group) => group.status === "fulfilled");
  if (!successfulGroups.length) {
    throw new Error("Ensembl bölge anotasyonu alınamadı");
  }
  return {
    features: successfulGroups.flatMap((group) => group.value),
    completedTypes: featureTypes.filter((_, index) => groups[index].status === "fulfilled"),
  };
}

function classifyFunctionalRegion(pointFeatures, nearbyGenes, position) {
  const genesAtPoint = nearbyGenes.filter((feature) => featureCoversPosition(feature, position));
  const overlappingGene = bestFunctionalFeature(genesAtPoint, position);
  const regionGeneName = featureDisplayName(overlappingGene || bestFunctionalFeature(nearbyGenes, position));
  const cdsFeature = bestFunctionalFeature(featuresOfType(pointFeatures, "cds", position), position);
  if (cdsFeature) {
    const feature = featureDisplayName(cdsFeature, regionGeneName);
    return {
      tone: "coding",
      detailKey: "codingDetail",
      detailParams: { feature },
    };
  }

  const proteinCodingTranscripts = new Set(
    pointFeatures
      .filter((feature) => feature.requestedFeature === "transcript" && feature.biotype === "protein_coding")
      .map((feature) => feature.id || feature.transcript_id),
  );
  const utrFeature = bestFunctionalFeature(
    featuresOfType(pointFeatures, "exon", position).filter((feature) => proteinCodingTranscripts.has(feature.Parent)),
    position,
  );
  if (utrFeature) {
    const feature = featureDisplayName(utrFeature, regionGeneName);
    return {
      tone: "utr",
      detailKey: "utrDetail",
      detailParams: { feature },
    };
  }

  const exonFeature = bestFunctionalFeature(featuresOfType(pointFeatures, "exon", position), position);
  if (exonFeature) {
    const feature = featureDisplayName(exonFeature, regionGeneName);
    return {
      tone: "exon",
      detailKey: "exonDetail",
      detailParams: { feature },
    };
  }

  const regulatoryPromoter = bestFunctionalFeature(
    pointFeatures.filter(
      (feature) =>
        feature.requestedFeature === "regulatory" &&
        featureCoversPosition(feature, position) &&
        /promoter/i.test(String(feature.feature_type || feature.description || feature.ID || "")),
    ),
    position,
  );
  if (regulatoryPromoter) {
    const feature = featureDisplayName(regulatoryPromoter, regionGeneName);
    return {
      tone: "promoter",
      detailKey: "regulatoryPromoterDetail",
      detailParams: { feature },
    };
  }

  const promoterGene = bestPromoterGene(nearbyGenes, position);
  if (promoterGene) {
    const transcriptFeature = bestFunctionalFeature(featuresOfType(pointFeatures, "transcript", position), position);
    const feature = featureDisplayName(promoterGene);
    return {
      tone: "promoter",
      detailKey: "promoterDetail",
      detailParams: { feature, distance: promoterDistance(promoterGene, position) },
      transcriptFeature: transcriptFeature ? featureDisplayName(transcriptFeature, regionGeneName) : "",
    };
  }

  const transcriptFeature = bestFunctionalFeature(featuresOfType(pointFeatures, "transcript", position), position);
  if (transcriptFeature || overlappingGene) {
    const feature = featureDisplayName(transcriptFeature || overlappingGene, regionGeneName);
    return {
      tone: "intron",
      detailKey: "intronDetail",
      detailParams: { feature },
    };
  }

  const nearestGene = bestFunctionalFeature(nearbyGenes, position);
  if (nearestGene) {
    const feature = featureDisplayName(nearestGene);
    return {
      tone: "intergenic",
      detailKey: "geneDistanceDetail",
      detailParams: { feature, distance: geneDistance(nearestGene, position) },
    };
  }

  return {
    tone: "intergenic",
    detailKey: "nearbyGenePromoterMissing",
  };
}

function regionWithLiteratureContext(region, literature) {
  const promoterNotation = literature?.aliases?.find((alias) => /^-\d+/.test(String(alias.notation || "").trim()));
  if (!promoterNotation || ["coding", "exon", "utr"].includes(region?.tone)) {
    return region;
  }

  return {
    tone: "promoter",
    baseRegion: region,
    literatureNotation: promoterNotation.notation,
  };
}

function featuresOfType(features, requestedFeature, position) {
  return features.filter(
    (feature) => feature.requestedFeature === requestedFeature && featureCoversPosition(feature, position),
  );
}

function featureCoversPosition(feature, position) {
  const start = Number(feature?.start);
  const end = Number(feature?.end);
  return Number.isFinite(start) && Number.isFinite(end) && position >= Math.min(start, end) && position <= Math.max(start, end);
}

function bestFunctionalFeature(features, position) {
  return [...features]
    .filter((feature) => featureCoversPosition(feature, position) || Number.isFinite(Number(feature.start)))
    .sort(
      (a, b) =>
        Number(b.biotype === "protein_coding") - Number(a.biotype === "protein_coding") ||
        featureDistance(a, position) - featureDistance(b, position) ||
        String(featureDisplayName(a)).localeCompare(String(featureDisplayName(b))),
    )[0];
}

function featureDistance(feature, position) {
  if (featureCoversPosition(feature, position)) {
    return 0;
  }
  return Math.min(Math.abs(position - Number(feature.start)), Math.abs(position - Number(feature.end)));
}

function featureDisplayName(feature, fallback = "") {
  return feature?.external_name || feature?.gene_name || feature?.Parent || feature?.ID || feature?.id || fallback;
}

function bestPromoterGene(genes, position) {
  return [...genes]
    .filter((gene) => Number.isFinite(promoterDistance(gene, position)))
    .sort(
      (a, b) =>
        Number(b.biotype === "protein_coding") - Number(a.biotype === "protein_coding") ||
        promoterDistance(a, position) - promoterDistance(b, position) ||
        String(featureDisplayName(a)).localeCompare(String(featureDisplayName(b))),
    )[0];
}

function promoterDistance(gene, position) {
  const start = Number(gene?.start);
  const end = Number(gene?.end);
  const strand = Number(gene?.strand);
  if (!Number.isFinite(start) || !Number.isFinite(end)) {
    return Infinity;
  }

  const tss = strand === -1 ? end : start;
  if (strand === -1) {
    return position > tss && position <= tss + PROMOTER_WINDOW_BP ? position - tss : Infinity;
  }

  return position < tss && position >= Math.max(1, tss - PROMOTER_WINDOW_BP) ? tss - position : Infinity;
}

async function fetchJson(url, timeoutMs = CRITICAL_REMOTE_TIMEOUT_MS) {
  const cacheKey = `json:${url}`;
  if (!requestCache.has(cacheKey)) {
    setBoundedCache(
      requestCache,
      cacheKey,
      fetchWithTimeout(url, {
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
      }, timeoutMs).then(async (response) => {
        if (!response.ok) {
          const payload = await response.json().catch(() => null);
          const code = ["VARIANT_NOT_FOUND", "DBSNP_UNSUPPORTED", "DBSNP_WITHDRAWN", "DBSNP_MERGE_AMBIGUOUS",
            "UPSTREAM_UNAVAILABLE", "UPSTREAM_TIMEOUT", "UPSTREAM_BUSY", "RATE_LIMITED"].includes(payload?.code)
            ? payload.code : response.status === 429 || response.status === 503 ? "UPSTREAM_BUSY" : "UPSTREAM_UNAVAILABLE";
          throw Object.assign(analysisError(code), { status: response.status });
        }
        return response.json();
      }).catch((error) => {
        requestCache.delete(cacheKey);
        throw error;
      }),
    );
  }

  return requestCache.get(cacheKey);
}

function setStatus(message, tone = "") {
  statusLine.setAttribute("role", tone === "error" ? "alert" : "status");
  statusLine.setAttribute("aria-live", tone === "error" ? "assertive" : "polite");
  statusLine.textContent = message;
  statusLine.classList.toggle("status-error", tone === "error");
  statusLine.classList.toggle("status-loading", tone === "loading");
  statusLine.classList.toggle("status-success", tone === "success");
  statusLine.classList.remove("status-not-found", "status-retryable");
}

function resetAnalysisView() {
  currentState = null;
  selectedDesign = null;
  showAllNaturalCandidates = false;
  for (const selector of ["#resultsActions", "#naturalFilters", "#naturalCutLegend", "#naturalScopeNote", "#shareLinkField"]) {
    const node = document.querySelector(selector);
    if (node) node.hidden = true;
  }
  const shareLink = document.querySelector("#shareLinkField");
  if (shareLink) shareLink.value = "";
  setText("#exportStatus", "");
  renderSiteData();
  const featured = document.querySelector("#featuredCandidate");
  if (featured) { featured.hidden = true; featured.innerHTML = ""; }
  const download = document.querySelector("#downloadGelButton");
  if (download) download.disabled = true;
  document.querySelector("#snpTitle").textContent = "";
  document.querySelector("#geneName").textContent = "";
  document.querySelector("#geneName").title = "";
  const regionName = document.querySelector("#regionName");
  regionName.textContent = "";
  regionName.title = "";
  regionName.className = "region-pill";
  document.querySelector("#alleles").textContent = "";
  document.querySelector("#frequencyMeta").textContent = "";
  document.querySelector("#literatureName").textContent = "";
  document.querySelector("#literatureName").title = "";
  document.querySelector("#contextLength").textContent = "";
  document.querySelector("#sourceName").textContent = "";
  const sourceProvenance = document.querySelector("#sourceProvenance");
  sourceProvenance.textContent = "";
  sourceProvenance.hidden = true;
  document.querySelector("#sourceDetail").hidden = true;
  document.querySelector("#sourceToggle").textContent = t("detail");
  document.querySelector("#sourceToggle").setAttribute("aria-expanded", "false");
  document.querySelector("#sequenceBox").innerHTML = "";
  document.querySelector("#naturalResults").innerHTML = `<tr><td class="empty-row" colspan="7">${t("initialEmpty")}</td></tr>`;
  document.querySelector("#oneBaseDesignResults").innerHTML = `<tr><td class="empty-row" colspan="10">${t("initialEmpty")}</td></tr>`;
  document.querySelector("#twoBaseDesignResults").innerHTML = `<tr><td class="empty-row" colspan="10">${t("initialEmpty")}</td></tr>`;
  const canvas = document.querySelector("#gelCanvas");
  if (canvas) {
    canvas.textContent = "";
    canvas.setAttribute("aria-label", t("virtualGel"));
  }
  const ctx = canvas?.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

function alleleSequence(snp, allele) {
  return `${snp.flankLeft}${alleleSequenceValue(snp, allele)}${snp.flankRight}`;
}

function alleleSequenceMap(snp) {
  return new Map((snp.alleles || []).map((allele) => [allele, alleleSequence(snp, allele)]));
}

function alleleSequenceValue(snp, allele) {
  const label = normalizeAlleleLabel(allele);
  if (snp?.alleleSequenceByLabel && Object.prototype.hasOwnProperty.call(snp.alleleSequenceByLabel, label)) {
    return String(snp.alleleSequenceByLabel[label] || "").toUpperCase();
  }
  return alleleSequenceValueFromLabel(label);
}

function alleleSequenceLength(snp, allele) {
  return alleleSequence(snp, allele).length;
}

function referenceSequenceLength(snp) {
  if (Number.isFinite(Number(snp?.referenceSpan))) {
    return snp.flankLeft.length + Number(snp.referenceSpan) + snp.flankRight.length;
  }
  return alleleSequenceLength(snp, snp.referenceAllele || snp.alleles?.[0] || "");
}

function variantRangeForAllele(snp, allele) {
  const start = snp.flankLeft.length;
  const length = alleleSequenceValue(snp, allele).length;
  return { start, end: start + length };
}

function findNaturalRflp(snp, enzymeList) {
  const hits = [];
  const sequencesByAllele = alleleSequenceMap(snp);
  const motifPositionFor = motifPositionCache(sequencesByAllele);

  enzymeList.forEach((enzyme) => {
    const profilesByAllele = new Map(
      snp.alleles.map((allele) => {
        const sequence = sequencesByAllele.get(allele);
        const motifPositions = motifPositionFor(allele, enzyme).filter((position) =>
          cutPairsForMatch(enzyme, position, sequence.length, sequence).length > 0);
        const cutCoordinates = cutCoordinatesForPositions(enzyme, motifPositions, sequence.length, sequence);
        return [allele, {
          sequence,
          motifPositions,
          fragments: fragmentsFromCuts(cutCoordinates, sequence.length),
        }];
      }),
    );
    const profiles = snp.alleles.map((allele) => profilesByAllele.get(allele).fragments.join(","));

    if (new Set(profiles).size === 1) {
      return;
    }

    const variantCutAlleles = snp.alleles.filter((allele) => {
      const profile = profilesByAllele.get(allele);
      return profile.motifPositions.some((position) => motifOverlapsVariant(enzyme, position, snp, allele));
    });
    if (!variantCutAlleles.length || variantCutAlleles.length === snp.alleles.length) {
      return;
    }
    const variantCutAlleleSet = new Set(variantCutAlleles);

    snp.alleles.forEach((allele) => {
      if (!variantCutAlleleSet.has(allele)) {
        return;
      }
      const profile = profilesByAllele.get(allele);
      const variantCuts = profile.motifPositions.filter((position) => motifOverlapsVariant(enzyme, position, snp, allele));
      if (!variantCuts.length) {
        return;
      }
      const nonSnpCuts = profile.motifPositions.filter((position) => !motifOverlapsVariant(enzyme, position, snp, allele));

      variantCuts.forEach((position) => {
        const representativeSegment = profile.sequence.slice(position, position + enzyme.motif.length);
        if (isSnpMaskedByDegeneratePosition(enzyme, position, snp, allele, representativeSegment) || isLowSpecificityNBlockMotif(enzyme, position, snp, allele, representativeSegment)) {
          return;
        }
        hits.push(resultForCut(enzyme, allele, position, profile.sequence.length, "Ayırt edici", profile.sequence, nonSnpCuts));
      });
    });
  });

  return hits
    .filter((hit) => hit.type === "Ayırt edici")
    .sort(
    (a, b) =>
      Number(b.type === "Ayırt edici") - Number(a.type === "Ayırt edici") ||
      (b.priority || 0) - (a.priority || 0) ||
      Number(b.commercial) - Number(a.commercial) ||
      a.enzyme.localeCompare(b.enzyme),
    );
}

function digestProfile(positions) {
  return [...positions].sort((a, b) => a - b).join(",");
}

function motifOverlapsVariant(enzyme, motifPosition, snp, allele) {
  const variant = variantRangeForAllele(snp, allele);
  const motifStart = motifPosition;
  const motifEnd = motifPosition + enzyme.motif.length;
  if (variant.start === variant.end) {
    return motifStart <= variant.start && motifEnd >= variant.start;
  }
  if (!isSingleBaseAlleleSet(snp.alleles, snp.alleleSequenceByLabel)) {
    return motifStart <= variant.end && motifEnd >= variant.start;
  }
  return motifStart < variant.end && motifEnd > variant.start;
}

function isSnpMaskedByDegeneratePosition(enzyme, motifPosition, snp, allele, segment = "") {
  if (!isSingleBaseAlleleSet(snp.alleles, snp.alleleSequenceByLabel)) {
    return false;
  }
  const variant = variantRangeForAllele(snp, allele);
  const motifOffset = variant.start - motifPosition;
  if (motifOffset < 0 || motifOffset >= enzyme.motif.length) {
    return false;
  }

  const matchedMotif = matchedMotifForSegment(enzyme, segment);
  const symbol = matchedMotif[motifOffset];
  const acceptedBases = iupac[symbol] || [];
  return acceptedBases.length > 1 && snp.alleles.length > 0 && snp.alleles.every((candidate) => acceptedBases.includes(alleleSequenceValue(snp, candidate)));
}

function matchedMotifForSegment(enzyme, segment) {
  if (segment && motifMatches(segment, enzyme.motif)) {
    return enzyme.motif;
  }

  const reverseMotif = reverseComplementMotif(enzyme.motif);
  if (segment && reverseMotif !== enzyme.motif && motifMatches(segment, reverseMotif)) {
    return reverseMotif;
  }

  return enzyme.motif;
}

function isLowSpecificityNBlockMotif(enzyme, motifPosition, snp, allele, segment = "") {
  if (!isSingleBaseAlleleSet(snp.alleles, snp.alleleSequenceByLabel)) {
    return false;
  }
  const variant = variantRangeForAllele(snp, allele);
  const motifOffset = variant.start - motifPosition;
  if (motifOffset < 0 || motifOffset >= enzyme.motif.length) {
    return false;
  }

  const matchedMotif = matchedMotifForSegment(enzyme, segment);
  const symbol = matchedMotif[motifOffset];
  const acceptedBases = iupac[symbol] || [];
  if (acceptedBases.length <= 1) {
    return false;
  }

  return /^GGN+CC$/.test(matchedMotif) || /^CCN+GG$/.test(matchedMotif) || /N{4,}/.test(matchedMotif);
}

function resultForCut(enzyme, allele, motifPosition, sequenceLength, type, sequence, nonSnpCuts = []) {
  const motifPositions = (sequence ? findMotifPositions(sequence, enzyme.motif) : [motifPosition])
    .filter((position) => cutPairsForMatch(enzyme, position, sequenceLength, sequence).length > 0);
  const cutPosition = cutCoordinateForMatch(enzyme, motifPosition, sequenceLength, sequence);
  const cutCoordinates = cutCoordinatesForPositions(enzyme, motifPositions, sequenceLength, sequence);
  const matchedSegment = sequence ? sequence.slice(motifPosition, motifPosition + enzyme.motif.length) : "";
  const matchedMotif = matchedMotifForPosition(sequence, motifPosition, enzyme).motif;
  const catalogCaution = catalogCautionKey(enzyme);
  return {
    enzyme: enzyme.name,
    motif: enzyme.motif,
    motifPosition,
    cutPosition,
    sequence,
    cutPositions: motifPositions,
    cutCoordinates,
    cleavageKey: cleavageGeometryKey(enzyme, matchedMotifForPosition(sequence, motifPosition, enzyme).strand),
    matchedSegment,
    highlightedSegment: highlightDegenerateMatch(matchedMotif, matchedSegment),
    matchExplanation: motifExplanation(matchedMotif, matchedSegment),
    supplierText: supplierText(enzyme),
    supplierCodes: enzyme.supplierCodes || [],
    suppliers: enzyme.suppliers || [],
    catalogCaution,
    isomerClass: enzyme.isomerClass || "",
    isomerText: enzyme.isomerText || "Tekil",
    isomerTitle: enzyme.isomerTitle || enzyme.name,
    cutPaletteClass: `cut-palette-${paletteIndex(`${enzyme.name}-${enzyme.motif}`)}`,
    warningClass: nonSnpCuts.length && catalogCaution !== "modificationDependent" ? "multi-cut-warning" : "",
    nonSnpCuts: [...nonSnpCuts],
    sequenceLength,
    priority: enzyme.priority || 0,
    commercial: Boolean(enzyme.commercial),
    allele,
    type,
    position: motifPosition + 1,
    fragments: fragmentsFromCuts(cutCoordinates, sequenceLength),
  };
}

function paletteIndex(value) {
  let hash = 0;
  [...value].forEach((char) => {
    hash = (hash * 31 + char.charCodeAt(0)) % 8;
  });
  return hash;
}

function resultWarningText(result) {
  return result.nonSnpCuts?.length && result.catalogCaution !== "modificationDependent" ? t("multiCutWarning", {
    length: result.sequenceLength,
    count: result.nonSnpCuts.length,
    positions: result.nonSnpCuts.map((position) => position + 1).join(", "),
  }) : "";
}

function catalogCautionKey(enzyme) {
  if (MODIFICATION_DEPENDENT_ENZYMES.has(String(enzyme.name || "").toLowerCase())) return "modificationDependent";
  if (String(enzyme.motif || "").length <= 2) return "shortMotif";
  return enzyme.commercial ? "" : "noCatalogSupplier";
}

function isPrimaryCandidate(result) {
  return Boolean(result.commercial && !result.catalogCaution);
}

function displayedNaturalResults(results) {
  return showAllNaturalCandidates ? results : results.filter(isPrimaryCandidate);
}

function findEngineeredCuts(snp, enzymeList, maxChanges) {
  if (maxChanges === 0) {
    return [];
  }

  const results = [];
  const commercialEnzymes = enzymeList.filter((enzyme) => !catalogCautionKey(enzyme));
  const sequencesByAllele = alleleSequenceMap(snp);

  snp.alleles.forEach((allele) => {
    const sequence = sequencesByAllele.get(allele);
    const variant = variantRangeForAllele(snp, allele);
    const focusStart = variant.start;
    const focusEnd = Math.max(variant.end, variant.start + 1);
    const windowStart = Math.max(0, focusStart - 14);
    const windowEnd = Math.min(sequence.length, focusEnd + 15);
    commercialEnzymes.forEach((enzyme) => {
      const motifLength = enzyme.motif.length;
      const maxStart = windowEnd - motifLength;
      if (maxStart < windowStart) {
        return;
      }
      for (let start = windowStart; start <= maxStart; start += 1) {
        if (!motifOverlapsVariant(enzyme, start, snp, allele)) {
          continue;
        }
        const segment = sequence.slice(start, start + enzyme.motif.length);
        const target = changesToEitherStrandMotif(segment, enzyme);
        const changes = target.changes;
        if (changes.length > 0 && changes.length <= maxChanges) {
          const engineeredProfiles = engineeredProfilesForDesign(snp, sequencesByAllele, allele, start, changes, enzyme);
          const targetProfile = engineeredProfiles.get(allele);
          if (!targetProfile || targetProfile.cutPositions.length !== 1 || targetProfile.cutPositions[0] !== start) {
            continue;
          }
          const hasNonTargetCuts = [...engineeredProfiles.entries()].some(([candidateAllele, profile]) =>
            candidateAllele !== allele && profile.cutPositions.length > 0,
          );
          const hasTargetExtraCuts = targetProfile.cutPositions.some((position) => position !== start);
          if (hasNonTargetCuts || hasTargetExtraCuts) {
            continue;
          }
          const targetBands = fragmentsFromCuts(
            cutCoordinatesForPositions(enzyme, targetProfile.cutPositions, sequence.length, targetProfile.sequence),
            sequence.length,
          );
          const uncutBands = [sequence.length];
          const gelDiscriminates = digestBandsDiffer(targetBands, uncutBands);

          if (gelDiscriminates) {
            results.push({
              enzyme: enzyme.name,
              supplierText: supplierText(enzyme),
              supplierCodes: enzyme.supplierCodes || [],
              suppliers: enzyme.suppliers || [],
              isomerClass: enzyme.isomerClass || "",
              isomerText: enzyme.isomerText || "Tekil",
              isomerTitle: enzyme.isomerTitle || enzyme.name,
              priority: enzyme.priority || 0,
              commercial: Boolean(enzyme.commercial),
              allele,
              changes,
              indelPriority: indelAlleleDesignPriority(snp, allele),
              locus: start + 1,
              motif: buildMutatedMotif(segment, changes),
              targetMotif: target.motif,
              cutProfile: `${targetProfile.cutPositions.length} hedef kesim`,
              score: scoreMismatchCandidate(changes, start, focusStart),
            });
          }
        }
      }
    });
  });

  return dedupeEngineered(results)
    .sort((a, b) =>
      a.changes.length - b.changes.length ||
      (a.indelPriority || 0) - (b.indelPriority || 0) ||
      (b.priority || 0) - (a.priority || 0) ||
      b.score - a.score,
  );
}

function engineeredProfilesForDesign(snp, sequencesByAllele, sourceAllele, sourceStart, sourceChanges, enzyme) {
  const profiles = new Map();
  snp.alleles.forEach((allele) => {
    const sequence = sequencesByAllele.get(allele);
    const absoluteChanges = mapDesignChangesToAllele(snp, sourceAllele, allele, sourceStart, sourceChanges, sequence);
    const engineeredSequence = applyAbsoluteChanges(sequence, absoluteChanges);
    profiles.set(allele, {
      sequence: engineeredSequence,
      changes: absoluteChanges,
      cutPositions: findMotifPositions(engineeredSequence, enzyme.motif),
    });
  });
  return profiles;
}

function mapDesignChangesToAllele(snp, sourceAllele, targetAllele, sourceStart, sourceChanges, targetSequence) {
  return sourceChanges
    .map((change) => {
      const sourcePosition = sourceStart + change.index;
      const targetPosition = mapAllelePosition(snp, sourceAllele, targetAllele, sourcePosition);
      if (targetPosition === null || targetPosition < 0 || targetPosition >= targetSequence.length) {
        return null;
      }
      return {
        index: targetPosition,
        from: targetSequence[targetPosition],
        to: change.to,
      };
    })
    .filter(Boolean);
}

function mapAllelePosition(snp, sourceAllele, targetAllele, sourcePosition) {
  if (sourceAllele === targetAllele) {
    return sourcePosition;
  }

  const sourceVariant = variantRangeForAllele(snp, sourceAllele);
  const targetVariant = variantRangeForAllele(snp, targetAllele);
  if (sourcePosition < sourceVariant.start) {
    return sourcePosition;
  }
  if (sourcePosition >= sourceVariant.end) {
    return targetVariant.end + (sourcePosition - sourceVariant.end);
  }

  const offsetInsideAllele = sourcePosition - sourceVariant.start;
  const targetAlleleLength = targetVariant.end - targetVariant.start;
  return offsetInsideAllele < targetAlleleLength ? targetVariant.start + offsetInsideAllele : null;
}

function changesToEitherStrandMotif(segment, enzyme) {
  const direct = {
    motif: enzyme.motif,
    changes: changesToMotif(segment, enzyme.motif),
  };
  const reverseMotif = reverseComplementMotif(enzyme.motif);
  if (reverseMotif === enzyme.motif) {
    return direct;
  }
  const reverse = {
    motif: reverseMotif,
    changes: changesToMotif(segment, reverseMotif),
  };
  if (reverse.changes.length < direct.changes.length) {
    return reverse;
  }
  return direct;
}

function indelAlleleDesignPriority(snp, allele) {
  if (snp?.variantType !== "indel") {
    return 0;
  }
  const sequence = alleleSequenceValue(snp, allele);
  if (!sequence.length) {
    return 0;
  }
  if (allele === snp.referenceAllele) {
    return 1;
  }
  return sequence.length > 1 ? 2 : 1;
}

function motifPositionCache(sequencesByAllele) {
  const cache = new Map();
  return (allele, enzyme) => {
    const key = `${allele}\u0000${enzyme.name}\u0000${enzyme.motif}`;
    if (!cache.has(key)) {
      cache.set(key, findMotifPositions(sequencesByAllele.get(allele) || "", enzyme.motif));
    }
    return cache.get(key);
  };
}

function buildPrioritizedDesigns(natural, engineered, maxChanges, enzymeList = enzymes) {
  const naturalDesigns = natural
    .filter(isPrimaryCandidate)
    .map((hit) => ({
      id: `natural-${hit.enzyme}-${hit.allele}-${hit.position}`,
      type: "natural",
      enzyme: hit.enzyme,
      groupLabel: t("naturalGroup"),
      allele: hit.allele,
      changeCount: 0,
      changeText: t("noChangeNatural"),
      locusText: t("motifStart", { position: hit.position }),
      scoreText: "Öncelik 1",
      supplierText: hit.supplierText,
      isomerClass: hit.isomerClass,
      isomerText: hit.isomerText,
      isomerTitle: hit.isomerTitle,
      commercial: hit.commercial,
      priority: hit.priority || 0,
      motif: hit.motif,
    }));

  const engineeredDesigns = engineered
    .filter((result) => result.changes.length <= maxChanges)
    .filter((result) => result.commercial)
    .map((result) => ({
      id: `engineered-${result.enzyme}-${result.allele}-${result.locus}-${result.motif}-${result.changeText || result.changes.map((change) => `${change.index}${change.to}`).join("_")}`,
      type: "engineered",
      enzyme: result.enzyme,
      groupLabel: `${result.changes.length} ${t("baseUnit")}`,
      allele: result.allele,
      changeCount: result.changes.length,
      locus: result.locus,
      changes: result.changes,
      changeText: result.changes
        .map((change) => `${change.from}${result.locus + change.index}${change.to}`)
        .join(", "),
      scoreText: `${result.score}/100`,
      supplierText: result.supplierText,
      supplierCodes: result.supplierCodes || [],
      suppliers: result.suppliers || [],
      isomerClass: result.isomerClass,
      isomerText: result.isomerText,
      isomerTitle: result.isomerTitle,
      commercial: result.commercial,
      priority: result.priority || 0,
      indelPriority: result.indelPriority || 0,
      cutPaletteClass: `cut-palette-${paletteIndex(`${result.enzyme}-${result.motif}`)}`,
      motif: result.motif,
      enzymeMotif: result.targetMotif || result.motif,
    }));

  const distinctEngineeredDesigns = collapseIsomerDesigns(engineeredDesigns, enzymeList);

  const naturalTop = naturalDesigns
    .sort((a, b) => (b.priority || 0) - (a.priority || 0) || a.enzyme.localeCompare(b.enzyme))
    .slice(0, 36);
  const oneBaseTop = distinctEngineeredDesigns
    .filter((design) => design.changeCount === 1)
    .sort((a, b) =>
      (a.indelPriority || 0) - (b.indelPriority || 0) ||
      (b.priority || 0) - (a.priority || 0) ||
      scoreValue(b) - scoreValue(a),
    )
    .slice(0, 60);
  const twoBaseTop = distinctEngineeredDesigns
    .filter((design) => design.changeCount === 2)
    .sort((a, b) =>
      (a.indelPriority || 0) - (b.indelPriority || 0) ||
      (b.priority || 0) - (a.priority || 0) ||
      scoreValue(b) - scoreValue(a),
    )
    .slice(0, maxChanges >= 2 ? 60 : 0);

  return [...naturalTop, ...oneBaseTop, ...twoBaseTop];
}

function collapseIsomerDesigns(designs, enzymeList) {
  const enzymeByNameAndMotif = new Map(enzymeList.map((enzyme) =>
    [`${enzyme.name}\u0000${enzyme.motif}`, enzyme]));
  const enzymeByName = new Map(enzymeList.map((enzyme) => [enzyme.name, enzyme]));
  const groups = new Map();
  designs.forEach((design) => {
    const enzyme = enzymeByNameAndMotif.get(`${design.enzyme}\u0000${design.enzymeMotif}`)
      || enzymeByNameAndMotif.get(`${design.enzyme}\u0000${design.motif}`)
      || enzymeByName.get(design.enzyme);
    const reverseMotif = enzyme ? reverseComplementMotif(enzyme.motif) : "";
    const orientation = enzyme && reverseMotif !== enzyme.motif && design.enzymeMotif === reverseMotif ? "-" : "+";
    const cutOffset = enzyme ? cleavageGeometryKey(enzyme, orientation) : design.enzyme;
    const key = JSON.stringify([
      enzyme ? canonicalMotif(enzyme.motif) : design.enzyme,
      cutOffset,
      design.allele,
      design.locus,
      design.motif,
      design.changes.map((change) => [change.index, change.from, change.to]),
    ]);
    if (!groups.has(key)) {
      groups.set(key, {
        ...design,
        enzymeNames: [design.enzyme],
        supplierCodes: [...design.supplierCodes],
        suppliers: [...design.suppliers],
      });
      return;
    }
    const group = groups.get(key);
    if (!group.enzymeNames.includes(design.enzyme)) group.enzymeNames.push(design.enzyme);
    mergeCatalogSuppliers(group, design);
    group.commercial ||= design.commercial;
    group.priority = Math.max(group.priority, design.priority);
  });
  return [...groups.values()];
}

function findMotifPositions(sequence, motif) {
  const positions = [];
  const reverseMotif = reverseComplementMotif(motif);
  for (let index = 0; index <= sequence.length - motif.length; index += 1) {
    const segment = sequence.slice(index, index + motif.length);
    if (motifMatches(segment, motif) || (reverseMotif !== motif && motifMatches(segment, reverseMotif))) {
      positions.push(index);
    }
  }
  return [...new Set(positions)];
}

function matchedMotifForPosition(sequence, motifPosition, enzyme) {
  const segment = sequence ? sequence.slice(motifPosition, motifPosition + enzyme.motif.length) : "";
  if (segment && motifMatches(segment, enzyme.motif)) {
    return { motif: enzyme.motif, strand: "+" };
  }

  const reverseMotif = reverseComplementMotif(enzyme.motif);
  if (segment && reverseMotif !== enzyme.motif && motifMatches(segment, reverseMotif)) {
    return { motif: reverseMotif, strand: "-" };
  }

  return { motif: enzyme.motif, strand: "+" };
}

function cleavageOffsets(enzyme, strand = "+") {
  if (enzyme?.cleavageAvailable === false || !Array.isArray(enzyme?.cutPairs)) return [];
  // EMBOSS numbers residues ... -2, -1, 1, 2 ... with no zero. Convert
  // residue positions to interbase offsets measured from the motif start.
  const interbase = (cut) => cut < 0 ? cut + 1 : cut;
  return enzyme.cutPairs.map(([top, bottom]) => {
    if (!Number.isSafeInteger(top) || !Number.isSafeInteger(bottom) || top === 0 || bottom === 0) return null;
    const first = interbase(top);
    const second = interbase(bottom);
    return strand === "-"
      ? [enzyme.motif.length - second, enzyme.motif.length - first]
      : [first, second];
  }).filter(Boolean);
}

function cleavageGeometryKey(enzyme, strand = "+") {
  const pairs = cleavageOffsets(enzyme, strand).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return pairs.length ? JSON.stringify(pairs) : `unknown:${enzyme.name}`;
}

function cutPairsForMatch(enzyme, motifPosition, sequenceLength, sequence) {
  const matched = matchedMotifForPosition(sequence, motifPosition, enzyme);
  return cleavageOffsets(enzyme, matched.strand)
    .map(([top, bottom]) => [motifPosition + top, motifPosition + bottom])
    // A double-strand break requires both strand cuts within the supplied window.
    .filter(([top, bottom]) => top >= 0 && top <= sequenceLength && bottom >= 0 && bottom <= sequenceLength);
}

function cutCoordinateForMatch(enzyme, motifPosition, sequenceLength, sequence) {
  return cutPairsForMatch(enzyme, motifPosition, sequenceLength, sequence)[0]?.[0] ?? null;
}

function cutCoordinatesForPositions(enzyme, motifPositions, sequenceLength, sequence) {
  return motifPositions.flatMap((position) =>
    cutPairsForMatch(enzyme, position, sequenceLength, sequence).map(([top]) => top));
}

function motifMatches(segment, motif) {
  return [...motif].every((symbol, index) => iupac[symbol].includes(segment[index]));
}

function reverseComplementMotif(motif) {
  return [...motif]
    .reverse()
    .map((symbol) => complement[symbol] || symbol)
    .join("");
}

function withIsomerMetadata(enzymeList) {
  const groups = new Map();
  enzymeList.forEach((enzyme) => {
    const key = isomerKey(enzyme);
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(enzyme.name);
  });

  let colorIndex = 0;
  const colorByKey = new Map();
  return enzymeList.map((enzyme) => {
    const key = isomerKey(enzyme);
    const names = groups.get(key) || [enzyme.name];
    if (names.length > 1 && !colorByKey.has(key)) {
      colorByKey.set(key, colorIndex % 18);
      colorIndex += 1;
    }

    return {
      ...enzyme,
      isomerClass: names.length > 1 ? `iso-group iso-${colorByKey.get(key)}` : "",
      isomerText: names.length > 1 ? `${names.length} izoşizomer` : "Tekil",
      isomerTitle: names.join(", "),
    };
  });
}

function isomerKey(enzyme) {
  const motif = canonicalMotif(enzyme.motif);
  const strand = motif === enzyme.motif ? "+" : "-";
  return `${motif}|${cleavageGeometryKey(enzyme, strand)}`;
}

function canonicalMotif(motif) {
  const reverseMotif = reverseComplementMotif(motif);
  return motif.localeCompare(reverseMotif) <= 0 ? motif : reverseMotif;
}

function changesToMotif(segment, motif) {
  const changes = [];
  [...motif].forEach((symbol, index) => {
    if (!iupac[symbol].includes(segment[index])) {
      changes.push({ index, from: segment[index], to: iupac[symbol][0] });
    }
  });
  return changes;
}

function overlapsSnp(start, length, snpIndex) {
  return snpIndex >= start && snpIndex < start + length;
}

function buildMutatedMotif(segment, changes) {
  const chars = [...segment];
  changes.forEach((change) => {
    chars[change.index] = change.to;
  });
  return chars.join("");
}

function applyWindowChanges(sequence, start, changes) {
  const chars = [...sequence];
  changes.forEach((change) => {
    chars[start + change.index] = change.to;
  });
  return chars.join("");
}

function applyAbsoluteChanges(sequence, changes) {
  const chars = [...sequence];
  changes.forEach((change) => {
    chars[change.index] = change.to;
  });
  return chars.join("");
}

function scoreMismatchCandidate(changes, start, snpIndex) {
  // Preserve the existing window-anchor heuristic. This is not a designed
  // primer, a 3′-end assessment, or a thermodynamic score.
  const windowAnchorDistance = Math.abs(start + 18 - snpIndex);
  const changePenalty = changes.length * 11;
  const distanceBonus = windowAnchorDistance >= 2 && windowAnchorDistance <= 10 ? 18 : 4;
  return Math.max(42, 92 + distanceBonus - changePenalty - Math.min(20, windowAnchorDistance));
}

function dedupeEngineered(results) {
  const seen = new Set();
  return results.filter((result) => {
    const key = `${result.enzyme}-${result.allele}-${result.locus}-${result.motif}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function alleleListHtml(alleles, frequencyModel) {
  return (alleles || [])
    .map((allele) => alleleWithFrequencyHtml(allele, frequencyModel))
    .join(" / ");
}

function alleleWithFrequencyHtml(allele, frequencyModel) {
  const normalizedAllele = String(allele || "").toUpperCase();
  const entry = frequencyModel?.values?.[normalizedAllele];
  const hasFrequency = isValidFrequencyEntry(entry);
  const percent = hasFrequency ? Number(entry.percent) : NaN;
  const isRare = hasFrequency && percent < RARE_ALLELE_PERCENT_THRESHOLD;
  const classes = ["allele-frequency"];
  if (!hasFrequency) classes.push("is-missing");
  if (isRare) classes.push("is-rare");

  const percentLabel = hasFrequency ? formatFrequencyPercent(percent) : "—";
  const title = hasFrequency
    ? [
        t(entry.count == null ? "frequencySourceRatio" : "frequencySource", {
          source: frequencyModel.source || "NCBI",
          count: formatCount(entry.count),
          total: formatCount(entry.total),
        }),
        isRare ? t("frequencyRare", { threshold: formatFrequencyPercent(RARE_ALLELE_PERCENT_THRESHOLD) }) : "",
      ].filter(Boolean).join("; ")
    : t("frequencyMissing");

  return `<span class="${classes.join(" ")}" title="${escapeHtml(title)}"><span class="allele-base">${escapeHtml(normalizedAllele)}</span> <span class="allele-percent">(${escapeHtml(percentLabel)})</span></span>`;
}

function formatFrequencyPercent(percent) {
  const tiny = percent > 0 && percent < 0.01;
  const value = tiny ? 0.01 : percent;
  const label = new Intl.NumberFormat(currentLanguage === "tr" ? "tr-TR" : "en-US", {
    style: "percent", maximumFractionDigits: value < 1 ? 2 : 1,
  }).format(value / 100);
  return tiny ? `<${label}` : label;
}

function formatCount(value) {
  if (value == null || value === "") return "—";
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString(currentLanguage === "tr" ? "tr-TR" : "en-US") : "—";
}

function frequencyMetaHtml(snp) {
  const model = snp?.alleleFrequencies;
  const hasValues = Object.values(model?.values || {}).some(isValidFrequencyEntry);
  if (!hasValues) return escapeHtml(t("frequencyMissing"));
  const basis = model.basis === "reported_ratio" ? t("frequencyRatioBasis") : t("frequencyCountBasis");
  const recordLink = /^rs\d{1,12}$/i.test(String(snp.id || ""))
    ? ` · <a href="https://www.ncbi.nlm.nih.gov/snp/${encodeURIComponent(snp.id)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t("frequencyOpenNcbi"))} ↗</a>`
    : "";
  return `<span title="${escapeHtml(t("frequencyCohortNote"))}">${escapeHtml(model.source || "NCBI dbSNP")} · n=${escapeHtml(formatCount(model.total))} · ${escapeHtml(basis)}</span>${recordLink}`;
}

function renderSnp(snp) {
  document.querySelector("#snpTitle").textContent = variantDisplayId(snp);
  const geneName = document.querySelector("#geneName");
  geneName.textContent = geneDisplayText(snp);
  geneName.title = geneDisplayTitle(snp);
  renderRegion(snp.region);
  const alleleSummary = snp.referenceAllele
    ? t("alleleSummary", {
        display: alleleListHtml(snp.displayAlleles || snp.alleles, snp.alleleFrequencies),
        reference: escapeHtml(snp.referenceAllele),
        alternate: (snp.alternateAlleles || snp.alleles.slice(1)).map(escapeHtml).join(" / "),
      })
    : alleleListHtml(snp.alleles, snp.alleleFrequencies);
  const sourceNote = alleleSourceText(snp);
  document.querySelector("#alleles").innerHTML = alleleSummary + (sourceNote
    ? `<small class="allele-source-note${snp.alleleSource === "dbsnp" ? "" : " is-fallback"}">${escapeHtml(sourceNote)}</small>` : "");
  document.querySelector("#frequencyMeta").innerHTML = frequencyMetaHtml(snp);
  document.querySelector("#literatureName").textContent = literatureText(snp.literature);
  document.querySelector("#literatureName").title = literatureTitle(snp.literature);
  document.querySelector("#contextLength").textContent = t("sequenceContext", { count: referenceSequenceLength(snp) });
  document.querySelector("#sourceName").textContent = variantSourceText(snp);
  const sourceProvenance = document.querySelector("#sourceProvenance");
  sourceProvenance.textContent = variantProvenanceText(snp);
  sourceProvenance.hidden = !sourceProvenance.textContent;
  document.querySelector("#sourceDetail").hidden = true;
  document.querySelector("#sourceToggle").textContent = t("detail");
  document.querySelector("#sequenceBox").innerHTML = `${escapeHtml(snp.flankLeft)}<span class="base-snp">[${(snp.displayAlleles || snp.alleles).map(escapeHtml).join("/")}]</span>${escapeHtml(snp.flankRight)}`;
}

function renderRegion(region) {
  const regionName = document.querySelector("#regionName");
  if (!regionName) {
    return;
  }

  regionName.textContent = regionLabel(region);
  regionName.title = regionDetail(region) || t("noLocationTitle");
  regionName.className = `region-pill region-${region?.tone || "neutral"}`;
}

function regionLabel(region) {
  if (!region) {
    return t("noLocation");
  }
  if (region.tone === "coding") return t("regionCoding");
  if (region.tone === "exon") return t("regionExon");
  if (region.tone === "utr") return t("regionUtr");
  if (region.tone === "intron") return t("regionIntron");
  if (region.tone === "promoter") return t("regionPromoter");
  if (region.tone === "intergenic") return t("regionIntergenic");
  if (region.tone === "unavailable") return t("regionUnavailable");
  return t("regionUnknown");
}

function regionDetail(region) {
  if (!region) return "";
  if (region.literatureNotation) {
    const detail = regionDetail(region.baseRegion);
    return t("literatureRegionDetail", {
      notation: region.literatureNotation,
      label: regionLabel(region.baseRegion),
      detail: detail ? ` (${detail})` : "",
    });
  }
  if (region.detailKey) {
    return t(region.detailKey, {
      ...region.detailParams,
      feature: region.detailParams?.feature || t("relevantGene"),
      note: region.transcriptFeature ? t("transcriptNote", { feature: region.transcriptFeature }) : "",
    });
  }
  return region.detail || "";
}

function variantDisplayId(snp) {
  return snp.isCustom ? t("customSnp") : snp.id;
}

function alleleSourceText(snp) {
  if (snp.mergedFrom) {
    return t("alleleSource_dbsnp_merged", { requested: snp.mergedFrom, resolved: snp.id });
  }
  if (snp.alleleSource === "ensembl_fallback" && snp.alleleFallbackReason === "DBSNP_UNSUPPORTED") {
    return t("alleleSource_ensembl_unsupported");
  }
  return snp.alleleSource && snp.alleleSource !== "custom" ? t(`alleleSource_${snp.alleleSource}`) : "";
}

function variantSourceText(snp) {
  if (snp.isCustom) return t("localUserSequence");
  const source = snp.sourceParts?.map((part) => t(part.key, {
    ...part.params,
    regionSource: part.includeRegion && regionDetail(snp.region)
      ? `; ${t("sourceRegion", { label: regionLabel(snp.region), detail: regionDetail(snp.region) })}` : "",
  }).replace(/;\s*$/, "")).join("; ") || snp.source || t("localExample");
  if (snp.mergedFrom || snp.alleleSource === "ensembl_fallback") {
    return `${alleleSourceText(snp)} ${source}`;
  }
  return snp.usedOfflineFallback ? `${source}; ${t("liveSourceUnavailable")}` : source;
}

function variantProvenanceText(snp) {
  const { dbsnp, ensemblVariant, ensemblSequence } = snp.provenance || {};
  return [
    [dbsnp, "sourceDbsnpBuild", { build: dbsnp?.build || "—" }],
    [ensemblVariant, "sourceEnsemblVariantRelease", { release: ensemblVariant?.releases?.join(" / ") || "—" }],
    [ensemblSequence, "sourceEnsemblSequenceRelease", { release: ensemblSequence?.releases?.join(" / ") || "—" }],
  ].filter(([record]) => record?.retrievedAtUtc).map(([record, key, params]) => (
    `${t(key, params)}. ${t("sourceRetrievedAt", { date: record.retrievedAtUtc })}.`
  )).join(" ");
}

function geneDisplayText(snp) {
  if (snp.isCustom) return t("localUserSequence");
  const gene = snp.gene || t("geneNotFound");
  const literatureName = literatureGeneName(snp.literature, gene);
  if (isGeneNotFound(gene)) {
    return literatureName || t("geneNotFound");
  }
  if (!literatureName) {
    return gene;
  }
  return `${gene}/${literatureName}`;
}

function geneDisplayTitle(snp) {
  if (snp.isCustom) return "";
  const gene = snp.gene || t("geneNotFound");
  const literatureName = literatureGeneName(snp.literature, gene);
  if (isGeneNotFound(gene) && literatureName) {
    return t("geneTitleLiterature", { name: literatureName });
  }
  if (!literatureName) {
    return "";
  }
  return t("geneTitleCombined", { gene, name: literatureName });
}

function isGeneNotFound(gene) {
  return normalizeNameForComparison(gene) === normalizeNameForComparison(translations.tr.geneNotFound) ||
    normalizeNameForComparison(gene) === normalizeNameForComparison(translations.en.geneNotFound);
}

function literatureGeneName(literature, gene) {
  const candidates = [...new Set((literature?.aliases || []).map((alias) => alias.gene).filter(Boolean))];
  if (!candidates.length) {
    return "";
  }

  const normalizedGene = normalizeNameForComparison(gene);
  return candidates.find((candidate) => normalizeNameForComparison(candidate) !== normalizedGene) || "";
}

function normalizeNameForComparison(value) {
  return String(value).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function literatureText(literature) {
  if (!literature) {
    return t("pubmedUnavailable");
  }
  if (!literature.aliases?.length) {
    return literature.count ? t("shortNameMissing") : t("noPubmed");
  }
  return literature.aliases.map((alias) => alias.label).join(" | ");
}

function literatureTitle(literature) {
  if (!literature?.aliases?.length) {
    return "";
  }
  return literature.aliases
    .map((alias) => `PMID ${alias.pmid}: ${alias.title}`)
    .join("\n");
}

function motifExplanation(motif, segment) {
  if (!segment) {
    return "";
  }
  return [...motif]
    .map((symbol, index) => `${symbol}=${iupac[symbol].join("/")}; ${segment[index]}`)
    .join(" | ");
}

function highlightDegenerateMatch(motif, segment) {
  if (!segment) {
    return "";
  }
  return [...segment]
    .map((base, index) => (iupac[motif[index]]?.length > 1 ? `[${base}]` : base))
    .join("");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => (
    {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;",
    }[char]
  ));
}

function naturalCutSequenceMap(result, snp) {
  if (!result.sequence || !snp) {
    return "";
  }

  const variantRange = variantRangeForAllele(snp, result.allele);
  const motifLength = result.motif.length;
  const cutStarts = result.cutPositions?.length ? result.cutPositions : [result.motifPosition];
  const extraStarts = cutStarts.filter((position) => !motifOverlapsVariant(result, position, snp, result.allele));
  const motifIntervals = cutStarts.map((position) => ({
    start: position,
    end: position + motifLength,
    isSnpCut: motifOverlapsVariant(result, position, snp, result.allele),
  }));

  const sequenceHtml = [...result.sequence]
    .map((base, index) => {
      const overlaps = motifIntervals.filter((interval) => index >= interval.start && index < interval.end);
      const indexInVariant = variantRange.start === variantRange.end
        ? index === variantRange.start
        : index >= variantRange.start && index < variantRange.end;
      if (!overlaps.length && !indexInVariant) {
        return escapeHtml(base);
      }

      const classes = ["cut-base"];
      const isSnpSite = overlaps.some((interval) => interval.isSnpCut);
      const isExtraSite = overlaps.some((interval) => !interval.isSnpCut);
      if (isSnpSite) classes.push("cut-polymorphic-site");
      if (isExtraSite) classes.push("cut-extra-site");
      if (indexInVariant) classes.push("cut-snp-base");

      const labels = overlaps.map((interval) =>
        `${interval.isSnpCut ? t("polymorphicMotif") : t("extraCut")} ${interval.start + 1}-${interval.end}`,
      );
      const title = labels.length ? labels.join(" | ") : t("snpBase");
      return `<span class="${classes.join(" ")}" title="${escapeHtml(title)}">${escapeHtml(base)}</span>`;
    })
    .join("");

  const extraText = extraStarts.length
    ? t("extraCutStarts", { positions: extraStarts.map((position) => position + 1).join(", ") })
    : t("noExtraCut");

  return `<div class="natural-cut-map">
    <div class="cut-map-head">
      <strong>${t("cutSequence")}</strong>
      <span>${escapeHtml(t("allele", { allele: result.allele }))} | ${escapeHtml(extraText)}</span>
    </div>
    <div class="cut-map-legend">
      <span><i class="legend-snp"></i>${t("polymorphicMotif")}</span>
      <span><i class="legend-extra"></i>${t("nonSnpExtraCut")}</span>
    </div>
    <div class="cut-sequence">${sequenceHtml}</div>
  </div>`;
}

function isomerBadge(result) {
  const title = result.isomerTitle || result.enzyme;
  const text = isomerText(result.isomerText);
  const className = result.isomerClass ? "isomer-badge grouped" : "isomer-badge";
  return `<span class="${escapeHtml(className)}" title="${escapeHtml(title)}">${escapeHtml(text)}</span>`;
}

function isomerText(value) {
  if (!value || value === "Tekil") {
    return t("single");
  }
  const match = String(value).match(/^(\d+)\s+izoşizomer$/i);
  return match ? `${match[1]} ${currentLanguage === "en" ? "isoschizomers" : "izoşizomer"}` : value;
}

function resultTypeText(value) {
  return value === "Ayırt edici" ? t("discriminatory") : value;
}

function alleleFrequencyPercent(allele, snp = currentState?.snp) {
  const entry = snp?.alleleFrequencies?.values?.[String(allele || "").toUpperCase()];
  return isValidFrequencyEntry(entry) ? Number(entry.percent) : -Infinity;
}

function compareByAlleleFrequency(left, right, snp) {
  const leftPercent = alleleFrequencyPercent(left.allele, snp);
  const rightPercent = alleleFrequencyPercent(right.allele, snp);
  const leftMissing = !Number.isFinite(leftPercent);
  const rightMissing = !Number.isFinite(rightPercent);
  if (leftMissing !== rightMissing) {
    return leftMissing ? 1 : -1;
  }
  if (!leftMissing && rightPercent !== leftPercent) {
    return rightPercent - leftPercent;
  }
  return String(left.allele || "").localeCompare(String(right.allele || ""));
}

function groupNaturalResults(results, snp = currentState?.snp) {
  const byEnzyme = new Map();
  results.forEach((result) => {
    const key = JSON.stringify([result.enzyme, result.motif]);
    if (!byEnzyme.has(key)) byEnzyme.set(key, []);
    byEnzyme.get(key).push(result);
  });

  const groups = new Map();
  byEnzyme.forEach((enzymeResults) => {
    // Isoschizomers are collapsed only when their allele-specific digest
    // profiles agree. Recognition alone does not imply the same cut position.
    const signature = JSON.stringify([
      canonicalMotif(enzymeResults[0].motif),
      enzymeResults[0].catalogCaution || "",
      Boolean(enzymeResults[0].commercial),
      enzymeResults.map((result) => [
        result.allele,
        result.motifPosition,
        [...result.cutPositions].sort((a, b) => a - b),
        [...result.cutCoordinates].sort((a, b) => a - b),
        result.cleavageKey || "",
        result.fragments,
        result.matchedSegment,
        result.type,
      ]).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    ]);
    if (!groups.has(signature)) {
      groups.set(signature, {
        representative: enzymeResults[0],
        results: enzymeResults,
        enzymeNames: [],
        supplierCodes: [],
        suppliers: [],
        commercial: false,
      });
    }
    const group = groups.get(signature);
    const enzyme = enzymeResults[0];
    if (!group.enzymeNames.includes(enzyme.enzyme)) group.enzymeNames.push(enzyme.enzyme);
    mergeCatalogSuppliers(group, enzyme);
    group.commercial ||= enzyme.commercial;
  });

  return [...groups.values()].map((group) => {
    group.results.sort((left, right) => compareByAlleleFrequency(left, right, snp));
    group.representative = group.results[0] || group.representative;
    return group;
  });
}

function groupedEnzymeLabel(result) {
  return (result.enzymeNames?.length ? result.enzymeNames : [result.enzyme]).join(" / ");
}

function groupedIsomerBadge(result, enzymeNames) {
  return isomerBadge({
    ...result,
    isomerText: enzymeNames.length > 1 ? `${enzymeNames.length} izoşizomer` : "Tekil",
    isomerTitle: enzymeNames.join(" / "),
  });
}

function naturalGroupClasses(group) {
  const representative = group.representative;
  const classes = [
    representative.isomerClass,
    group.results.some((result) => result.warningClass) ? "multi-cut-warning" : "",
    representative.cutPaletteClass,
  ];
  return classes.filter(Boolean).join(" ");
}

function naturalGroupTitle(group) {
  return [group.enzymeNames.join(" / "), ...new Set(group.results.flatMap((result) => [resultWarningText(result), result.matchExplanation].filter(Boolean)))]
    .join("\n");
}

function naturalGroupAllelesHtml(group) {
  const alleles = [...new Set(group.results.map((result) => result.allele))];
  return `<div class="allele-tag-list">${alleles
    .map((allele, index) => `${index ? '<span class="allele-separator">/</span>' : ""}<span class="tag">${escapeHtml(allele)}</span>`)
    .join("")}</div>`;
}

function naturalGroupMatchHtml(group) {
  const matches = [...new Set(group.results.map((result) => result.highlightedSegment).filter(Boolean))];
  if (!matches.length) {
    return "-";
  }
  if (matches.length <= 2) {
    return matches.map((match) => escapeHtml(match)).join(" / ");
  }
  return `${matches.length} ${t("thMatch").toLowerCase()}`;
}

function chooseFeaturedDesign(state) {
  if (!state) return null;
  const natural = (state.natural || []).filter(isPrimaryCandidate);
  const extraCutsByEnzyme = new Map();
  const keyFor = (hit) => `${hit.enzyme}\u0000${hit.motif}`;
  natural.forEach((hit) => extraCutsByEnzyme.set(keyFor(hit),
    Math.max(extraCutsByEnzyme.get(keyFor(hit)) || 0, hit.nonSnpCuts?.length || 0)));
  const extraCuts = (hit) => extraCutsByEnzyme.get(keyFor(hit)) || 0;
  const firstNatural = [...natural].sort((a, b) =>
    extraCuts(a) - extraCuts(b) || (b.priority || 0) - (a.priority || 0) ||
    a.enzyme.localeCompare(b.enzyme) || String(a.allele).localeCompare(String(b.allele)))[0];
  if (firstNatural) return {
    ...firstNatural, type: "natural", id: `featured-natural-${firstNatural.enzyme}`,
    extraCutCount: extraCuts(firstNatural),
  };
  return [...(state.prioritized || [])].filter((design) => design.commercial && design.type === "engineered")
    .sort((a, b) => a.changeCount - b.changeCount || scoreValue(b) - scoreValue(a) ||
      (b.priority || 0) - (a.priority || 0) || a.enzyme.localeCompare(b.enzyme))[0] || null;
}

function renderFeaturedCandidate(state) {
  const container = document.querySelector("#featuredCandidate");
  if (!container) return;
  const design = chooseFeaturedDesign(state);
  const download = document.querySelector("#downloadGelButton");
  if (download) download.disabled = !state;
  container.hidden = !design;
  if (!design) { container.innerHTML = ""; return; }
  const fragments = state.snp.alleles.map((allele) => {
    const bands = bandsForSelectedDesign(state.snp, allele, design, alleleSequenceLength(state.snp, allele), state);
    return `<span><strong>${escapeHtml(t("allele", { allele }))}</strong>: ${escapeHtml(bands.join(" / "))} bp</span>`;
  }).join("");
  const enzymeNames = design.enzymeNames || [design.enzyme];
  container.innerHTML = `<div class="candidate-head"><div><p class="eyebrow">${t("featuredTitle")}</p>
    <h2 class="candidate-enzyme">${enzymeNamesHtml(enzymeNames)}</h2></div><span class="tag candidate-motif">${escapeHtml(design.motif)}</span></div>
    <p class="candidate-basis">${t(design.type === "natural" ? "featuredNaturalBasis" : "featuredEngineeredBasis")}</p>
    <dl class="candidate-details"><div><dt>${t("featuredSuppliers")}</dt><dd>${escapeHtml(supplierListText(design) || "—")}</dd></div>
    <div><dt>${t("featuredFragments")}</dt><dd class="candidate-fragments">${fragments}</dd></div></dl>
    ${design.extraCutCount ? `<p class="candidate-warning">${t("featuredAdditionalCuts", { count: design.extraCutCount })}</p>` : ""}
    <p class="simulation-note">${t("featuredCaution")}</p><div class="candidate-actions"><button class="secondary-action" type="button" data-preview-candidate>${t("showVirtualGel")}</button></div>`;
}

function enzymeNamesHtml(names) {
  return names.map((name) => `<span class="enzyme-name">${escapeHtml(name)}</span>`).join('<span class="enzyme-separator"> / </span>');
}

function naturalGroupDetailHtml(group) {
  const caution = group.representative.catalogCaution;
  const dependent = caution === "modificationDependent";
  return `<p class="catalog-detail"><strong>${t("featuredSuppliers")}:</strong> ${escapeHtml(supplierListText(group) || "—")}
    ${caution ? `<span class="warning-chip">${t(caution)}</span>` : ""}</p>
    <div class="allele-detail-stack">${group.results
    .map(
      (result) => `<section class="allele-detail-card ${[result.warningClass, result.cutPaletteClass].filter(Boolean).join(" ")}">
        <div class="allele-detail-title">
          <span class="tag">${escapeHtml(t("allele", { allele: result.allele }))}</span>
          <strong>${escapeHtml(group.enzymeNames.join(" / "))} ${escapeHtml(result.motif)}</strong>
        </div>
        <div class="detail-grid">
          <span><strong>${t("type")}</strong>${escapeHtml(dependent ? t("modificationDependent") : resultTypeText(result.type))}${result.warningClass ? `<span class="warning-chip">${t("extraCut")}</span>` : ""}</span>
          <span><strong>${t("position")}</strong>${escapeHtml(result.position)}</span>
          ${dependent ? "" : `<span><strong>${t("windowFragments")}</strong>${escapeHtml(result.fragments.join(" bp / "))} bp</span>`}
        </div>
        ${dependent ? "" : naturalCutSequenceMap(result, currentState?.snp)}
      </section>`,
    )
    .join("")}</div>`;
}

function renderNatural(results) {
  const body = document.querySelector("#naturalResults");
  const allGroups = groupNaturalResults(results);
  const groups = showAllNaturalCandidates ? allGroups : allGroups.filter((group) => isPrimaryCandidate(group.representative));
  const filters = document.querySelector("#naturalFilters");
  const toggle = document.querySelector("#showAllNatural");
  if (filters) filters.hidden = !results.length;
  if (toggle) {
    toggle.textContent = t(showAllNaturalCandidates ? "showPrimaryNatural" : "showAllNatural");
    toggle.setAttribute("aria-pressed", String(showAllNaturalCandidates));
    toggle.disabled = groups.length === allGroups.length && !showAllNaturalCandidates;
  }
  setText("#naturalCount", t("naturalCount", { visible: groups.length, total: allGroups.length }));
  const legend = document.querySelector("#naturalCutLegend");
  if (legend) legend.hidden = !groups.some((group) => group.results.some((hit) => hit.warningClass));
  const scope = document.querySelector("#naturalScopeNote");
  if (scope) scope.hidden = !showAllNaturalCandidates || !groups.some((group) => group.representative.catalogCaution);
  if (!groups.length) {
    body.innerHTML = `<tr><td class="empty-row" colspan="7">${t(results.length ? "noPrimaryNatural" : "noNatural")}</td></tr>`;
    return;
  }

  body.innerHTML = groups
    .map(
      (group, index) => {
        const result = group.representative;
        const rowClass = naturalGroupClasses(group);
        const title = [naturalGroupTitle(group), result.catalogCaution === "modificationDependent" ? t("modificationDependent") : ""]
          .filter(Boolean).join(" | ");
        const detailId = `natural-detail-${index}`;
        return `<tr class="natural-group-row ${rowClass}" title="${escapeHtml(title)}" data-detail-id="${detailId}">
        <td class="result-enzyme"><strong class="enzyme-group-name">${enzymeNamesHtml(group.enzymeNames)}</strong>
          ${result.catalogCaution === "modificationDependent" ? `<span class="warning-chip substrate-warning">${escapeHtml(t("modificationDependent"))}</span>` : ""}
          ${group.results.some((hit) => hit.warningClass) ? `<span class="warning-chip inline-cut-warning">${t("extraCut")}</span>` : ""}</td>
        <td class="result-motif">${escapeHtml(result.motif)}</td>
        <td class="result-extra">${groupedIsomerBadge(result, group.enzymeNames)}</td>
        <td class="result-allele">${naturalGroupAllelesHtml(group)}</td>
        <td class="result-supply">${supplierBadge(group)}</td>
        <td class="result-extra" title="${escapeHtml(title)}">${naturalGroupMatchHtml(group)}</td>
        <td class="result-open"><button class="detail-toggle" type="button" data-detail-id="${detailId}" aria-controls="${detailId}" aria-label="${escapeHtml(t("candidateDetails", { enzyme: group.enzymeNames.join(" / ") }))}" aria-expanded="false">${t("open")}</button></td>
      </tr>
      <tr class="detail-row ${rowClass}" id="${detailId}" data-group-index="${index}" hidden>
        <td colspan="7"></td>
      </tr>`;
      },
    )
    .join("");

  labelResultCells(body);

  const toggleDetail = (detailId, button) => {
    const detailRow = document.getElementById(detailId);
    if (!detailRow) {
      return;
    }
    const isOpening = detailRow.hidden;
    if (isOpening && detailRow.dataset.rendered !== "true") {
      const group = groups[Number(detailRow.dataset.groupIndex)];
      const canSimulate = group.representative.catalogCaution !== "modificationDependent";
      detailRow.cells[0].innerHTML = naturalGroupDetailHtml(group) + (canSimulate
        ? `<button class="detail-toggle natural-gel-button" type="button">${t("showVirtualGel")}</button>` : "");
      detailRow.querySelector(".natural-gel-button")?.addEventListener("click", () => {
        if (!currentState) return;
        selectedDesign = { ...group.representative, type: "natural", id: `natural-gel-${detailId}` };
        drawGel(currentState);
        document.querySelector("[data-tab='gel']")?.click();
      });
      detailRow.dataset.rendered = "true";
    }
    detailRow.hidden = !isOpening;
    const toggleButton = button || body.querySelector(`.detail-toggle[data-detail-id="${detailId}"]`);
    if (toggleButton) {
      toggleButton.textContent = isOpening ? t("close") : t("open");
      toggleButton.setAttribute("aria-expanded", String(isOpening));
    }
  };

  body.querySelectorAll(".natural-group-row").forEach((row) => {
    row.addEventListener("click", () => toggleDetail(row.dataset.detailId));
  });

  body.querySelectorAll(".detail-toggle").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleDetail(button.dataset.detailId, button);
    });
  });
}

function renderEngineered(results) {
  renderDesignGroup("#oneBaseDesignResults", results.filter((result) => result.changeCount === 1), t("noOneBase"));
  renderDesignGroup("#twoBaseDesignResults", results.filter((result) => result.changeCount === 2),
    t(currentState?.maxChanges === 1 ? "twoBaseDisabled" : "noTwoBase"));
}

function labelResultCells(body) {
  const headers = [...body.closest("table").querySelectorAll("thead th")];
  body.querySelectorAll("tr").forEach((row) => {
    [...row.children].forEach((cell, index) => {
      if (!cell.hasAttribute("colspan")) cell.dataset.label = headers[index]?.textContent || "";
    });
  });
}

function enzymeForDesign(design) {
  const catalog = currentState?.activeEnzymes || enzymes;
  return catalog.find(
    (candidate) => candidate.name === design.enzyme && [design.enzymeMotif, design.motif].includes(candidate.motif),
  ) || catalog.find((candidate) => candidate.name === design.enzyme);
}

function engineeredCutSequenceMap(design, snp) {
  if (!design || !snp || design.type !== "engineered") {
    return "";
  }

  const enzyme = enzymeForDesign(design);
  if (!enzyme) {
    return "";
  }

  const sequence = alleleSequence(snp, design.allele);
  const start = design.locus - 1;
  const engineeredSequence = applyWindowChanges(sequence, start, design.changes);
  const cutStarts = findMotifPositions(engineeredSequence, enzyme.motif);
  const motifLength = enzyme.motif.length;
  const mismatchPositions = new Set(design.changes.map((change) => start + change.index));
  const motifIntervals = cutStarts.map((position) => ({
    start: position,
    end: position + motifLength,
  }));

  const renderSequence = (seq, mode) => [...seq]
    .map((base, index) => {
      const inMotif = motifIntervals.some((interval) => index >= interval.start && index < interval.end);
      const isMismatch = mismatchPositions.has(index);
      if (!inMotif && !isMismatch) {
        return escapeHtml(base);
      }

      const classes = ["cut-base"];
      const titleParts = [];
      if (inMotif) {
        classes.push("cut-engineered-site");
        titleParts.push(`${t("engineeredCutMotif")} ${motifIntervals.find((interval) => index >= interval.start && index < interval.end).start + 1}`);
      }
      if (isMismatch) {
        classes.push(mode === "mutated" ? "cut-mismatch-base" : "cut-mismatch-original");
        titleParts.push(t("introducedMismatch"));
      }
      return `<span class="${classes.join(" ")}" title="${escapeHtml(titleParts.join(" | "))}">${escapeHtml(base)}</span>`;
    })
    .join("");

  return `<div class="natural-cut-map engineered-cut-map">
    <div class="cut-map-head">
      <strong>${escapeHtml(groupedEnzymeLabel(design))} ${escapeHtml(enzyme.motif)}</strong>
      <span>${escapeHtml(t("allele", { allele: design.allele }))} | ${escapeHtml(design.changeText)}</span>
    </div>
    <div class="cut-map-legend">
      <span><i class="legend-engineered"></i>${t("engineeredCutMotif")}</span>
      <span><i class="legend-mismatch"></i>${t("introducedMismatch")}</span>
    </div>
    <div class="engineered-sequence-pair">
      <div>
        <strong>${t("mismatchOriginalSequence")}</strong>
        <div class="cut-sequence">${renderSequence(sequence, "original")}</div>
      </div>
      <div>
        <strong>${t("mismatchMutatedSequence")}</strong>
        <div class="cut-sequence">${renderSequence(engineeredSequence, "mutated")}</div>
      </div>
    </div>
  </div>`;
}

function scoreValue(result) {
  if (result.type === "natural") {
    return 1000;
  }
  return Number.parseInt(result.scoreText, 10) || 0;
}

function designLocusText(result) {
  if (result.type === "engineered") {
    return String(result.locus ?? "—");
  }
  return result.locusText || "";
}

function renderDesignGroup(selector, results, emptyMessage) {
  const body = document.querySelector(selector);
  if (!results.length) {
    body.innerHTML = `<tr><td class="empty-row" colspan="10">${emptyMessage}</td></tr>`;
    return;
  }

  body.innerHTML = results
    .map(
      (result, index) => {
        const detailId = `${selector.replace(/[^a-z0-9]/gi, "")}-detail-${index}`;
        const rowClass = [result.isomerClass || "", result.cutPaletteClass || ""].filter(Boolean).join(" ");
        return `<tr class="design-row ${escapeHtml(rowClass)}" data-design-id="${escapeHtml(result.id)}" data-detail-id="${escapeHtml(detailId)}">
        <td class="result-enzyme"><strong class="enzyme-group-name">${enzymeNamesHtml(result.enzymeNames || [result.enzyme])}</strong></td>
        <td class="result-extra">${groupedIsomerBadge(result, result.enzymeNames || [result.enzyme])}</td>
        <td class="result-allele"><span class="tag">${escapeHtml(result.allele)}</span></td>
        <td class="result-extra">${escapeHtml(result.changeCount)} ${escapeHtml(t("baseUnit"))}</td>
        <td class="result-extra">${escapeHtml(result.changeText)}</td>
        <td class="result-extra">${escapeHtml(designLocusText(result))}</td>
        <td class="result-extra">${escapeHtml(result.scoreText)}</td>
        <td class="result-supply">${supplierBadge(result)}</td>
        <td class="result-motif">${escapeHtml(result.motif)}</td>
        <td class="result-open"><button class="detail-toggle design-detail-toggle" type="button" aria-controls="${detailId}" aria-label="${escapeHtml(t("candidateDetails", { enzyme: groupedEnzymeLabel(result) }))}" aria-expanded="false">${t("open")}</button></td>
      </tr>
      <tr class="detail-row engineered-detail-row ${escapeHtml(rowClass)}" id="${escapeHtml(detailId)}" hidden>
        <td colspan="10"></td>
      </tr>`;
      },
    )
    .join("");

  labelResultCells(body);

  const selectDesign = (design, row) => {
    selectedDesign = design;
    document.querySelectorAll(".design-row.selected").forEach((selected) => selected.classList.remove("selected"));
    row?.classList.add("selected");
    drawGel(currentState);
  };

  const toggleDetail = (row, design) => {
    const detailRow = document.getElementById(row.dataset.detailId);
    if (!detailRow) {
      return;
    }
    const isOpening = detailRow.hidden;
    if (isOpening && detailRow.dataset.rendered !== "true") {
      detailRow.cells[0].innerHTML = `<div class="detail-grid">
        <span><strong>${t("thChange")}</strong>${escapeHtml(design.changeText)}</span>
        <span><strong>${t("thLocus")}</strong>${escapeHtml(designLocusText(design))}</span>
        <span><strong>${t("thDesignScore")}</strong>${escapeHtml(design.scoreText)}</span>
        <span><strong>${t("featuredSuppliers")}</strong>${escapeHtml(supplierListText(design) || "—")}</span>
      </div>
      ${engineeredCutSequenceMap(design, currentState?.snp)}
      <button class="detail-toggle gel-detail-button" type="button">${t("showVirtualGel")}</button>`;
      detailRow.querySelector(".gel-detail-button")?.addEventListener("click", () => {
        selectDesign(design, row);
        document.querySelector("[data-tab='gel']")?.click();
      });
      detailRow.dataset.rendered = "true";
    }
    detailRow.hidden = !isOpening;
    const button = row.querySelector(".design-detail-toggle");
    if (button) {
      button.textContent = detailRow.hidden ? t("open") : t("close");
      button.setAttribute("aria-expanded", String(!detailRow.hidden));
    }
  };

  body.querySelectorAll(".design-row").forEach((row) => {
    row.addEventListener("click", () => {
      const design = currentState?.prioritized.find((item) => item.id === row.dataset.designId);
      if (design) {
        selectDesign(design, row);
        toggleDetail(row, design);
      }
    });
  });

  body.querySelectorAll(".design-detail-toggle").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      const row = button.closest(".design-row");
      const design = currentState?.prioritized.find((item) => item.id === row?.dataset.designId);
      if (design) { selectDesign(design, row); toggleDetail(row, design); }
    });
  });
}

function supplierText(enzyme) {
  const codes = enzyme.supplierCodes || [];
  if (!codes.length) {
    return t("researchRecord");
  }
  return t(codes.length === 1 ? "supplierCountOne" : "supplierCountOther", { count: codes.length });
}

function supplierEntries(enzyme) {
  return (enzyme.supplierCodes || []).map((code, index) => [code, enzyme.suppliers?.[index] || code]);
}

function mergeCatalogSuppliers(group, enzyme) {
  const entries = new Map(supplierEntries(group));
  for (const [code, name] of supplierEntries(enzyme)) {
    if (!entries.has(code) || entries.get(code) === code) entries.set(code, name);
  }
  group.supplierCodes = [...entries.keys()];
  group.suppliers = [...entries.values()];
}

function supplierListText(enzyme) {
  return [...new Set(supplierEntries(enzyme).map(([, name]) => name))].join(" / ");
}

function supplierBadge(result) {
  const className = result.commercial ? "supplier-badge commercial" : "supplier-badge research";
  const label = result.commercial ? t("commercial") : t("research");
  const detail = result.supplierCodes ? supplierText(result) : result.supplierText;
  return `<span class="${escapeHtml(className)}" title="${escapeHtml(supplierListText(result) || detail)}">${escapeHtml(label)}</span><span class="supplier-detail">${escapeHtml(detail)}</span>`;
}

function drawGel(state) {
  const canvas = document.querySelector("#gelCanvas");
  if (!canvas) {
    return;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return;
  }
  const design = state?.snp ? selectedDesign || chooseFeaturedDesign(state) : null;
  const lanes = buildGelLanes(state, design);
  const maximumLabels = Math.max(1, ...lanes.map((lane) => new Set(lane.bands).size));
  const width = Math.max(920, lanes.length * 192 + 80);
  const height = Math.max(560, maximumLabels * 20 + 230);
  canvas.width = width;
  canvas.height = height;
  const title = design ? t("gelTitleSelected", { enzyme: design.enzyme }) : t("gelTitleDefault");
  const variant = state?.snp ? variantDisplayId(state.snp) : "";
  const note = t("gelSimulationNote");
  const schematic = t("gelSchematicNote");
  const description = lanes.map((lane) => `${lane.label}: ${lane.bands.join(" / ")} bp`).join("; ");
  canvas.setAttribute("aria-label", [title, variant, note, schematic, description].filter(Boolean).join(". "));
  canvas.textContent = [title, variant, note, schematic, description].filter(Boolean).join(". ");
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#151c20";
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = "left";
  ctx.fillStyle = "#fff5e8";
  ctx.font = '600 21px Roboto, Arial, sans-serif';
  ctx.fillText(title, 30, 37, width - 60);
  ctx.fillStyle = "#9cabb4";
  ctx.font = '13px "Roboto Mono", monospace';
  ctx.fillText(["TrakCut", variant, state?.snp?.gene].filter(Boolean).join("  ·  "), 30, 63, width - 60);
  ctx.font = '12px Roboto, Arial, sans-serif';
  ctx.fillText(note, 30, height - 25, width - 60);
  ctx.fillText(schematic, 30, height - 10, width - 60);
  if (!state?.snp || !lanes.length) {
    ctx.fillStyle = "#b7c3cb";
    ctx.font = '16px Roboto, Arial, sans-serif';
    ctx.fillText(t("gelNoResults"), 30, 140, width - 60);
    return;
  }
  const allBands = lanes.flatMap((lane) => lane.bands).filter((band) => Number.isFinite(band) && band > 0);
  const scale = {
    min: Math.max(1, Math.min(...allBands) * 0.8),
    max: Math.max(...allBands) * 1.08,
    top: 128,
    bottom: height - 104,
  };
  const laneWidth = (width - 60) / lanes.length;
  lanes.forEach((lane, laneIndex) => {
    const x = 30 + laneWidth * (laneIndex + 0.5) - 20;
    const bandHalfWidth = Math.min(37, laneWidth * 0.2);
    ctx.fillStyle = laneIndex === 0 ? "rgba(244,191,119,0.055)" : "rgba(255,255,255,0.035)";
    ctx.fillRect(x - bandHalfWidth - 12, 96, bandHalfWidth * 2 + 24, height - 179);
    ctx.fillStyle = "#080d11";
    ctx.fillRect(x - bandHalfWidth, 102, bandHalfWidth * 2, 9);
    ctx.strokeStyle = "#46515a";
    ctx.lineWidth = 1;
    ctx.strokeRect(x - bandHalfWidth, 102, bandHalfWidth * 2, 9);
    ctx.fillStyle = "#d8e0e4";
    ctx.font = '500 14px Roboto, Arial, sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(lane.label, x, height - 61, laneWidth - 12);
    if (lane.uncut) {
      ctx.fillStyle = "#9cabb4";
      ctx.font = '12px Roboto, Arial, sans-serif';
      ctx.fillText(t("gelUncut"), x, height - 42, laneWidth - 12);
    }
    gelBandLabels(lane.bands, scale).forEach((band) => {
      const intensity = Math.min(0.98, 0.62 + 0.18 * Math.sqrt(band.bp / scale.max) + Math.min(0.16, (band.count - 1) * 0.08));
      ctx.fillStyle = `rgba(255,244,224,${intensity})`;
      ctx.shadowColor = "rgba(255,177,84,0.78)";
      ctx.shadowBlur = 12;
      ctx.fillRect(x - bandHalfWidth, band.bandY - 2, bandHalfWidth * 2, band.count > 1 ? 5 : 4);
      ctx.shadowBlur = 0;
      const labelX = x + bandHalfWidth + 13;
      ctx.strokeStyle = "rgba(221,188,146,0.55)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x + bandHalfWidth + 2, band.bandY);
      ctx.lineTo(labelX - 3, band.labelY);
      ctx.stroke();
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#f3d5ad";
      ctx.font = '12px "Roboto Mono", monospace';
      ctx.fillText(`${band.bp}${band.count > 1 ? ` ×${band.count}` : ""}`, labelX, band.labelY);
      ctx.textBaseline = "alphabetic";
    });
  });
  ctx.textAlign = "left";
}

function buildGelLanes(state, design = null) {
  if (!state?.snp?.alleles?.length) {
    return [];
  }
  // Every lane is one digest experiment: never mix enzymes between alleles or
  // invent an engineered profile by splitting the product in half.
  const activeDesign = design || selectedDesign || chooseFeaturedDesign(state);
  const lengths = state.snp.alleles.map((allele) => alleleSequenceLength(state.snp, allele));
  const lanes = [{ label: `${t("ladder")} (bp)`, bands: gelLadderBands(Math.max(...lengths)) }];
  state.snp.alleles.forEach((allele, alleleIndex) => {
    const sequenceLength = lengths[alleleIndex];
    const bands = activeDesign
      ? bandsForSelectedDesign(state.snp, allele, activeDesign, sequenceLength, state)
      : [sequenceLength];
    lanes.push({ label: t("allele", { allele }), bands, uncut: bands.length === 1 && bands[0] === sequenceLength });
  });
  return lanes;
}

function bandsForSelectedDesign(snp, allele, design, sequenceLength, state = null) {
  const catalog = state?.activeEnzymes || enzymes;
  const enzyme = catalog.find(
    (candidate) => candidate.name === design.enzyme && [design.enzymeMotif, design.motif].includes(candidate.motif),
  ) || catalog.find((candidate) => candidate.name === design.enzyme);
  if (design.type === "natural") {
    const hit = state?.natural?.find((item) => item.enzyme === design.enzyme && item.allele === allele
      && (!design.motif || item.motif === design.motif));
    if (hit?.fragments) {
      return [...hit.fragments];
    }
    if (!enzyme) {
      return [sequenceLength];
    }
    const sequence = alleleSequence(snp, allele);
    return fragmentsFromCuts(cutCoordinatesForPositions(
      enzyme, findMotifPositions(sequence, enzyme.motif), sequenceLength, sequence,
    ), sequenceLength);
  }
  if (!enzyme || !Number.isFinite(design.locus) || !Array.isArray(design.changes)) {
    return [sequenceLength];
  }
  const sequence = alleleSequence(snp, allele);
  const absoluteChanges = mapDesignChangesToAllele(snp, design.allele, allele, design.locus - 1, design.changes, sequence);
  const engineeredSequence = applyAbsoluteChanges(sequence, absoluteChanges);
  const cutPositions = cutCoordinatesForPositions(
    enzyme,
    findMotifPositions(engineeredSequence, enzyme.motif),
    sequenceLength,
    engineeredSequence,
  );
  if (!cutPositions.length) {
    return [sequenceLength];
  }

  return fragmentsFromCuts(cutPositions, sequenceLength);
}

function fragmentsFromCuts(cutPositions, sequenceLength) {
  const sorted = [...new Set(cutPositions)].sort((a, b) => a - b);
  const fragments = [];
  let previous = 0;
  sorted.forEach((cut) => {
    fragments.push(cut - previous);
    previous = cut;
  });
  fragments.push(sequenceLength - previous);
  return fragments.filter((fragment) => fragment > 0).sort((a, b) => b - a);
}

function digestBandsDiffer(first, second) {
  return first.join(",") !== second.join(",");
}

function gelLadderBands(productLength) {
  const length = Math.max(1, Number(productLength) || 1);
  if (length <= 100) {
    return [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  }
  const magnitude = 10 ** Math.floor(Math.log10(length));
  const ceiling = [1, 2, 3, 5, 7, 10].map((value) => value * magnitude).find((value) => value >= length);
  const candidates = [1, 2, 3, 5, 7, 10, 20, 30, 50, 70, 100].map((value) => value * magnitude / 10);
  return candidates.filter((value) => value >= ceiling / 20 && value <= ceiling);
}

function gelBandLabels(bands, scale, minimumGap = 18) {
  const counts = new Map();
  bands.filter((band) => Number.isFinite(band) && band > 0).forEach((band) => counts.set(band, (counts.get(band) || 0) + 1));
  const labels = [...counts].map(([bp, count]) => ({ bp, count, bandY: bandToY(bp, scale) }))
    .sort((first, second) => first.bandY - second.bandY);
  const gap = Math.min(minimumGap, (scale.bottom - scale.top) / Math.max(1, labels.length - 1));
  labels.forEach((label, index) => {
    label.labelY = Math.max(label.bandY, index ? labels[index - 1].labelY + gap : scale.top);
  });
  for (let index = labels.length - 1; index >= 0; index -= 1) {
    const maximum = index === labels.length - 1 ? scale.bottom : labels[index + 1].labelY - gap;
    labels[index].labelY = Math.min(labels[index].labelY, maximum);
  }
  return labels;
}

function bandToY(bp, scale = { min: 5, max: 1100, top: 84, bottom: 282 }) {
  const minimum = Math.log10(Math.max(Number.MIN_VALUE, scale.min));
  const maximum = Math.log10(Math.max(scale.min * 1.001, scale.max));
  const value = Math.log10(Math.max(scale.min, Math.min(scale.max, Number(bp) || scale.min)));
  return scale.bottom - ((value - minimum) / (maximum - minimum)) * (scale.bottom - scale.top);
}

function initializeFromUrl() {
  if (flankSizeInput) {
    flankSizeInput.value = String(DEFAULT_FLANK_SIZE);
  }
  if (flankSizeCustomInput) {
    flankSizeCustomInput.value = "";
  }
  updateFlankSizeLabel();
  const rs = new URLSearchParams(window.location.search).get("rs");
  if (rs) {
    const normalizedInput = normalizeSnpInput(rs.slice(0, MAX_SNP_INPUT_LENGTH));
    snpInput.value = normalizedInput;
    setVariantInLocation(normalizedInput);
    if (rs.length > MAX_SNP_INPUT_LENGTH) {
      setStatus(t("urlTrimmed", { count: MAX_SNP_INPUT_LENGTH }));
    }
  }
  resizeSnpInput();
  if (!snpInput.value.trim()) {
    resetAnalysisView();
    setAnalysisStatus("emptyInput");
    return;
  }
  runAnalysis();
}

applyLanguage();
const siteDataReady = loadSiteData();
window.setTimeout(() => refreshEnzymeCatalogInBackground(), 350);
initializeFromUrl();
window.addEventListener("resize", resizeSnpInput);
document.fonts?.ready.then(() => {
  resizeSnpInput();
  if (currentState) drawGel(currentState);
});

