const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const defaultHost = process.env.HOST || "0.0.0.0";
const defaultPort = Number(process.env.PORT) || 4173;
const root = __dirname;
const maxRemoteBytes = 15 * 1024 * 1024;
const maxRequestUrlLength = 2048;
const remoteTimeoutMs = 45000;
const apiCacheTtlMs = 10 * 60 * 1000;
const maxApiCacheEntries = 500;
const maxNcbiRawCacheEntries = 25;
const ncbiRawCacheTtlMs = 60 * 1000;
const rebaseUrl = "http://rebase.neb.com/rebase/emboss_e.txt";
const rebaseType2Url = "http://rebase.neb.com/rebase/type2.txt";
const rebaseSuppliersUrl = "http://rebase.neb.com/rebase/emboss_s.txt";
const ensemblBaseUrl = "https://rest.ensembl.org";
const ncbiRefsnpBaseUrl = "https://api.ncbi.nlm.nih.gov/variation/v0/refsnp/";
const ncbiSnpPageBaseUrl = "https://www.ncbi.nlm.nih.gov/snp/rs";
const pubmedSearchBaseUrl = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi";
const pubmedFetchBaseUrl = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi";
const geneSummaryBaseUrl = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi";
const bundledEnzymeCachePath = path.join(root, "assets", "rebase-enzymes.json");
const runtimeCacheDir = process.env.TRAKCUT_CACHE_DIR || path.join(root, ".cache");
const runtimeEnzymeCachePath = path.join(runtimeCacheDir, "rebase-enzymes.json");
let enzymeCache = null;
let enzymeRefreshPromise = null;
const ncbiCache = new Map();
const ncbiRawCache = new Map();
const pubmedCache = new Map();
const ensemblCache = new Map();
let offlineVariantCache = null;

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml; charset=utf-8",
  ".ico": "image/x-icon",
};

const securityHeaders = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
};

const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
].join("; ");

const server = http.createServer((request, response) => {
  if (String(request.url || "").length > maxRequestUrlLength) {
    response.writeHead(414, {
      ...securityHeaders,
      "Content-Type": "text/plain; charset=utf-8",
    });
    response.end("URI too long");
    return;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, {
      ...securityHeaders,
      Allow: "GET, HEAD",
      "Content-Type": "text/plain; charset=utf-8",
    });
    response.end("Method not allowed");
    return;
  }

  if (request.url === "/api/rebase/enzymes") {
    serveRebaseEnzymes(request, response);
    return;
  }

  if (request.url === "/api/rebase/refresh") {
    serveRebaseRefresh(response);
    return;
  }

  if (request.url === "/api/app/update-check") {
    serveAppUpdateCheck(response);
    return;
  }

  if (request.url === "/api/health") {
    sendJson(request, response, 200, { ok: true, version: readAppVersion() }, "no-store");
    return;
  }

  if (request.url.startsWith("/api/ncbi/refsnp/")) {
    serveNcbiRefsnp(request, response);
    return;
  }

  if (request.url.startsWith("/api/ncbi/sequence/")) {
    serveNcbiSequence(request, response);
    return;
  }

  if (request.url.startsWith("/api/ncbi/placement/")) {
    serveNcbiPlacement(request, response);
    return;
  }

  if (request.url.startsWith("/api/pubmed/rs/")) {
    servePubmedRs(request, response);
    return;
  }

  if (request.url.startsWith("/api/ensembl/")) {
    serveEnsemblProxy(request, response);
    return;
  }

  let requestPath;
  try {
    requestPath = request.url === "/" ? "/index.html" : decodeURIComponent(request.url.split("?")[0]);
    if (requestPath === "/") {
      requestPath = "/index.html";
    }
  } catch {
    response.writeHead(400, {
      ...securityHeaders,
      "Content-Type": "text/plain; charset=utf-8",
    });
    response.end("Bad request");
    return;
  }

  if (!requestPath.startsWith("/")) {
    response.writeHead(400, {
      ...securityHeaders,
      "Content-Type": "text/plain; charset=utf-8",
    });
    response.end("Bad request");
    return;
  }

  if (!isPublicStaticPath(requestPath)) {
    response.writeHead(404, {
      ...securityHeaders,
      "Content-Type": "text/plain; charset=utf-8",
    });
    response.end("Not found");
    return;
  }

  const filePath = path.resolve(root, `.${requestPath}`);
  const relativePath = path.relative(root, filePath);

  if (relativePath.startsWith("..") || path.isAbsolute(relativePath)) {
    response.writeHead(403, {
      ...securityHeaders,
      "Content-Type": "text/plain; charset=utf-8",
    });
    response.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      response.writeHead(404, {
        ...securityHeaders,
        "Content-Type": "text/plain; charset=utf-8",
      });
      response.end("Not found");
      return;
    }

    const contentType = mimeTypes[path.extname(filePath)] || "text/plain; charset=utf-8";
    sendBody(request, response, 200, {
      ...securityHeaders,
      ...(contentType.startsWith("text/html") ? { "Content-Security-Policy": contentSecurityPolicy } : {}),
      "Content-Type": contentType,
      "Cache-Control": cacheControlForPath(requestPath, contentType),
    }, data);
  });
});

function isPublicStaticPath(requestPath) {
  return requestPath === "/index.html" ||
    requestPath === "/app.js" ||
    requestPath === "/styles.css" ||
    requestPath === "/favicon.ico" ||
    requestPath.startsWith("/assets/");
}

function cacheControlForPath(requestPath, contentType) {
  if (requestPath === "/index.html" || contentType.startsWith("text/html")) {
    return "no-store";
  }
  if (requestPath.startsWith("/assets/")) {
    return "public, max-age=604800";
  }
  if (contentType.includes("javascript") || contentType.includes("css")) {
    return "public, max-age=3600";
  }
  return "public, max-age=300";
}

function sendJson(request, response, status, payload, cacheControl = "no-store") {
  const body = Buffer.from(JSON.stringify(payload));
  sendBody(request, response, status, {
    ...securityHeaders,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": cacheControl,
  }, body);
}

function sendBody(request, response, status, headers, body) {
  const buffer = Buffer.isBuffer(body) ? body : Buffer.from(String(body || ""));
  if (request.method === "HEAD") {
    response.writeHead(status, { ...headers, "Content-Length": buffer.length });
    response.end();
    return;
  }

  const contentType = String(headers["Content-Type"] || "");
  const acceptsGzip = /\bgzip\b/.test(String(request.headers["accept-encoding"] || ""));
  const shouldCompress = acceptsGzip && buffer.length > 1024 && /text|json|javascript|css|svg/.test(contentType);

  if (!shouldCompress) {
    response.writeHead(status, { ...headers, "Content-Length": buffer.length });
    response.end(buffer);
    return;
  }

  const compressed = zlib.gzipSync(buffer);
  response.writeHead(status, {
    ...headers,
    "Content-Encoding": "gzip",
    "Content-Length": compressed.length,
    Vary: "Accept-Encoding",
  });
  response.end(compressed);
}

function getCached(cache, key) {
  const entry = cache.get(key);
  if (!entry) {
    return undefined;
  }
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry.value;
}

function setCached(cache, key, value, ttlMs = apiCacheTtlMs, maxEntries = maxApiCacheEntries) {
  cache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
  while (cache.size > maxEntries) {
    cache.delete(cache.keys().next().value);
  }
}

function deleteCached(cache, key) {
  cache.delete(key);
}

async function serveRebaseEnzymes(request, response) {
  try {
    if (!enzymeCache) {
      enzymeCache = loadCachedEnzymes();
      if (!enzymeCache?.length) {
        enzymeCache = await fetchAndCacheEnzymes();
      } else {
        refreshEnzymesInBackground();
      }
    }

    sendJson(request, response, 200, { source: "REBASE cached emboss_e.txt", count: enzymeCache.length, enzymes: enzymeCache }, "public, max-age=300");
  } catch (error) {
    response.writeHead(502, { ...securityHeaders, "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: error.message }));
  }
}

function refreshEnzymesInBackground() {
  if (enzymeRefreshPromise) {
    return;
  }
  enzymeRefreshPromise = fetchAndCacheEnzymes()
    .then((freshEnzymes) => {
      if (Array.isArray(freshEnzymes) && freshEnzymes.length) {
        enzymeCache = freshEnzymes;
      }
    })
    .catch(() => undefined)
    .finally(() => {
      enzymeRefreshPromise = null;
    });
}

async function serveRebaseRefresh(response) {
  try {
    enzymeCache = await fetchAndCacheEnzymes();
    response.writeHead(200, {
      ...securityHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    response.end(JSON.stringify({
      source: "REBASE live refresh",
      refreshedAt: new Date().toISOString(),
      count: enzymeCache.length,
      enzymes: enzymeCache,
    }));
  } catch (error) {
    response.writeHead(502, { ...securityHeaders, "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: error.message }));
  }
}

async function serveAppUpdateCheck(response) {
  try {
    const currentVersion = readAppVersion();
    const manifestUrl = readUpdateManifestUrl();
    if (!manifestUrl) {
      response.writeHead(200, {
        ...securityHeaders,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      response.end(JSON.stringify({
        configured: false,
        currentVersion,
        updateAvailable: false,
      }));
      return;
    }
    if (!isHttpsUrl(manifestUrl)) {
      response.writeHead(400, {
        ...securityHeaders,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      response.end(JSON.stringify({
        configured: true,
        currentVersion,
        updateAvailable: false,
        error: "Update manifest URL must use https",
      }));
      return;
    }

    const manifest = JSON.parse(await fetchText(manifestUrl));
    const latestVersion = String(manifest.version || manifest.latestVersion || "");
    response.writeHead(200, {
      ...securityHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    response.end(JSON.stringify({
      configured: true,
      currentVersion,
      latestVersion,
      updateAvailable: compareVersions(latestVersion, currentVersion) > 0,
      downloadUrl: manifest.downloadUrl || manifest.url || manifest.releaseUrl || "",
      releaseUrl: manifest.releaseUrl || "",
      notes: manifest.notes || "",
    }));
  } catch (error) {
    response.writeHead(502, { ...securityHeaders, "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: error.message, currentVersion: readAppVersion() }));
  }
}

function readPackageJson() {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  } catch {
    return {};
  }
}

function readAppVersion() {
  return readPackageJson().version || "0.0.0";
}

function readUpdateManifestUrl() {
  const packageJson = readPackageJson();
  return process.env.TRAKCUT_UPDATE_MANIFEST_URL ||
    packageJson.trakcut?.updateManifestUrl ||
    packageJson.build?.extraMetadata?.trakcut?.updateManifestUrl ||
    "";
}

function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function compareVersions(a, b) {
  const left = String(a || "0").split(/[.-]/).map((part) => Number(part) || 0);
  const right = String(b || "0").split(/[.-]/).map((part) => Number(part) || 0);
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    if ((left[index] || 0) > (right[index] || 0)) return 1;
    if ((left[index] || 0) < (right[index] || 0)) return -1;
  }
  return 0;
}

async function fetchAndCacheEnzymes() {
  const [enzymeText, type2Text, supplierText] = await Promise.all([
    fetchText(rebaseUrl),
    fetchText(rebaseType2Url),
    fetchText(rebaseSuppliersUrl),
  ]);
  const commercialByName = parseType2CommercialAvailability(type2Text);
  const suppliersByCode = parseSupplierCodes(supplierText);
  const parsed = parseEmbossEnzymes(enzymeText, commercialByName, suppliersByCode);
  saveCachedEnzymes(parsed);
  return parsed;
}

function loadCachedEnzymes() {
  for (const filePath of [runtimeEnzymeCachePath, bundledEnzymeCachePath]) {
    try {
      if (!fs.existsSync(filePath)) {
        continue;
      }
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
      if (Array.isArray(parsed?.enzymes) && parsed.enzymes.length) {
        return parsed.enzymes;
      }
      if (Array.isArray(parsed) && parsed.length) {
        return parsed;
      }
    } catch {
      // Ignore stale or partial cache files and fall back to the next source.
    }
  }
  return null;
}

function saveCachedEnzymes(enzymes) {
  try {
    fs.mkdirSync(runtimeCacheDir, { recursive: true });
    fs.writeFileSync(
      runtimeEnzymeCachePath,
      JSON.stringify({ savedAt: new Date().toISOString(), source: "REBASE", count: enzymes.length, enzymes }),
    );
  } catch {
    // Cache writing is optional; a failed write should not block analysis.
  }
}

async function serveNcbiRefsnp(request, response) {
  try {
    const rsNumber = request.url.split("/").pop()?.replace(/^rs/i, "");
    if (!/^\d+$/.test(rsNumber || "")) {
      response.writeHead(400, { ...securityHeaders, "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "Invalid rsID" }));
      return;
    }

    let alleleModel;
    try {
      alleleModel = await getLiveNcbiAlleleModel(rsNumber);
    } catch (error) {
      alleleModel = loadOfflineNcbiVariantModel(rsNumber);
      if (!alleleModel) {
        throw error;
      }
    }
    response.writeHead(200, {
      ...securityHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    response.end(JSON.stringify(alleleModel));
  } catch (error) {
    response.writeHead(502, { ...securityHeaders, "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: error.message }));
  }
}

function getLiveNcbiAlleleModel(rsNumber) {
  let alleleRequest = getCached(ncbiCache, rsNumber);
  if (!alleleRequest) {
    alleleRequest = fetchNcbiAlleleModel(rsNumber).catch((error) => {
      deleteCached(ncbiCache, rsNumber);
      throw error;
    });
    setCached(ncbiCache, rsNumber, alleleRequest);
  }
  return alleleRequest;
}

function getNcbiRefsnpJson(rsNumber) {
  let request = getCached(ncbiRawCache, rsNumber);
  if (!request) {
    request = fetchText(`${ncbiRefsnpBaseUrl}${rsNumber}`)
      .then((body) => JSON.parse(body))
      .catch((error) => {
        deleteCached(ncbiRawCache, rsNumber);
        throw error;
      });
    setCached(ncbiRawCache, rsNumber, request, ncbiRawCacheTtlMs, maxNcbiRawCacheEntries);
  }
  return request;
}

async function getNcbiPrimaryPlacement(rsNumber) {
  const ncbi = parseNcbiAlleles(await getNcbiRefsnpJson(rsNumber));
  if (!/^NC_\d+\.\d+$/.test(String(ncbi.seqId || "")) ||
      !/^GRCh38(?:\.|$)/i.test(String(ncbi.assembly || "")) ||
      !ncbi.chromosome ||
      !Number.isSafeInteger(ncbi.position1) || ncbi.position1 < 1 ||
      !Number.isSafeInteger(ncbi.referenceSpan) || ncbi.referenceSpan < 0 || ncbi.referenceSpan > 10000) {
    throw new Error("NCBI GRCh38 chromosome placement is unavailable");
  }
  return ncbi;
}

async function serveNcbiPlacement(request, response) {
  const match = /^\/api\/ncbi\/placement\/rs(\d{1,12})$/i.exec(request.url);
  if (!match) {
    sendJson(request, response, 400, { error: "Invalid rsID" });
    return;
  }
  try {
    sendJson(request, response, 200, await getNcbiPrimaryPlacement(match[1]), "public, max-age=3600");
  } catch (error) {
    sendJson(request, response, 502, { error: error.message });
  }
}

async function serveNcbiSequence(request, response) {
  try {
    const parsed = new URL(request.url, "http://localhost");
    const match = /^\/api\/ncbi\/sequence\/rs(\d{1,12})$/i.exec(parsed.pathname);
    const flankText = parsed.searchParams.get("flank");
    const flank = Number(flankText);
    if (!match || parsed.searchParams.size !== 1 || !/^\d{1,3}$/.test(flankText || "") || !Number.isInteger(flank) || flank < 18 || flank > 500) {
      sendJson(request, response, 400, { error: "Invalid rsID or flank size" });
      return;
    }

    // The sequence fallback only needs the chromosome placement. Do not wait for
    // the optional SNP web page or gene-summary requests in the full model.
    const ncbi = await getNcbiPrimaryPlacement(match[1]);
    const seqId = String(ncbi.seqId || "");
    const position1 = Number(ncbi.position1);
    const referenceSpan = Number(ncbi.referenceSpan);
    const leftStart = Math.max(1, position1 - flank);
    const rightEnd = position1 + Math.max(referenceSpan, 1) - 1 + flank;
    const efetchUrl = new URL(pubmedFetchBaseUrl);
    efetchUrl.search = new URLSearchParams({
      db: "nuccore",
      id: seqId,
      seq_start: String(leftStart),
      seq_stop: String(rightEnd),
      strand: "1",
      rettype: "fasta",
      retmode: "text",
      tool: "TrakCut",
      email: "myildiz@live.com",
    }).toString();
    let fasta;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        fasta = await fetchText(efetchUrl.toString(), 20000);
        break;
      } catch (error) {
        if (attempt === 1) {
          throw error;
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
    const fastaLines = fasta.trim().split(/\r?\n/);
    const seq = fastaLines[0]?.startsWith(">") ? fastaLines.slice(1).join("").toUpperCase() : "";
    const referenceSequence = String(ncbi.referenceSequence || "").toUpperCase();
    const referenceOffset = position1 - leftStart;
    if (!/^[ACGTN]+$/.test(seq) || seq.length !== rightEnd - leftStart + 1 ||
        (referenceSequence && seq.slice(referenceOffset, referenceOffset + referenceSpan) !== referenceSequence)) {
      throw new Error("NCBI reference sequence did not match the rsID placement");
    }

    sendJson(request, response, 200, {
      seq,
      leftStart,
      rightEnd,
      seqId,
      assembly: ncbi.assembly,
      chromosome: ncbi.chromosome,
      position1,
      referenceSpan,
      placement: ncbi,
      source: "NCBI RefSeq",
    }, "public, max-age=3600");
  } catch (error) {
    sendJson(request, response, 502, { error: error.message });
  }
}

function loadOfflineVariantCatalog() {
  if (offlineVariantCache) {
    return offlineVariantCache;
  }
  try {
    const payload = JSON.parse(fs.readFileSync(path.join(root, "assets", "offline-variants.json"), "utf8"));
    offlineVariantCache = payload?.variants || {};
  } catch {
    offlineVariantCache = {};
  }
  return offlineVariantCache;
}

function loadOfflineNcbiVariantModel(rsNumber) {
  const id = `rs${String(rsNumber).replace(/^rs/i, "")}`.toLowerCase();
  const record = loadOfflineVariantCatalog()[id];
  if (!record || !record.referenceAllele || !record.alternateAlleles?.length) {
    return null;
  }
  const reference = normalizeAlleleLabel(record.referenceAllele);
  const alternates = uniqueAlleleLabels(record.alternateAlleles);
  const observedAlleles = uniqueAlleleLabels(record.alleles || [reference, ...alternates]);
  const alleleSequenceByLabel = record.alleleSequenceByLabel || Object.fromEntries([reference, ...alternates].map((allele) => [allele, allele]));
  const chromosome = record.chromosome ? String(record.chromosome) : null;
  const position1 = Number(record.position1);
  const seqId = chromosome && /^\d+$/.test(chromosome) ? `NC_${chromosome.padStart(6, "0")}.10` : null;
  return {
    id,
    reference,
    referenceSequence: reference,
    referenceSpan: 1,
    alternates,
    activeAlternates: alternates,
    observedAlleles: observedAlleles.length ? observedAlleles : [reference, ...alternates],
    alleleSequenceByLabel,
    alleleFrequencies: null,
    alleles: [reference, ...alternates],
    seqId,
    chromosome,
    position0: Number.isFinite(position1) ? position1 - 1 : null,
    position1: Number.isFinite(position1) ? position1 : null,
    variantType: "snv",
    assembly: record.build || "GRCh38",
    flankLeft: record.flankLeft || "",
    flankRight: record.flankRight || "",
    gene: record.gene || "",
    geneCandidates: record.gene ? [record.gene] : [],
    refseqAccessions: seqId ? [seqId] : [],
    source: record.source || "TrakCut offline variant catalog",
  };
}

async function fetchNcbiAlleleModel(rsNumber) {
  const json = await getNcbiRefsnpJson(rsNumber);
  const topmedFrequencies = parseNcbiTopmedGlobalFrequencies(json);
  let alleleModel;

  if (topmedFrequencies) {
    alleleModel = parseNcbiAlleles(json, "", topmedFrequencies);
  } else {
    const snpPageHtml = await fetchText(`${ncbiSnpPageBaseUrl}${rsNumber}`).catch(() => "");
    alleleModel = parseNcbiAlleles(json, snpPageHtml);
  }

  const geneCandidates = await fetchNcbiGeneCandidates(json).catch(() => []);
  return {
    ...alleleModel,
    gene: geneCandidates[0] || "",
    geneCandidates,
    refseqAccessions: extractRefSeqAccessions(json),
  };
}

async function servePubmedRs(request, response) {
  try {
    const rsNumber = request.url.split("/").pop()?.replace(/^rs/i, "");
    if (!/^\d+$/.test(rsNumber || "")) {
      response.writeHead(400, { ...securityHeaders, "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "Invalid rsID" }));
      return;
    }

    const rsId = `rs${rsNumber}`;
    const cached = getCached(pubmedCache, rsNumber);
    if (cached) {
      const cachedModel = await cached;
      response.writeHead(200, { ...securityHeaders, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      response.end(JSON.stringify(cachedModel));
      return;
    }

    const pubmedRequest = fetchPubmedModel(rsId).catch((error) => {
      deleteCached(pubmedCache, rsNumber);
      throw error;
    });
    setCached(pubmedCache, rsNumber, pubmedRequest);
    const model = await pubmedRequest;

    response.writeHead(200, {
      ...securityHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    });
    response.end(JSON.stringify(model));
  } catch (error) {
    response.writeHead(502, { ...securityHeaders, "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: error.message }));
  }
}

async function serveEnsemblProxy(request, response) {
  try {
    const parsed = new URL(request.url, "http://localhost");
    const remotePath = parsed.pathname.replace(/^\/api\/ensembl/, "") || "/";
    if (!remotePath.startsWith("/") || /https?:/i.test(remotePath)) {
      response.writeHead(400, { ...securityHeaders, "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "Invalid Ensembl path" }));
      return;
    }
    const allowedPath = [
      "/variation/human/",
      "/sequence/region/human/",
      "/overlap/region/human/",
      "/lookup/id/",
    ].some((prefix) => remotePath.startsWith(prefix));
    if (!allowedPath || !/^[A-Za-z0-9_./:;,+%-]+$/.test(remotePath) || !/^[?A-Za-z0-9_=&,+%-]*$/.test(parsed.search)) {
      response.writeHead(403, { ...securityHeaders, "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "Unsupported Ensembl proxy path" }));
      return;
    }

    if (remotePath.startsWith("/variation/human/") && !parsed.searchParams.has("content-type")) {
      parsed.searchParams.set("content-type", "application/json");
    }
    const remoteUrl = `${ensemblBaseUrl}${remotePath}${parsed.search}`;
    let ensemblRequest = getCached(ensemblCache, remoteUrl);
    if (!ensemblRequest) {
      ensemblRequest = fetchText(remoteUrl)
        .then((text) => JSON.parse(text))
        .catch((error) => {
          deleteCached(ensemblCache, remoteUrl);
          throw error;
        });
      setCached(ensemblCache, remoteUrl, ensemblRequest);
    }

    const payload = await ensemblRequest;
    sendJson(request, response, 200, payload, "public, max-age=3600");
  } catch (error) {
    response.writeHead(502, { ...securityHeaders, "Content-Type": "application/json; charset=utf-8" });
    response.end(JSON.stringify({ error: error.message }));
  }
}

async function fetchPubmedModel(rsId) {
    const searchUrl = `${pubmedSearchBaseUrl}?db=pubmed&term=${encodeURIComponent(`${rsId}[All Fields]`)}&retmode=json&retmax=12`;
    const searchJson = JSON.parse(await fetchText(searchUrl));
    const ids = searchJson.esearchresult?.idlist || [];
    if (!ids.length) {
      return { count: 0, aliases: [], articles: [] };
    }

    const fetchUrl = `${pubmedFetchBaseUrl}?db=pubmed&id=${ids.join(",")}&retmode=xml`;
    const xml = await fetchText(fetchUrl);
    const articles = parsePubmedArticles(xml);
    const aliases = parsePubmedAliases(articles, rsId);

  return { count: ids.length, aliases, articles: articles.slice(0, 5) };
}

async function fetchNcbiGeneCandidates(refsnpJson) {
  const accessions = extractRefSeqAccessions(refsnpJson).slice(0, 6);
  const geneIds = [];
  for (const accession of accessions) {
    const searchUrl = `${pubmedSearchBaseUrl}?db=gene&term=${encodeURIComponent(`${accession}[Accession] AND human[Organism]`)}&retmode=json&retmax=3`;
    const searchJson = JSON.parse(await fetchText(searchUrl));
    (searchJson.esearchresult?.idlist || []).forEach((id) => {
      if (/^\d+$/.test(String(id)) && !geneIds.includes(id)) {
        geneIds.push(id);
      }
    });
    if (geneIds.length) {
      break;
    }
  }

  if (!geneIds.length) {
    return [];
  }

  const summaryUrl = `${geneSummaryBaseUrl}?db=gene&id=${geneIds.join(",")}&retmode=json`;
  const summaryJson = JSON.parse(await fetchText(summaryUrl));
  return (summaryJson.result?.uids || [])
    .map((id) => summaryJson.result?.[id])
    .map((record) => record?.nomenclaturesymbol || record?.name)
    .map(normalizeGeneSymbol)
    .filter(Boolean)
    .filter((gene, index, all) => all.indexOf(gene) === index);
}

function extractRefSeqAccessions(refsnpJson) {
  const accessions = (refsnpJson.primary_snapshot_data?.placements_with_allele || [])
    .map((placement) => placement.seq_id)
    .filter((seqId) => /^(NM|NR|NG|NP|XM|XR|XP)_/i.test(String(seqId || "")))
    .map((seqId) => String(seqId).trim());
  return [...new Set(accessions)].sort((a, b) => refSeqPriority(a) - refSeqPriority(b) || a.localeCompare(b));
}

function refSeqPriority(accession) {
  if (/^NM_/i.test(accession)) return 0;
  if (/^NR_/i.test(accession)) return 1;
  if (/^NG_/i.test(accession)) return 2;
  if (/^NP_/i.test(accession)) return 3;
  return 4;
}

function normalizeGeneSymbol(value) {
  const symbol = String(value || "").trim();
  return /^[A-Z][A-Z0-9-]{1,20}$/.test(symbol) ? symbol : "";
}

function parseNcbiAlleles(json, snpPageHtml = "", preferredFrequencies = null) {
  const placement = json.primary_snapshot_data?.placements_with_allele?.find(
    (item) =>
      item.is_ptlp &&
      item.placement_annot?.seq_type === "refseq_chromosome" &&
      item.placement_annot?.mol_type === "genomic" &&
      !item.placement_annot?.is_aln_opposite_orientation,
  );

  if (!placement) {
    throw new Error("NCBI primary chromosome placement bulunamadı");
  }

  const spdis = placement.alleles
    .map((item) => item.allele?.spdi)
    .filter((spdi) => spdi && isDnaSequenceOrEmpty(spdi.deleted_sequence) && isDnaSequenceOrEmpty(spdi.inserted_sequence))
    .map((spdi) => ({
      ...spdi,
      deleted_sequence: String(spdi.deleted_sequence || "").toUpperCase(),
      inserted_sequence: String(spdi.inserted_sequence || "").toUpperCase(),
    }));
  const referenceSpdi = spdis.find((spdi) => spdi.deleted_sequence === spdi.inserted_sequence) ||
    spdis.find((spdi) => spdi.deleted_sequence) ||
    spdis[0];
  const referenceSequence = referenceSpdi?.deleted_sequence || "";
  const reference = normalizeAlleleLabel(referenceSequence);
  const alternates = uniqueAlleleLabels(
    spdis
      .filter((spdi) => spdi.inserted_sequence !== referenceSequence)
      .map((spdi) => spdi.inserted_sequence),
  );
  const observedAlleles = parseNcbiObservedAlleles(json, reference);
  const alleleFrequencies = preferredFrequencies || parseNcbiTopmedGlobalFrequencies(json) || parseNcbiAlfaTotalGlobalFrequencies(snpPageHtml) || parseNcbiGlobalFrequencies(json);
  const activeAlternates = observedAlleles.filter((allele) => allele !== reference && alternates.includes(allele));
  const chromosome = chromosomeFromRefSeq(placement.seq_id);
  const alleleSequenceByLabel = {};
  [referenceSequence, ...spdis.map((spdi) => spdi.inserted_sequence)].forEach((sequence) => {
    const label = normalizeAlleleLabel(sequence);
    if (label) {
      alleleSequenceByLabel[label] = String(sequence || "").toUpperCase();
    }
  });

  if (!reference || !alternates.length) {
    throw new Error("NCBI tek baz ref/alt alleli bulunamadı");
  }

  return {
    id: `rs${json.refsnp_id}`,
    reference,
    referenceSequence,
    referenceSpan: referenceSequence.length,
    alternates,
    activeAlternates: activeAlternates.length ? activeAlternates : alternates,
    observedAlleles: observedAlleles.length ? observedAlleles : [reference, ...alternates],
    alleleSequenceByLabel,
    alleleFrequencies,
    alleles: [reference, ...alternates],
    seqId: placement.seq_id,
    chromosome,
    position0: referenceSpdi.position,
    position1: referenceSpdi.position + 1,
    variantType: alleleModelVariantType(referenceSequence, alternates.map((allele) => alleleSequenceByLabel[allele] ?? allele)),
    assembly: placement.placement_annot?.seq_id_traits_by_assembly?.[0]?.assembly_name || "NCBI RefSeq",
  };
}

function isDnaSequenceOrEmpty(sequence) {
  return /^[ACGT]*$/i.test(String(sequence ?? ""));
}

function normalizeAlleleLabel(sequence) {
  if (sequence == null) {
    return "";
  }
  const normalized = String(sequence).trim().toUpperCase();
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

function uniqueAlleleLabels(values) {
  return [...new Set((values || []).map(normalizeAlleleLabel).filter(Boolean))];
}

function alleleModelVariantType(referenceSequence, alternateSequences) {
  const referenceLength = String(referenceSequence || "").length;
  return alternateSequences.some((sequence) => String(sequence || "").length !== referenceLength || referenceLength !== 1)
    ? "indel"
    : "snv";
}

function parseNcbiTopmedGlobalFrequencies(json) {
  return parseNcbiStudyFrequencies(json, /^TOPMED$/i, "NCBI TOPMed Global");
}

function parseNcbiStudyFrequencies(json, studyPattern, sourceLabel) {
  const counts = new Map();
  let total = 0;

  (json.primary_snapshot_data?.allele_annotations || []).forEach((annotation) => {
    (annotation.frequency || []).forEach((frequency) => {
      const study = String(frequency.study_name || frequency.study || "").trim();
      const allele = normalizeAlleleLabel(frequency.observation?.inserted_sequence);
      const count = Number(frequency.allele_count || 0);
      const entryTotal = Number(frequency.total_count || frequency.total || 0);

      if (!studyPattern.test(study) || !allele || count < 0 || entryTotal <= 0) {
        return;
      }

      counts.set(allele, Math.max(counts.get(allele) || 0, count));
      total = Math.max(total, entryTotal);
    });
  });

  if (!total || !counts.size) {
    return null;
  }

  const values = {};
  counts.forEach((count, allele) => {
    values[allele] = {
      count,
      total,
      percent: (count / total) * 100,
    };
  });

  return {
    source: sourceLabel,
    total,
    values,
  };
}

function parseNcbiAlfaTotalGlobalFrequencies(html) {
  const rows = String(html || "").match(/<tr\b[\s\S]*?<\/tr>/gi) || [];
  const totalGlobalRows = rows
    .map(parseNcbiPopfreqRow)
    .filter((row) => row && row.population === "Total" && row.group === "Global" && row.sampleSize > 0);

  if (!totalGlobalRows.length) {
    return null;
  }

  const maxSampleSize = Math.max(...totalGlobalRows.map((row) => row.sampleSize));
  const values = {};
  totalGlobalRows
    .filter((row) => row.sampleSize === maxSampleSize)
    .forEach((row) => {
      [...row.refAlleles, ...row.altAlleles].forEach((entry) => {
        if (!entry || !entry.allele || !Number.isFinite(entry.ratio)) {
          return;
        }
        values[entry.allele] = {
          count: Math.round(row.sampleSize * entry.ratio),
          total: row.sampleSize,
          percent: entry.ratio * 100,
        };
      });
    });

  if (!Object.keys(values).length) {
    return null;
  }

  return {
    source: "NCBI Total Global",
    total: maxSampleSize,
    values,
  };
}

function parseNcbiPopfreqRow(rowHtml) {
  const cells = [...String(rowHtml || "").matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)]
    .map((match) => cleanHtmlCell(match[1]));

  if (cells.length < 5) {
    return null;
  }

  return {
    population: cells[0],
    group: cells[1],
    sampleSize: Number(cells[2].replace(/[^\d]/g, "")) || 0,
    refAlleles: parseNcbiAlleleRatios(cells[3]),
    altAlleles: parseNcbiAlleleRatios(cells[4]),
  };
}

function parseNcbiAlleleRatios(text) {
  return [...String(text || "").matchAll(/\b([ACGT]+|DEL|-)\s*=\s*([0-9]*\.?[0-9]+)\b/gi)]
    .map((match) => ({
      allele: normalizeAlleleLabel(match[1]),
      ratio: Number(match[2]),
    }))
    .filter((entry) => entry.allele && Number.isFinite(entry.ratio));
}

function cleanHtmlCell(text) {
  return String(text || "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, " ")
    .trim();
}

function parseNcbiGlobalFrequencies(json) {
  const studies = new Map();
  (json.primary_snapshot_data?.allele_annotations || []).forEach((annotation) => {
    (annotation.frequency || []).forEach((frequency) => {
      const allele = normalizeAlleleLabel(frequency.observation?.inserted_sequence);
      const count = Number(frequency.allele_count || 0);
      if (!allele || count <= 0) {
        return;
      }

      const study = String(frequency.study_name || frequency.study || "NCBI frequency").trim();
      if (!studies.has(study)) {
        studies.set(study, { source: study, counts: new Map(), explicitTotal: 0 });
      }

      const group = studies.get(study);
      group.counts.set(allele, Math.max(group.counts.get(allele) || 0, count));
      const total = Number(frequency.total_count || frequency.total || 0);
      if (total > group.explicitTotal) {
        group.explicitTotal = total;
      }
    });
  });

  const candidates = [...studies.values()]
    .map((group) => {
      const inferredTotal = [...group.counts.values()].reduce((sum, count) => sum + count, 0);
      const total = group.explicitTotal || inferredTotal;
      const values = {};
      group.counts.forEach((count, allele) => {
        values[allele] = {
          count,
          total,
          percent: total > 0 ? (count / total) * 100 : null,
        };
      });
      return {
        source: group.source,
        total,
        values,
        isTotal: isTotalFrequencySource(group.source),
        score: frequencySourceScore(group.source, total, group.counts.size),
      };
    })
    .filter((candidate) => candidate.total > 0 && Object.keys(candidate.values).length > 0)
    .sort((a, b) =>
      Number(b.isTotal) - Number(a.isTotal) ||
      b.total - a.total ||
      b.score - a.score ||
      a.source.localeCompare(b.source));

  return candidates[0] || { source: "", total: 0, values: {} };
}

function isTotalFrequencySource(source) {
  return /\bTOTAL\b/i.test(String(source || ""));
}

function frequencySourceScore(source, total, alleleCount) {
  const label = String(source || "").toUpperCase();
  let score = Math.min(total, 1_000_000) / 1_000_000;
  if (alleleCount >= 2) score += 1;
  if (label.includes("TOTAL")) score += 10;
  if (label.includes("GLOBAL")) score += 6;
  if (label.includes("ALFA")) score += 4;
  if (label.includes("1000GENOMES") || label.includes("1000 GENOMES")) score += 3;
  if (label.includes("GNOMAD")) score += 2;
  return score;
}

function parseNcbiObservedAlleles(json, reference) {
  const supportByAllele = new Map();
  (json.primary_snapshot_data?.allele_annotations || []).forEach((annotation) => {
    (annotation.frequency || []).forEach((frequency) => {
      const allele = normalizeAlleleLabel(frequency.observation?.inserted_sequence);
      const count = Number(frequency.allele_count || 0);
      if (allele && count > 0) {
        supportByAllele.set(allele, Math.max(supportByAllele.get(allele) || 0, count));
      }
    });
  });

  const observed = [...supportByAllele.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([allele]) => allele);

  if (reference && observed.includes(reference)) {
    return [reference, ...observed.filter((allele) => allele !== reference)];
  }

  return observed;
}

function chromosomeFromRefSeq(seqId) {
  const match = /^NC_0+(\d+)\./.exec(seqId || "");
  if (!match) {
    return null;
  }

  const chromosomeNumber = Number(match[1]);
  if (chromosomeNumber >= 1 && chromosomeNumber <= 22) {
    return String(chromosomeNumber);
  }
  if (chromosomeNumber === 23) {
    return "X";
  }
  if (chromosomeNumber === 24) {
    return "Y";
  }
  if (chromosomeNumber === 12920) {
    return "MT";
  }
  return null;
}

function parsePubmedArticles(xml) {
  return [...xml.matchAll(/<PubmedArticle\b[\s\S]*?<\/PubmedArticle>/g)].map((match) => {
    const articleXml = match[0];
    const pmid = textFromXml(articleXml, "PMID");
    const title = textFromXml(articleXml, "ArticleTitle");
    const abstractText = [...articleXml.matchAll(/<AbstractText\b[^>]*>([\s\S]*?)<\/AbstractText>/g)]
      .map((abstractMatch) => cleanXmlText(abstractMatch[1]))
      .join(" ");
    return { pmid, title, abstractText };
  });
}

function parsePubmedAliases(articles, rsId) {
  const aliases = [];
  const seen = new Set();
  const rsPattern = new RegExp(rsId, "i");

  articles.forEach((article) => {
    const text = normalizeLiteratureText(`${article.title}. ${article.abstractText}`);
    if (!rsPattern.test(text)) {
      return;
    }

    pairedNotationsForRs(text, rsId).forEach(({ notation, gene }) => {
      const label = gene ? `${gene} (${notation}, ${rsId})` : `${notation}, ${rsId}`;
      const key = aliasKey(gene, notation);
      if (!seen.has(key)) {
        seen.add(key);
        aliases.push({ label, notation, gene, pmid: article.pmid, title: article.title });
      }
    });
  });

  return aliases.slice(0, 5);
}

function pairedNotationsForRs(text, rsId) {
  const pairs = [];
  const rsMatches = [...text.matchAll(new RegExp(rsId, "gi"))];
  rsMatches.forEach((rsMatch) => {
    const rsIndex = rsMatch.index;
    const before = text.slice(Math.max(0, rsIndex - 95), rsIndex);
    const after = text.slice(rsIndex + rsId.length, rsIndex + rsId.length + 55);
    const beforeNotation = lastNotationBeforeRs(before);
    const afterNotation = firstNotationAfterRs(after);
    const notationMatch = beforeNotation || afterNotation;
    if (notationMatch) {
      pairs.push(notationMatch);
    }
  });
  return pairs;
}

function lastNotationBeforeRs(text) {
  const lastOtherRs = Math.max(text.lastIndexOf("rs"), text.lastIndexOf("RS"));
  const localText = lastOtherRs >= 0 ? text.slice(lastOtherRs + 2) : text;
  const matches = [...localText.matchAll(/([-\u2212]?\s*\d{1,6}\s*[ACGT]\s*(?:\/|>|&gt;)\s*[ACGT])/gi)];
  const notationMatch = matches.at(-1);
  if (!notationMatch) {
    return null;
  }
  const notation = normalizeSnpNotation(notationMatch[1]);
  const before = localText.slice(0, notationMatch.index);
  return { notation, gene: extractNearbyGene(before) };
}

function firstNotationAfterRs(text) {
  const nextOtherRs = text.search(/rs\d+/i);
  const localText = nextOtherRs >= 0 ? text.slice(0, nextOtherRs) : text;
  const notationMatch = /([-\u2212]?\s*\d{1,6}\s*[ACGT]\s*(?:\/|>|&gt;)\s*[ACGT])/i.exec(localText);
  if (!notationMatch) {
    return null;
  }
  const notation = normalizeSnpNotation(notationMatch[1]);
  const before = localText.slice(0, notationMatch.index);
  return { notation, gene: extractNearbyGene(before) };
}

function textFromXml(xml, tagName) {
  const match = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`).exec(xml);
  return match ? cleanXmlText(match[1]) : "";
}

function cleanXmlText(text) {
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeLiteratureText(text) {
  return text
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeSnpNotation(notation) {
  return notation
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .replace(/\s*([/>])\s*/g, "$1")
    .replace(/^-\s+/, "-")
    .trim()
    .toUpperCase();
}

function aliasKey(gene, notation) {
  const normalizedNotation = notation
    .replace(/\s+/g, "")
    .replace(">", "/")
    .toUpperCase();
  return normalizedNotation;
}

function extractNearbyGene(text) {
  const cleaned = text.replace(/[()]/g, " ").trim();
  const matches = [...cleaned.matchAll(/\b([A-Z][A-Z0-9]{1,8}(?:-[A-Z0-9]{1,6})?)\b/g)];
  const ignored = new Set(["DNA", "RNA", "SNP", "PCR", "RFLP", "MMP"]);
  for (let index = matches.length - 1; index >= 0; index -= 1) {
    const gene = matches[index][1];
    if (!ignored.has(gene)) {
      return gene;
    }
  }
  return "";
}

function fetchText(url, timeoutMs = remoteTimeoutMs) {
  const client = url.startsWith("https:") ? https : http;
  return new Promise((resolve, reject) => {
    let body = "";
    let receivedBytes = 0;
    let settled = false;

    const fail = (error, remoteResponse) => {
      if (settled) {
        return;
      }
      settled = true;
      if (remoteResponse) {
        remoteResponse.resume();
      }
      reject(error);
    };

    const remoteRequest = client
      .get(url, {
        headers: {
          Accept: url.startsWith(ensemblBaseUrl) ? "application/json" : "*/*",
          "User-Agent": "TrakCut/0.2.4 (myildiz@live.com)",
        },
      }, (remoteResponse) => {
        if (remoteResponse.statusCode < 200 || remoteResponse.statusCode >= 300) {
          fail(new Error(`Uzak servis yanıtı başarısız: ${remoteResponse.statusCode}`), remoteResponse);
          return;
        }

        remoteResponse.setEncoding("utf8");
        remoteResponse.on("data", (chunk) => {
          receivedBytes += Buffer.byteLength(chunk, "utf8");
          if (receivedBytes > maxRemoteBytes) {
            remoteRequest.destroy(new Error("Uzak servis yanıtı çok büyük"));
            return;
          }
          body += chunk;
        });
        remoteResponse.on("end", () => {
          if (settled) {
            return;
          }
          settled = true;
          resolve(body);
        });
      })
      .on("error", (error) => fail(error));

    remoteRequest.setTimeout(timeoutMs, () => {
      remoteRequest.destroy(new Error("Uzak servis zaman aşımına uğradı"));
    });
  });
}

function parseEmbossEnzymes(text, commercialByName, suppliersByCode) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split(/\s+/))
    .filter((columns) => columns.length >= 6)
    .map(([name, motif, , ncuts, , c1]) => {
      const supplierCodes = commercialByName.get(name) || [];
      const suppliers = supplierCodes.map((code) => suppliersByCode.get(code) || code);
      return {
        name,
        motif: motif.toUpperCase(),
        cut: Number(c1) || 0,
        cuts: Number(ncuts) || 0,
        set: "rebase",
        supplierCodes,
        suppliers,
        commercial: supplierCodes.length > 0,
        priority: commercialPriority(supplierCodes),
      };
    })
    .filter((enzyme) => enzyme.cuts > 0 && /^[ACGTRYSWKMBDHVN]+$/.test(enzyme.motif));
}

function parseType2CommercialAvailability(text) {
  const commercialByName = new Map();
  const records = text.split(/\n\s*<1>/).slice(1);

  records.forEach((record) => {
    const name = record.match(/^([^\r\n]+)/)?.[1]?.trim();
    const supplierCodes = record.match(/<5>\s*([A-Z]+)/)?.[1]?.trim();
    if (name && supplierCodes) {
      commercialByName.set(name, [...new Set(supplierCodes.split(""))]);
    }
  });

  return commercialByName;
}

function parseSupplierCodes(text) {
  const suppliers = new Map();
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^[A-Z]\s+/.test(line))
    .forEach((line) => {
      const code = line.slice(0, 1);
      const name = line.slice(1).trim();
      suppliers.set(code, name);
    });
  return suppliers;
}

function commercialPriority(supplierCodes) {
  let priority = supplierCodes.length;
  if (supplierCodes.includes("N")) priority += 100;
  if (supplierCodes.includes("B")) priority += 90;
  return priority;
}

function startServer(options = {}) {
  const host = options.host || defaultHost;
  const port = Number.isFinite(Number(options.port)) ? Number(options.port) : defaultPort;

  if (server.listening) {
    const address = server.address();
    const activePort = typeof address === "object" && address ? address.port : port;
    return Promise.resolve({
      server,
      host,
      port: activePort,
      url: `http://${host}:${activePort}`,
    });
  }

  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.off("error", onError);
      const address = server.address();
      const activePort = typeof address === "object" && address ? address.port : port;
      resolve({
        server,
        host,
        port: activePort,
        url: `http://${host}:${activePort}`,
      });
    };

    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, host);
  });
}

function stopServer() {
  if (!server.listening) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

if (require.main === module) {
  startServer()
    .then(({ url }) => {
      console.log(`TrakCut is running at ${url}/index.html`);
    })
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    });
}

module.exports = {
  startServer,
  stopServer,
  parseEmbossEnzymes,
  parseType2CommercialAvailability,
  parseSupplierCodes,
};
