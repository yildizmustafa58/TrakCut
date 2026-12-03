// Copyright (c) 2026 Mustafa Yildiz and Metin Budak. Released under the MIT License. See LICENSE.
const http = require("http");
const https = require("https");
const tls = require("tls");
const { createHash, X509Certificate } = require("crypto");
const { AsyncLocalStorage } = require("async_hooks");
const net = require("net");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const defaultHost = process.env.HOST || "0.0.0.0";
const defaultPort = Number(process.env.PORT) || 4173;
const root = __dirname;
const resolvedStaticRoot = fs.realpathSync(root);
const resolvedAssetsRoot = path.join(resolvedStaticRoot, "assets");
const maxRemoteBytes = 8 * 1024 * 1024;
const maxRequestUrlLength = 2048;
const remoteTimeoutMs = 45000;
const apiCacheTtlMs = 10 * 60 * 1000;
const variantCacheTtlMs = 24 * 60 * 60 * 1000;
const remoteRetryHosts = new Set(["api.ncbi.nlm.nih.gov", "www.ncbi.nlm.nih.gov", "eutils.ncbi.nlm.nih.gov", "rest.ensembl.org"]);
const maxRemoteRetryDelayMs = 1500;
const ncbiEutilsHost = "eutils.ncbi.nlm.nih.gov";
const defaultNcbiEmail = "trakcut@trakya.edu.tr";
const ncbiEutilsSpacingMs = 350;
let nextNcbiEutilsAt = 0;
const maxApiCacheEntries = 500;
const maxApiCacheBytes = 8 * 1024 * 1024;
const maxNcbiRawCacheEntries = 25;
const ncbiRawCacheTtlMs = 60 * 1000;
const maxRefSnpLookups = 5;
const rebaseBaseUrl = process.env.TRAKCUT_REBASE_BASE_URL || "https://rebase.neb.com/rebase/";
const ensemblBaseUrl = "https://rest.ensembl.org";
const ncbiRefsnpBaseUrl = "https://api.ncbi.nlm.nih.gov/variation/v0/refsnp/";
const ncbiSnpPageBaseUrl = "https://www.ncbi.nlm.nih.gov/snp/rs";
// GRCh38 primary chromosome accessions from the Genome Reference Consortium.
// https://www.ncbi.nlm.nih.gov/grc/human/data?asm=GRCh38
const grch38ChromosomeVersions = Object.freeze({
  "1": 11, "2": 12, "3": 12, "4": 12, "5": 10, "6": 12, "7": 14, "8": 11,
  "9": 12, "10": 11, "11": 10, "12": 12, "13": 11, "14": 9, "15": 10,
  "16": 10, "17": 11, "18": 10, "19": 10, "20": 11, "21": 9, "22": 11,
  X: 11, Y: 10,
});
const pubmedSearchBaseUrl = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi";
const pubmedFetchBaseUrl = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi";
const geneSummaryBaseUrl = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi";
const trustedUpdateOwner = "yildizmustafa58";
const trustedUpdateRepository = "TrakCut";
const productionHost = "trakcut.onrender.com";
const additionalPublicHosts = readPublicHosts(process.env.TRAKCUT_PUBLIC_HOSTS);
const publicHosts = new Set([productionHost, ...additionalPublicHosts]);
const trustLoopbackProxy = String(process.env.TRAKCUT_TRUST_PROXY || "").trim().toLowerCase() === "loopback";
const proxyConfigurationProvided = process.env.TRAKCUT_PUBLIC_HOSTS !== undefined ||
  process.env.TRAKCUT_TRUST_PROXY !== undefined;
const loopbackProxyPeers = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const rebaseRefreshPath = "/api/rebase/refresh";
const securityTxtPath = "/.well-known/security.txt";
const bundledEnzymeCachePath = path.join(root, "assets", "rebase-enzymes.json");
const rebasePinned = process.env.TRAKCUT_REBASE_PINNED === "1" ||
  process.env.RENDER_EXTERNAL_HOSTNAME === productionHost;
const runtimeCacheDir = process.env.TRAKCUT_CACHE_DIR || path.join(root, ".cache");
const runtimeEnzymeCachePath = path.join(runtimeCacheDir, "rebase-enzymes.json");
const rebaseIssuerCertificatePath = path.join(root, "assets", "zerossl-ecc-dv-ssl-ca-2.pem");
const rebaseIssuerCertificate = new X509Certificate(fs.readFileSync(rebaseIssuerCertificatePath, "utf8"));
const expectedRebaseIssuerFingerprint = "BE:C8:4F:CE:0D:AA:42:3F:3B:3E:ED:38:EA:48:06:6C:C5:61:8F:52:44:AD:65:CD:9F:86:24:A8:13:FA:4C:3D";
const defaultCaCertificates = typeof tls.getCACertificates === "function"
  ? tls.getCACertificates("default")
  : tls.rootCertificates;
const isRebaseIssuerSignedByTrustedRoot = defaultCaCertificates.some((pem) => {
  const rootCertificate = new X509Certificate(pem);
  return rebaseIssuerCertificate.issuer === rootCertificate.subject &&
    rebaseIssuerCertificate.verify(rootCertificate.publicKey);
});
if (!rebaseIssuerCertificate.ca ||
    rebaseIssuerCertificate.fingerprint256 !== expectedRebaseIssuerFingerprint ||
    Date.parse(rebaseIssuerCertificate.validFrom) > Date.now() ||
    Date.parse(rebaseIssuerCertificate.validTo) < Date.now() ||
    !isRebaseIssuerSignedByTrustedRoot) {
  throw new Error("Bundled REBASE certificate chain does not match its verified fingerprint");
}
const rebaseHttpsAgent = new https.Agent({
  ca: [...defaultCaCertificates, rebaseIssuerCertificate.toString()],
});
const apiRateLimitWindowMs = 60 * 1000;
const apiRateLimitMaxBuckets = 10000;
const apiRateLimits = new Map();
const rebaseRefreshCooldownMs = 10 * 60 * 1000;
const maxConcurrentRemoteRequests = 8;
const maxConcurrentRemoteRequestsPerClient = 4;
let activeRemoteRequests = 0;
const activeRemoteRequestsByClient = new Map();
const requestContext = new AsyncLocalStorage();
const compressedStaticBodies = new Map();
let enzymeCache = null;
let enzymeRefreshPromise = null;
let lastEnzymeRefreshAttemptAt = 0;
let lastEnzymeRefreshSuccessAt = 0;
let enzymeCacheSource = "REBASE bundled snapshot";
let enzymeCacheSavedAt = null;
let enzymeCacheSha256 = null;
let enzymeCacheCleavageSource = null;
const REBASE_CATALOG_SCHEMA = 2;
let desktopPlatform = "";
const ncbiCache = new Map();
const ncbiRawCache = new Map();
const ncbiPlacementCache = new Map();
const ncbiSequenceCache = new Map();
const pubmedCache = new Map();
const ensemblCache = new Map();
const ensemblVariantCache = new Map();
const ensemblSequenceCache = new Map();
let offlineVariantCache = null;
const cacheByteCounts = new WeakMap();

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml; charset=utf-8",
  ".ico": "image/x-icon",
};

const securityHeaders = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Strict-Transport-Security": "max-age=31536000",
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
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
].join("; ");

function readPublicHosts(value) {
  const hosts = new Set();
  String(value || "").split(",").forEach((entry, index) => {
    const hostname = entry.trim().toLowerCase();
    if (!hostname) return;
    const validLabels = hostname.length <= 253 && hostname.split(".").every((label) =>
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
    // Local listener names and IP literals must keep their existing HTTP rules.
    if (!validLabels || hostname === "localhost" || net.isIP(hostname)) {
      // Do not echo an invalid value: it may contain credentials or control characters.
      console.warn(`[TrakCut] Ignoring invalid TRAKCUT_PUBLIC_HOSTS entry ${index + 1}; use a DNS hostname without a scheme, port, path or wildcard.`);
      return;
    }
    hosts.add(hostname);
  });
  return hosts;
}

function clientAddress(request) {
  if (trustLoopbackProxy && loopbackProxyPeers.has(request.socket?.remoteAddress)) {
    const forwardedFor = request.headers?.["x-forwarded-for"];
    if (typeof forwardedFor === "string") {
      const forwardedAddress = forwardedFor.split(",").at(-1).trim();
      if (net.isIP(forwardedAddress)) return forwardedAddress;
    }
    return request.socket.remoteAddress;
  }
  const headerName = String(process.env.TRAKCUT_TRUSTED_CLIENT_IP_HEADER || "").trim().toLowerCase();
  const cloudflareRay = request.headers?.["cf-ray"];
  const requestCameThroughCloudflare = typeof cloudflareRay === "string" &&
    /^[a-f0-9]{16,32}-[a-z0-9]{3,6}$/i.test(cloudflareRay.trim());
  if (headerName === "cf-connecting-ip" && requestCameThroughCloudflare) {
    const forwardedAddress = request.headers[headerName];
    if (typeof forwardedAddress === "string" && net.isIP(forwardedAddress.trim())) {
      return forwardedAddress.trim();
    }
  }
  return request.socket?.remoteAddress || "unknown";
}

function normalizeRateLimitAddress(address) {
  const candidate = String(address || "").trim().toLowerCase();
  const addressType = net.isIP(candidate);
  if (addressType === 4) {
    return `ipv4:${candidate.split(".").map((part) => String(Number(part))).join(".")}`;
  }
  if (addressType !== 6) {
    return "unknown";
  }

  try {
    const normalized = new URL(`http://[${candidate}]/`).hostname.slice(1, -1);
    const [left, right = ""] = normalized.split("::");
    const leftWords = left ? left.split(":") : [];
    const rightWords = right ? right.split(":") : [];
    const zeroCount = 8 - leftWords.length - rightWords.length;
    const words = [...leftWords, ...Array(Math.max(0, zeroCount)).fill("0"), ...rightWords]
      .map((word) => Number.parseInt(word || "0", 16));

    if (words.length === 8 && words.slice(0, 5).every((word) => word === 0) && words[5] === 0xffff) {
      const ipv4 = [words[6] >> 8, words[6] & 0xff, words[7] >> 8, words[7] & 0xff].join(".");
      return `ipv4:${ipv4}`;
    }
    if (words.length !== 8 || words.some((word) => !Number.isInteger(word) || word < 0 || word > 0xffff)) {
      return "unknown";
    }
    const prefix = words.slice(0, 4).map((word) => word.toString(16)).join(":");
    return `ipv6:${prefix}/64`;
  } catch {
    return "unknown";
  }
}

function isAllowedHostHeader(hostHeader, localPort) {
  if (typeof hostHeader !== "string" || hostHeader !== hostHeader.trim() || !hostHeader) {
    return false;
  }
  let parsed;
  try {
    parsed = new URL(`http://${hostHeader}`);
  } catch {
    return false;
  }
  if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) {
    return false;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (hostname === "127.0.0.1" || hostname === "localhost") {
    const requestedPort = parsed.port ? Number(parsed.port) : 80;
    return Number.isInteger(localPort) && requestedPort === localPort;
  }
  // Keep Render's existing acceptance rules; new hosts require an exact bare name.
  // Checking the original value also rejects an explicit :80, which URL normalizes away.
  return (hostname === productionHost && !parsed.port) ||
    (additionalPublicHosts.has(hostname) && hostHeader.toLowerCase() === hostname);
}

function requestOrigin(request) {
  // The Host allowlist has already been checked. Never infer the scheme from
  // a client-supplied forwarding header.
  const host = new URL(`http://${request.headers.host}`).host;
  return `${publicHosts.has(host) ? "https" : "http"}://${host}`;
}

function isAllowedRefreshRequest(request) {
  const { origin, "sec-fetch-site": fetchSite, "x-trakcut-refresh": intent } = request.headers;
  return intent === "1" &&
    (origin === undefined || origin === requestOrigin(request)) &&
    (fetchSite === undefined || fetchSite === "same-origin");
}

function rateLimitRule(requestPath) {
  if (requestPath === rebaseRefreshPath) {
    return { bucket: "rebase-refresh", windowMs: rebaseRefreshCooldownMs, maxRequests: 2 };
  }
  if (requestPath.startsWith("/api/ensembl/")) {
    return { bucket: "ensembl", windowMs: apiRateLimitWindowMs, maxRequests: 60 };
  }
  if (requestPath.startsWith("/api/pubmed/")) {
    return { bucket: "pubmed", windowMs: apiRateLimitWindowMs, maxRequests: 30 };
  }
  if (requestPath.startsWith("/api/ncbi/")) {
    return { bucket: "ncbi", windowMs: apiRateLimitWindowMs, maxRequests: 60 };
  }
  if (requestPath === "/api/health") {
    return { bucket: "health", windowMs: apiRateLimitWindowMs, maxRequests: 120 };
  }
  return { bucket: "api", windowMs: apiRateLimitWindowMs, maxRequests: 240 };
}

function applyApiRateLimit(request, response, requestPath) {
  const rule = rateLimitRule(requestPath);
  const now = Date.now();
  const key = `${normalizeRateLimitAddress(clientAddress(request))}:${rule.bucket}`;
  const current = apiRateLimits.get(key);
  if (!current || current.resetAt <= now) {
    apiRateLimits.set(key, { count: 1, resetAt: now + rule.windowMs });
  } else if (current.count >= rule.maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil((current.resetAt - now) / 1000));
    response.writeHead(429, {
      ...securityHeaders,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Retry-After": String(retryAfterSeconds),
    });
    response.end(JSON.stringify({ error: "İstek sınırına ulaşıldı. Daha sonra tekrar deneyin.", code: "RATE_LIMITED" }));
    return false;
  } else {
    current.count += 1;
  }

  if (apiRateLimits.size > apiRateLimitMaxBuckets) {
    for (const [bucketKey, bucket] of apiRateLimits) {
      if (bucket.resetAt <= now) apiRateLimits.delete(bucketKey);
      if (apiRateLimits.size <= apiRateLimitMaxBuckets) break;
    }
    while (apiRateLimits.size > apiRateLimitMaxBuckets) {
      apiRateLimits.delete(apiRateLimits.keys().next().value);
    }
  }
  return true;
}

const server = http.createServer({
  headersTimeout: 10_000,
  requestTimeout: 15_000,
  keepAliveTimeout: 5_000,
  connectionsCheckingInterval: 1_000,
}, (request, response) => {
  const rateLimitAddress = normalizeRateLimitAddress(clientAddress(request));
  requestContext.run({ rateLimitAddress }, () => handleRequest(request, response));
});

function handleRequest(request, response) {
  if (!isAllowedHostHeader(request.headers.host, request.socket.localPort)) {
    response.writeHead(421, {
      ...securityHeaders,
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    });
    response.end("Misdirected request");
    return;
  }

  if (String(request.url || "").length > maxRequestUrlLength) {
    response.writeHead(414, {
      ...securityHeaders,
      "Content-Type": "text/plain; charset=utf-8",
    });
    response.end("URI too long");
    return;
  }

  const apiPath = String(request.url || "").split("?", 1)[0];
  let decodedRequestPath;
  try {
    decodedRequestPath = decodeURIComponent(apiPath);
  } catch {
    sendTextError(response, 400, "Bad request");
    return;
  }
  if (!decodedRequestPath.startsWith("/") || decodedRequestPath.startsWith("//") ||
      /[\\\u0000-\u001f\u007f]/.test(decodedRequestPath) ||
      /%[a-f0-9]{2}/i.test(decodedRequestPath) ||
      decodedRequestPath.split("/").some((segment) => segment === "." || segment === "..")) {
    sendTextError(response, 400, "Bad request");
    return;
  }

  const isRebaseRefresh = apiPath === rebaseRefreshPath;
  if (isRebaseRefresh ? request.method !== "POST" : (request.method !== "GET" && request.method !== "HEAD")) {
    sendBody(request, response, 405, {
      ...securityHeaders,
      Allow: isRebaseRefresh ? "POST" : "GET, HEAD",
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    }, "Method not allowed");
    return;
  }
  if (isRebaseRefresh) {
    if (!isAllowedRefreshRequest(request)) {
      sendJson(request, response, 403, { code: "REFRESH_ORIGIN_DENIED", error: "Refresh request not allowed" });
      return;
    }
    if (request.url !== rebaseRefreshPath || request.headers["transfer-encoding"] ||
        (request.headers["content-length"] && request.headers["content-length"] !== "0")) {
      sendJson(request, response, 400, { error: "Refresh does not accept parameters or a body" });
      return;
    }
  }
  if (apiPath.startsWith("/api/") && !applyApiRateLimit(request, response, apiPath)) {
    return;
  }

  if (request.url === "/api/rebase/enzymes") {
    serveRebaseEnzymes(request, response);
    return;
  }

  if (isRebaseRefresh) {
    void serveRebaseRefresh(request, response);
    return;
  }

  if (request.url === "/api/app/update-check") {
    serveAppUpdateCheck(request, response);
    return;
  }

  if (request.url === "/api/health") {
    sendJson(request, response, 200, { ok: true, version: readAppVersion() }, "no-store");
    return;
  }

  if (request.url === "/api/app/info") {
    sendJson(request, response, 200, {
      version: readAppVersion(),
      publicContact: readContactEmail(process.env.TRAKCUT_PUBLIC_CONTACT),
      hasSecurityContact: Boolean(readSecurityContact()),
      rebasePinned,
    });
    return;
  }

  if (request.url === securityTxtPath) {
    serveSecurityTxt(request, response);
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

  const requestPath = decodedRequestPath === "/" ? "/index.html" : decodedRequestPath;
  void serveStaticFile(request, response, requestPath);
}

async function serveStaticFile(request, response, requestPath) {
  if (!isPublicStaticPath(requestPath)) {
    sendTextError(response, 404, "Not found");
    return;
  }

  const filePath = path.resolve(root, `.${requestPath}`);
  const isAssetRequest = requestPath.startsWith("/assets/");

  if (!isPathWithin(root, filePath) || (isAssetRequest && !isPathWithin(path.join(root, "assets"), filePath))) {
    sendTextError(response, 403, "Forbidden");
    return;
  }

  try {
    const realFilePath = await fs.promises.realpath(filePath);
    const relativePath = path.relative(resolvedStaticRoot, realFilePath);
    const canonicalRequestPath = `/${relativePath.split(path.sep).join("/")}`;
    if (!isPathWithin(resolvedStaticRoot, realFilePath) ||
        (isAssetRequest && !isPathWithin(resolvedAssetsRoot, realFilePath)) ||
        !isPublicStaticPath(canonicalRequestPath)) {
      sendTextError(response, 403, "Forbidden");
      return;
    }

    const data = await fs.promises.readFile(realFilePath);
    if (response.destroyed) return;
    const contentType = mimeTypes[path.extname(canonicalRequestPath)] || "text/plain; charset=utf-8";
    sendBody(request, response, 200, {
      ...securityHeaders,
      ...(contentType.startsWith("text/html") ? { "Content-Security-Policy": contentSecurityPolicy } : {}),
      "Content-Type": contentType,
      "Cache-Control": cacheControlForPath(canonicalRequestPath, contentType),
    }, data, realFilePath);
  } catch (error) {
    if (["ENOENT", "ENOTDIR", "EISDIR", "EACCES", "EPERM"].includes(error.code)) {
      sendTextError(response, 404, "Not found");
    } else {
      logServerError("Static file read", error);
      sendTextError(response, 500, "Request could not be completed");
    }
  }
}

function isPathWithin(basePath, targetPath) {
  const relativePath = path.relative(basePath, targetPath);
  return relativePath !== ".." && !relativePath.startsWith(`..${path.sep}`) && !path.isAbsolute(relativePath);
}

function sendTextError(response, status, message) {
  if (response.destroyed) return;
  if (response.headersSent) {
    response.destroy();
    return;
  }
  response.writeHead(status, {
    ...securityHeaders,
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
  });
  response.end(message);
}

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

function sendJson(request, response, status, payload, cacheControl = "no-store", extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(payload));
  sendBody(request, response, status, {
    ...securityHeaders,
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": cacheControl,
    ...extraHeaders,
  }, body);
}

function readContactEmail(value) {
  const email = String(value || "").trim();
  const [local, domain, extra] = email.split("@");
  if (email.length > 254 || extra !== undefined || !local || local.length > 64 ||
      !/^[A-Z0-9_+-]+(?:\.[A-Z0-9_+-]+)*$/i.test(local) ||
      !/^(?:[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?\.)+[A-Z]{2,63}$/i.test(domain || "")) {
    return "";
  }
  return email;
}

function readSecurityContact() {
  const email = readContactEmail(process.env.TRAKCUT_PUBLIC_CONTACT);
  const expires = String(process.env.TRAKCUT_SECURITY_EXPIRES || "");
  const deadline = Date.parse(expires);
  const now = Date.now();
  if (!email || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(expires) ||
      !Number.isFinite(deadline) || deadline <= now || deadline - now > 365 * 24 * 60 * 60 * 1000 ||
      new Date(deadline).toISOString().replace(".000Z", "Z") !== expires) {
    return null;
  }
  return { email, expires };
}

function serveSecurityTxt(request, response) {
  const contact = readSecurityContact();
  if (!contact) {
    sendTextError(response, 404, "Not found");
    return;
  }
  const origin = requestOrigin(request);
  const lines = [
    `Contact: mailto:${contact.email}`,
    `Expires: ${contact.expires}`,
    "Preferred-Languages: tr, en",
  ];
  // requestOrigin only assigns HTTPS to an allowed public hostname.
  if (origin.startsWith("https://")) lines.push(`Canonical: ${origin}${securityTxtPath}`);
  sendBody(request, response, 200, {
    ...securityHeaders,
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
  }, `${lines.join("\r\n")}\r\n`);
}

function logServerError(operation, error) {
  const detail = String(error?.message || error || "Unknown error")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .slice(0, 600);
  console.error(`[TrakCut] ${operation} failed: ${detail}`);
}

function sendApiError(request, response, status, error, operation, publicMessage, extraPayload = {}) {
  logServerError(operation, error);
  if (response.headersSent) {
    response.destroy();
    return;
  }
  sendJson(request, response, status, {
    ...extraPayload,
    error: publicMessage,
  });
}

function createUpstreamError(message, code, details = {}) {
  return Object.assign(new Error(message), details, { code });
}

function createUpstreamHttpError(targetUrl, status, body = "", retryAfter) {
  const ncbiVariant = targetUrl.hostname === "api.ncbi.nlm.nih.gov" &&
    /^\/variation\/v0\/refsnp\/\d{1,12}$/.test(targetUrl.pathname);
  const ensemblVariant = targetUrl.hostname === "rest.ensembl.org" &&
    /^\/variation\/human\/(rs\d{1,12})$/i.exec(targetUrl.pathname);
  let variantNotFound = status === 404 && Boolean(ncbiVariant || ensemblVariant);

  // Ensembl uses 400 for an unknown variant. Only its structured, exact
  // rsID-specific response is evidence of absence; arbitrary 400s are failures.
  if (status === 400 && ensemblVariant) {
    try {
      const payload = JSON.parse(body);
      variantNotFound = typeof payload?.error === "string" &&
        payload.error.trim().replace(/[.!]$/, "").toLowerCase() ===
          `${ensemblVariant[1].toLowerCase()} not found for human`;
    } catch {
      // A malformed or gateway-generated error body is not a missing variant.
    }
  }

  return createUpstreamError(
    `Uzak servis yanıtı başarısız: ${targetUrl.hostname} ${status}`,
    variantNotFound ? "VARIANT_NOT_FOUND" : "UPSTREAM_HTTP_ERROR",
    { upstreamStatus: status, retryAfter },
  );
}

function sendUpstreamApiError(request, response, error, operation, publicMessage) {
  if (error?.code === "VARIANT_NOT_FOUND") {
    sendApiError(request, response, 404, error, operation, "Bu rsID bulunamadı.", { code: "VARIANT_NOT_FOUND" });
    return;
  }
  const refSnpStatus = refSnpRecordError(error?.code);
  if (refSnpStatus) {
    sendApiError(request, response, refSnpStatus.status, error, operation, refSnpStatus.message, { code: error.code });
    return;
  }
  const busy = error?.code === "UPSTREAM_CAPACITY" ||
    error?.upstreamStatus === 429 || error?.upstreamStatus === 503;
  const timeout = ["UPSTREAM_TIMEOUT", "ETIMEDOUT", "ESOCKETTIMEDOUT"].includes(error?.code);
  sendApiError(request, response, busy ? 503 : 502, error, operation, publicMessage, {
    code: busy ? "UPSTREAM_BUSY" : timeout ? "UPSTREAM_TIMEOUT" : "UPSTREAM_UNAVAILABLE",
  });
}

function refSnpRecordError(code) {
  switch (code) {
    case "DBSNP_UNSUPPORTED": return { status: 422, message: "dbSNP bu rsID için güncel destek bildirmiyor." };
    case "DBSNP_WITHDRAWN": return { status: 410, message: "Bu rsID dbSNP tarafından geri çekildi." };
    case "DBSNP_MERGE_AMBIGUOUS": return { status: 422, message: "Bu rsID dbSNP’de birden fazla kayda birleştirildi." };
    default: return null;
  }
}

function sendBody(request, response, status, headers, body, staticCacheKey = "") {
  const buffer = Buffer.isBuffer(body) ? body : Buffer.from(String(body || ""));
  const contentType = String(headers["Content-Type"] || "");
  const compressionEligible = buffer.length > 1024 && /text|json|javascript|css|svg/.test(contentType);
  const acceptsGzip = /\bgzip\b/.test(String(request.headers["accept-encoding"] || ""));

  if (request.method === "HEAD") {
    if (compressionEligible && acceptsGzip) {
      const compressed = getCompressedStaticBody(buffer, staticCacheKey);
      response.writeHead(status, {
        ...headers,
        "Content-Encoding": "gzip",
        "Content-Length": compressed.length,
        Vary: "Accept-Encoding",
      });
    } else {
      response.writeHead(status, {
        ...headers,
        ...(compressionEligible ? { Vary: "Accept-Encoding" } : {}),
        "Content-Length": buffer.length,
      });
    }
    response.end();
    return;
  }

  if (!compressionEligible || !acceptsGzip) {
    response.writeHead(status, {
      ...headers,
      ...(compressionEligible ? { Vary: "Accept-Encoding" } : {}),
      "Content-Length": buffer.length,
    });
    response.end(buffer);
    return;
  }

  const compressed = getCompressedStaticBody(buffer, staticCacheKey);
  response.writeHead(status, {
    ...headers,
    "Content-Encoding": "gzip",
    "Content-Length": compressed.length,
    Vary: "Accept-Encoding",
  });
  response.end(compressed);
}

function getCompressedStaticBody(buffer, cacheKey) {
  if (cacheKey) {
    const cached = compressedStaticBodies.get(cacheKey);
    if (cached?.source.equals(buffer)) {
      return cached.compressed;
    }
  }

  const compressed = zlib.gzipSync(buffer);
  if (cacheKey) {
    compressedStaticBodies.set(cacheKey, { source: buffer, compressed });
  }
  return compressed;
}

function getCached(cache, key) {
  const entry = cache.get(key);
  if (!entry) {
    return undefined;
  }
  if (entry.expiresAt <= Date.now()) {
    deleteCached(cache, key);
    return undefined;
  }
  cache.delete(key);
  cache.set(key, entry);
  return entry.value;
}

function cacheValueBytes(value) {
  try {
    const serialized = JSON.stringify(value);
    return typeof serialized === "string" ? Buffer.byteLength(serialized) : 0;
  } catch {
    return maxApiCacheBytes + 1;
  }
}

function deleteCached(cache, key) {
  const entry = cache.get(key);
  if (!entry) return false;
  cache.delete(key);
  cacheByteCounts.set(cache, Math.max(0, (cacheByteCounts.get(cache) || 0) - (entry.bytes || 0)));
  return true;
}

function trimCache(cache, maxEntries, maxBytes) {
  let bytes = cacheByteCounts.get(cache) || 0;
  while (cache.size > maxEntries || bytes > maxBytes) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    const oldest = cache.get(oldestKey);
    cache.delete(oldestKey);
    bytes = Math.max(0, bytes - (oldest?.bytes || 0));
  }
  cacheByteCounts.set(cache, bytes);
}

function setCached(cache, key, value, ttlMs = apiCacheTtlMs, maxEntries = maxApiCacheEntries, maxBytes = maxApiCacheBytes) {
  deleteCached(cache, key);
  const entry = {
    value,
    expiresAt: Date.now() + ttlMs,
    bytes: 0,
  };
  cache.set(key, entry);

  if (value && typeof value.then === "function") {
    Promise.resolve(value).then((resolvedValue) => {
      if (cache.get(key) !== entry) return;
      entry.bytes = cacheValueBytes(resolvedValue);
      cacheByteCounts.set(cache, (cacheByteCounts.get(cache) || 0) + entry.bytes);
      trimCache(cache, maxEntries, maxBytes);
    }, () => undefined);
  } else {
    entry.bytes = cacheValueBytes(value);
    cacheByteCounts.set(cache, (cacheByteCounts.get(cache) || 0) + entry.bytes);
  }
  trimCache(cache, maxEntries, maxBytes);
}

function cachedRequest(cache, key, load, ttlMs, maxEntries) {
  const cached = getCached(cache, key);
  if (cached) return cached;
  const pending = Promise.resolve().then(load).catch((error) => {
    if (cache.get(key)?.value === pending) deleteCached(cache, key);
    throw error;
  });
  setCached(cache, key, pending, ttlMs, maxEntries);
  return pending;
}

function serveRebaseEnzymes(request, response) {
  try {
    // A read (including the first one after startup) never contacts REBASE.
    if (!enzymeCache) enzymeCache = loadCachedEnzymes();
    if (!enzymeCache?.length) {
      sendJson(request, response, 503, { error: "REBASE kataloğu kullanılamıyor" });
      return;
    }

    sendJson(request, response, 200, {
      source: enzymeCacheSource,
      refreshedAt: enzymeCacheSavedAt,
      count: enzymeCache.length,
      sha256: enzymeCacheSha256,
      schemaVersion: REBASE_CATALOG_SCHEMA,
      cleavageSource: enzymeCacheCleavageSource,
      pinned: rebasePinned,
      enzymes: enzymeCache,
    }, rebasePinned ? "no-store" : "public, max-age=300");
  } catch (error) {
    sendApiError(request, response, 502, error, "REBASE catalog", "REBASE kataloğu şu anda alınamıyor.");
  }
}

async function refreshEnzymeCatalog() {
  if (enzymeRefreshPromise) return enzymeRefreshPromise;

  const cachedEnzymes = enzymeCache?.length ? enzymeCache : loadCachedEnzymes();
  const now = Date.now();
  if (lastEnzymeRefreshAttemptAt && now - lastEnzymeRefreshAttemptAt < rebaseRefreshCooldownMs) {
    return {
      updated: false,
      reason: "cooldown",
      retryAfterSeconds: Math.max(1, Math.ceil((lastEnzymeRefreshAttemptAt + rebaseRefreshCooldownMs - now) / 1000)),
      enzymes: cachedEnzymes || [],
      refreshedAt: lastEnzymeRefreshSuccessAt ? new Date(lastEnzymeRefreshSuccessAt).toISOString() : enzymeCacheSavedAt,
    };
  }

  lastEnzymeRefreshAttemptAt = now;
  enzymeRefreshPromise = fetchAndCacheEnzymes()
    .then(({ enzymes, savedAt, cleavageSource }) => {
      enzymeCache = enzymes;
      enzymeCacheSource = "REBASE HTTPS cache";
      enzymeCacheSavedAt = savedAt;
      enzymeCacheSha256 = hashEnzymeCatalog(enzymes);
      enzymeCacheCleavageSource = cleavageSource;
      lastEnzymeRefreshSuccessAt = Date.now();
      return { updated: true, reason: "updated", enzymes, refreshedAt: enzymeCacheSavedAt };
    })
    .catch((error) => {
      logServerError("Secure REBASE refresh", error);
      return {
        updated: false,
        reason: "unavailable",
        enzymes: enzymeCache?.length ? enzymeCache : cachedEnzymes || [],
        refreshedAt: enzymeCacheSavedAt,
      };
    })
    .finally(() => {
      enzymeRefreshPromise = null;
    });

  return enzymeRefreshPromise;
}

async function serveRebaseRefresh(request, response) {
  if (rebasePinned) {
    sendJson(request, response, 409, { updated: false, code: "REBASE_PINNED" });
    return;
  }
  const refresh = await refreshEnzymeCatalog();
  if (refresh.reason === "cooldown") {
    sendJson(request, response, 429, {
      updated: false,
      reason: "cooldown",
      code: "REBASE_COOLDOWN",
      retryAfterSeconds: refresh.retryAfterSeconds,
      refreshedAt: refresh.refreshedAt,
    }, "no-store", { "Retry-After": String(refresh.retryAfterSeconds) });
    return;
  }
  if (!enzymeCache?.length && refresh.enzymes?.length) {
    enzymeCache = refresh.enzymes;
  }
  sendJson(request, response, refresh.updated ? 200 : 503, {
    source: refresh.updated ? "REBASE HTTPS refresh" : enzymeCacheSource,
    updated: refresh.updated,
    reason: refresh.reason,
    refreshedAt: refresh.refreshedAt || enzymeCacheSavedAt,
    count: enzymeCache?.length || refresh.enzymes?.length || 0,
    sha256: enzymeCacheSha256,
    schemaVersion: REBASE_CATALOG_SCHEMA,
    cleavageSource: enzymeCacheCleavageSource,
    pinned: false,
    enzymes: enzymeCache || refresh.enzymes || [],
  });
}

async function serveAppUpdateCheck(request, response) {
  try {
    const currentVersion = readAppVersion();
    const manifestUrl = desktopPlatform && desktopPlatform !== "win32" ? "" : readUpdateManifestUrl();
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
    if (!isTrustedManifestUrl(manifestUrl)) {
      response.writeHead(400, {
        ...securityHeaders,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      response.end(JSON.stringify({
        configured: true,
        currentVersion,
        updateAvailable: false,
        error: "Update manifest must be a raw HTTPS file from the TrakCut GitHub repository",
      }));
      return;
    }

    const manifest = JSON.parse(await fetchText(manifestUrl));
    const versionCandidate = String(manifest.version || manifest.latestVersion || "");
    const latestVersion = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(versionCandidate) ? versionCandidate : "";
    const requestedDownloadUrl = manifest.downloadUrl || "";
    const requestedReleaseUrl = manifest.releaseUrl || "";
    const sha256 = String(manifest.sha256 || "").trim().toLowerCase();
    const trustedDownloadUrl = latestVersion &&
      isTrustedReleaseAssetUrl(requestedDownloadUrl, latestVersion) &&
      /^[a-f0-9]{64}$/.test(sha256)
      ? requestedDownloadUrl
      : "";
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
      downloadUrl: trustedDownloadUrl,
      sha256: trustedDownloadUrl ? sha256 : "",
      releaseUrl: latestVersion && isTrustedReleasePageUrl(requestedReleaseUrl, latestVersion) ? requestedReleaseUrl : "",
      notes: typeof manifest.notes === "string" ? manifest.notes.slice(0, 2000) : "",
    }));
  } catch (error) {
    sendApiError(request, response, 502, error, "App update check", "Güncelleme denetimi şu anda tamamlanamadı.", {
      currentVersion: readAppVersion(),
    });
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

function parseTrustedUpdateUrl(value) {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.port || parsed.search || parsed.hash) {
      return null;
    }

    const segments = decodeURIComponent(parsed.pathname).split("/");
    if (segments[1]?.toLowerCase() !== trustedUpdateOwner.toLowerCase() ||
        segments[2]?.toLowerCase() !== trustedUpdateRepository.toLowerCase() ||
        segments.some((segment) => segment === "." || segment === ".." || segment.includes("\\"))) {
      return null;
    }
    return { parsed, segments };
  } catch {
    return null;
  }
}

function isTrustedManifestUrl(value) {
  const updateUrl = parseTrustedUpdateUrl(value);
  return Boolean(updateUrl &&
    updateUrl.parsed.hostname === "raw.githubusercontent.com" &&
    updateUrl.segments.length === 5 &&
    updateUrl.segments[3] === "main" &&
    updateUrl.segments[4] === "latest.json");
}

function isTrustedReleaseAssetUrl(value, version) {
  const updateUrl = parseTrustedUpdateUrl(value);
  const pathVersion = updateUrl?.segments[5]?.match(/^v(\d{1,4}\.\d{1,4}\.\d{1,4})$/)?.[1];
  const expectedVersion = version == null ? pathVersion : String(version);
  return Boolean(pathVersion && pathVersion === expectedVersion && updateUrl &&
    updateUrl.parsed.hostname === "github.com" &&
    updateUrl.segments.length === 7 &&
    updateUrl.segments[3] === "releases" &&
    updateUrl.segments[4] === "download" &&
    updateUrl.segments[5] === `v${pathVersion}` &&
    updateUrl.segments[6] === `TrakCut-Setup-${pathVersion}.exe`);
}

function isTrustedReleasePageUrl(value, version) {
  const updateUrl = parseTrustedUpdateUrl(value);
  const pathVersion = updateUrl?.segments[5]?.match(/^v(\d{1,4}\.\d{1,4}\.\d{1,4})$/)?.[1];
  const expectedVersion = version == null ? pathVersion : String(version);
  return Boolean(pathVersion && pathVersion === expectedVersion && updateUrl &&
    updateUrl.parsed.hostname === "github.com" &&
    updateUrl.segments.length === 6 &&
    updateUrl.segments[3] === "releases" &&
    updateUrl.segments[4] === "tag" &&
    updateUrl.segments[5] === `v${pathVersion}`);
}

function isTrustedUpdateUrl(value) {
  return isTrustedManifestUrl(value) || isTrustedReleaseAssetUrl(value) || isTrustedReleasePageUrl(value);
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

function rebaseSourceUrls() {
  let baseUrl;
  try {
    baseUrl = new URL(rebaseBaseUrl);
  } catch {
    throw new Error("TRAKCUT_REBASE_BASE_URL geçerli bir URL değil");
  }
  if (baseUrl.protocol !== "https:" || baseUrl.username || baseUrl.password || baseUrl.search || baseUrl.hash) {
    throw new Error("REBASE veri kaynağı yalnızca kimlik bilgisi içermeyen HTTPS adresi olabilir");
  }
  if (!baseUrl.pathname.endsWith("/")) baseUrl.pathname += "/";
  return ["emboss_e.txt", "type2.txt", "emboss_s.txt"].map((file) => new URL(file, baseUrl).toString());
}

async function fetchAndCacheEnzymes() {
  const [rebaseUrl, rebaseType2Url, rebaseSuppliersUrl] = rebaseSourceUrls();
  const [enzymeText, type2Text, supplierText] = await Promise.all([
    fetchText(rebaseUrl),
    fetchText(rebaseType2Url),
    fetchText(rebaseSuppliersUrl),
  ]);
  const commercialByName = parseType2CommercialAvailability(type2Text);
  const suppliersByCode = parseSupplierCodes(supplierText);
  const parsed = parseEmbossEnzymes(enzymeText, commercialByName, suppliersByCode);
  if (!parsed.length) throw new Error("REBASE boş bir katalog döndürdü");
  const savedAt = new Date().toISOString();
  const release = /^#\s*REBASE version\s+(\d+)/m.exec(enzymeText)?.[1] || "";
  const cleavageSource = { sourceUrl: rebaseUrl, release, retrievedAt: savedAt,
    sha256: createHash("sha256").update(enzymeText).digest("hex") };
  saveCachedEnzymes(parsed, rebaseUrl, savedAt, cleavageSource);
  return { enzymes: parsed, savedAt, cleavageSource };
}

function hashEnzymeCatalog(enzymes) {
  return createHash("sha256").update(JSON.stringify(enzymes)).digest("hex");
}

function validEnzymeCoordinates(enzyme) {
  if (enzyme?.cleavageAvailable === false) return Array.isArray(enzyme.cutPairs) && !enzyme.cutPairs.length;
  return [2, 4].includes(enzyme?.cuts) && Array.isArray(enzyme.cutPairs) &&
    enzyme.cutPairs.length === enzyme.cuts / 2 && enzyme.cutPairs.every((pair) =>
      Array.isArray(pair) && pair.length === 2 && pair.every((cut) => Number.isSafeInteger(cut) && cut !== 0)) &&
    enzyme.cutPairs[0][0] === enzyme.cut;
}

function loadCachedEnzymes() {
  const catalogPaths = rebasePinned ? [bundledEnzymeCachePath] : [runtimeEnzymeCachePath, bundledEnzymeCachePath];
  for (const filePath of catalogPaths) {
    try {
      if (!fs.existsSync(filePath)) {
        continue;
      }
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
      const isRuntimeCache = path.resolve(filePath) === path.resolve(runtimeEnzymeCachePath);
      if (isRuntimeCache && (parsed.transport !== "https" || !isHttpsUrl(parsed.sourceUrl))) {
        continue;
      }
      const enzymes = Array.isArray(parsed) ? parsed : parsed?.enzymes;
      if (parsed?.schemaVersion === REBASE_CATALOG_SCHEMA && Array.isArray(enzymes) && enzymes.length &&
          enzymes.every(validEnzymeCoordinates)) {
        enzymeCacheSource = isRuntimeCache ? "REBASE HTTPS cache" : "REBASE bundled snapshot";
        enzymeCacheSavedAt = parsed.savedAt || null;
        enzymeCacheSha256 = hashEnzymeCatalog(enzymes);
        enzymeCacheCleavageSource = parsed.cleavageSource || null;
        return enzymes;
      }
    } catch {
      // Ignore stale or partial cache files and fall back to the next source.
    }
  }
  return null;
}

function saveCachedEnzymes(enzymes, sourceUrl, savedAt, cleavageSource) {
  try {
    fs.mkdirSync(runtimeCacheDir, { recursive: true });
    fs.writeFileSync(
      runtimeEnzymeCachePath,
      JSON.stringify({
        savedAt,
        source: "REBASE",
        transport: "https",
        sourceUrl,
        schemaVersion: REBASE_CATALOG_SCHEMA,
        cleavageSource,
        count: enzymes.length,
        enzymes,
      }),
    );
  } catch {
    // Cache writing is optional; a failed write should not block analysis.
  }
}

async function serveNcbiRefsnp(request, response) {
  try {
    const rsNumber = request.url.split("/").pop()?.replace(/^rs/i, "");
    if (!/^\d{1,12}$/.test(rsNumber || "")) {
      response.writeHead(400, { ...securityHeaders, "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "Invalid rsID" }));
      return;
    }

    let alleleModel;
    try {
      alleleModel = await getLiveNcbiAlleleModel(rsNumber);
    } catch (error) {
      if (error?.code === "VARIANT_NOT_FOUND" || refSnpRecordError(error?.code)) throw error;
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
    sendUpstreamApiError(request, response, error, "NCBI RefSNP lookup", "NCBI verisi şu anda alınamıyor. Lütfen tekrar deneyin.");
  }
}

function getLiveNcbiAlleleModel(rsNumber) {
  return cachedRequest(ncbiCache, rsNumber, () => fetchNcbiAlleleModel(rsNumber), variantCacheTtlMs);
}

function getNcbiRefsnpJson(rsNumber) {
  return cachedRequest(ncbiRawCache, rsNumber, async () => {
    const record = JSON.parse(await fetchText(`${ncbiRefsnpBaseUrl}${rsNumber}`));
    const returnedId = record?.refsnp_id;
    if ((typeof returnedId !== "string" && !Number.isSafeInteger(returnedId)) || String(returnedId) !== rsNumber) {
      throw new Error("NCBI RefSNP response does not match the requested identifier");
    }
    return { ...record, trakcutRetrievedAtUtc: new Date().toISOString() };
  }, ncbiRawCacheTtlMs, maxNcbiRawCacheEntries);
}

async function resolveNcbiRefsnp(rsNumber) {
  let current = rsNumber.replace(/^0+(?=\d)/, "");
  const visited = new Set();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(createUpstreamError("NCBI RefSNP resolution timed out", "UPSTREAM_TIMEOUT")), remoteTimeoutMs);
    timer.unref();
  });
  try {
    while (visited.size < maxRefSnpLookups && !visited.has(current)) {
      const record = await Promise.race([getNcbiRefsnpJson(current), timeout]).catch((error) => {
        if (visited.size && error?.code === "VARIANT_NOT_FOUND") {
          throw new Error("NCBI RefSNP merge target was not found");
        }
        throw error;
      });
      if (record.unsupported_snapshot_data) {
        throw createUpstreamError("NCBI RefSNP has no current support", "DBSNP_UNSUPPORTED");
      }
      if (record.withdrawn_snapshot_data) {
        throw createUpstreamError("NCBI RefSNP was withdrawn", "DBSNP_WITHDRAWN");
      }
      if (!record.merged_snapshot_data) return record;

      const targets = record.merged_snapshot_data.merged_into;
      if (!Array.isArray(targets) || !targets.length || targets.some((id) =>
        (typeof id !== "string" && !Number.isSafeInteger(id)) || !/^[1-9]\d{0,11}$/.test(String(id))
      )) {
        throw new Error("NCBI RefSNP merge target is invalid");
      }
      const distinctTargets = new Set(targets.map(String));
      if (distinctTargets.size !== 1) {
        throw createUpstreamError("NCBI RefSNP merge has multiple targets", "DBSNP_MERGE_AMBIGUOUS");
      }
      visited.add(current);
      [current] = distinctTargets;
    }
    throw new Error("NCBI RefSNP merge chain contains a cycle or exceeds the lookup limit");
  } finally {
    clearTimeout(timer);
  }
}

function getNcbiPrimaryPlacement(rsNumber) {
  return cachedRequest(ncbiPlacementCache, rsNumber, async () => {
    const ncbi = parseNcbiAlleles(await resolveNcbiRefsnp(rsNumber));
    if (!/^NC_\d+\.\d+$/.test(String(ncbi.seqId || "")) ||
        !/^GRCh38(?:\.|$)/i.test(String(ncbi.assembly || "")) ||
        !ncbi.chromosome ||
        !Number.isSafeInteger(ncbi.position1) || ncbi.position1 < 1 ||
        !Number.isSafeInteger(ncbi.referenceSpan) || ncbi.referenceSpan < 0 || ncbi.referenceSpan > 10000) {
      throw new Error("NCBI GRCh38 chromosome placement is unavailable");
    }
    return ncbi;
  }, variantCacheTtlMs);
}

async function serveNcbiPlacement(request, response) {
  const match = /^\/api\/ncbi\/placement\/rs(\d{1,12})$/i.exec(request.url);
  if (!match) {
    sendJson(request, response, 400, { error: "Invalid rsID" });
    return;
  }
  try {
    sendJson(request, response, 200, await getNcbiPrimaryPlacement(match[1]), "no-store");
  } catch (error) {
    sendUpstreamApiError(request, response, error, "NCBI placement lookup", "NCBI konum verisi şu anda alınamıyor. Lütfen tekrar deneyin.");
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

    const model = await cachedRequest(ncbiSequenceCache, `${match[1]}:${flank}`,
      () => fetchNcbiSequence(match[1], flank), variantCacheTtlMs);
    sendJson(request, response, 200, model, "public, max-age=3600");
  } catch (error) {
    sendUpstreamApiError(request, response, error, "NCBI sequence lookup", "NCBI dizisi şu anda alınamıyor. Lütfen tekrar deneyin.");
  }
}

async function fetchNcbiSequence(rsNumber, flank) {
  // Only the primary placement is needed for the sequence fallback.
  const ncbi = await getNcbiPrimaryPlacement(rsNumber);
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
  }).toString();
  const fasta = await fetchText(efetchUrl.toString(), 20000);
  const fastaLines = fasta.trim().split(/\r?\n/);
  const seq = fastaLines[0]?.startsWith(">") ? fastaLines.slice(1).join("").toUpperCase() : "";
  const referenceSequence = String(ncbi.referenceSequence || "").toUpperCase();
  const referenceOffset = position1 - leftStart;
  if (!/^[ACGTN]+$/.test(seq) || seq.length !== rightEnd - leftStart + 1 ||
      (referenceSequence && seq.slice(referenceOffset, referenceOffset + referenceSpan) !== referenceSequence)) {
    throw new Error("NCBI reference sequence did not match the rsID placement");
  }

  return {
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
  };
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
  const chromosome = record.chromosome ? String(record.chromosome).toUpperCase() : null;
  const position1 = Number(record.position1);
  const seqId = grch38ChromosomeRefSeq(chromosome, record.build);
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
    assembly: record.build || "",
    flankLeft: record.flankLeft || "",
    flankRight: record.flankRight || "",
    gene: record.gene || "",
    geneCandidates: record.gene ? [record.gene] : [],
    refseqAccessions: seqId ? [seqId] : [],
    source: record.source || "TrakCut offline variant catalog",
  };
}

function grch38ChromosomeRefSeq(chromosome, assembly) {
  if (!/^GRCh38(?:\.p\d+)?$/i.test(String(assembly || ""))) return null;
  const key = String(chromosome || "").toUpperCase();
  const version = Object.hasOwn(grch38ChromosomeVersions, key) ? grch38ChromosomeVersions[key] : null;
  if (!version) return null;
  const number = key === "X" ? "23" : key === "Y" ? "24" : key;
  return `NC_${number.padStart(6, "0")}.${version}`;
}

async function fetchNcbiAlleleModel(rsNumber) {
  const json = await resolveNcbiRefsnp(rsNumber);
  const topmedFrequencies = parseNcbiTopmedGlobalFrequencies(json);
  let alleleModel;

  if (topmedFrequencies) {
    alleleModel = parseNcbiAlleles(json, "", topmedFrequencies);
  } else {
    const snpPageHtml = await fetchText(`${ncbiSnpPageBaseUrl}${json.refsnp_id}`).catch(() => "");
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
    sendApiError(request, response, 502, error, "PubMed lookup", "PubMed verisi şu anda alınamıyor.");
  }
}

const maxEnsemblRegionLength = 1_000_000;
const allowedEnsemblFeatures = new Set(["cds", "exon", "gene", "regulatory", "transcript"]);

function regionPathWithinLimit(remotePath, pattern) {
  const match = pattern.exec(remotePath);
  if (!match) return false;
  const start = Number(match[1]);
  const end = Number(match[2]);
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) &&
    start >= 1 && end >= start && end - start + 1 <= maxEnsemblRegionLength;
}

function isAllowedEnsemblRequest(remotePath, searchParams) {
  if (remotePath === "/info/data") return searchParams.size === 0;
  if (/^\/variation\/human\/rs\d{1,12}$/i.test(remotePath)) {
    if (searchParams.size === 0) return true;
    return searchParams.size === 1 &&
      searchParams.getAll("content-type").length === 1 &&
      searchParams.get("content-type") === "application/json";
  }

  if (regionPathWithinLimit(
    remotePath,
    /^\/sequence\/region\/human\/[A-Za-z0-9_.-]{1,32}:(\d+)\.\.(\d+):1$/,
  )) {
    return searchParams.size === 0;
  }

  if (regionPathWithinLimit(
    remotePath,
    /^\/overlap\/region\/human\/[A-Za-z0-9_.-]{1,32}:(\d+)-(\d+)$/,
  )) {
    const features = searchParams.getAll("feature");
    return searchParams.size === 1 && features.length === 1 && allowedEnsemblFeatures.has(features[0]);
  }

  return /^\/lookup\/id\/[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$/i.test(remotePath) && searchParams.size === 0;
}

function getEnsemblReleaseInfo() {
  const url = `${ensemblBaseUrl}/info/data`;
  return cachedRequest(ensemblCache, url, async () => {
    const data = JSON.parse(await fetchText(url, 5000));
    const releases = Array.isArray(data?.releases)
      ? [...new Set(data.releases.filter((version) => Number.isInteger(version) && version > 0 && version < 10000))]
      : [];
    if (!releases.length) throw new Error("Ensembl data release is unavailable");
    return { releases: releases.sort((a, b) => b - a), releaseReportedAtUtc: new Date().toISOString() };
  }, apiCacheTtlMs);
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
    if (!isAllowedEnsemblRequest(remotePath, parsed.searchParams)) {
      response.writeHead(403, { ...securityHeaders, "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "Unsupported Ensembl proxy path" }));
      return;
    }
    if (remotePath === "/info/data") {
      const { releases } = await getEnsemblReleaseInfo();
      sendJson(request, response, 200, { releases }, "public, max-age=300");
      return;
    }

    if (remotePath.startsWith("/variation/human/") && !parsed.searchParams.has("content-type")) {
      parsed.searchParams.set("content-type", "application/json");
    }
    const remoteUrl = `${ensemblBaseUrl}${remotePath}${parsed.search}`;
    const cache = remotePath.startsWith("/variation/") ? ensemblVariantCache
      : remotePath.startsWith("/sequence/") ? ensemblSequenceCache : ensemblCache;
    const stable = cache !== ensemblCache;
    const ttlMs = stable ? variantCacheTtlMs : apiCacheTtlMs;
    const payload = await cachedRequest(cache, remoteUrl, async () => {
      const data = JSON.parse(await fetchText(remoteUrl));
      const retrievedAtUtc = new Date().toISOString();
      if (remotePath.startsWith("/variation/") && !Array.isArray(data?.mappings) && typeof data?.name !== "string") {
        throw new Error("Ensembl variant response did not contain a variant");
      }
      if (remotePath.startsWith("/sequence/")) {
        const coordinates = /:(\d+)\.\.(\d+):1$/.exec(remotePath);
        const expectedLength = Number(coordinates[2]) - Number(coordinates[1]) + 1;
        if (typeof data?.seq !== "string" || data.seq.length !== expectedLength || !/^[ACGTRYSWKMBDHVN]+$/i.test(data.seq)) {
          throw new Error("Ensembl sequence did not match the requested region");
        }
      }
      if (!stable) return data;
      const releaseInfo = await getEnsemblReleaseInfo().catch(() => null);
      return { ...data, trakcutProvenance: { retrievedAtUtc, ...releaseInfo } };
    }, ttlMs);
    sendJson(request, response, 200, payload, stable ? "public, max-age=3600" : "public, max-age=300");
  } catch (error) {
    sendUpstreamApiError(request, response, error, "Ensembl proxy", "Ensembl verisi şu anda alınamıyor. Lütfen tekrar deneyin.");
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
    dbsnpLastUpdateBuildId: /^\d{1,9}$/.test(String(json.last_update_build_id ?? "")) ? String(json.last_update_build_id) : "",
    retrievedAtUtc: json.trakcutRetrievedAtUtc,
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
  const cohort = collectNcbiFrequencyCohorts(json)
    .filter((entry) => studyPattern.test(entry.study))
    .sort((a, b) => b.total - a.total || a.study.localeCompare(b.study))[0];
  return cohort ? frequencyModelFromCohort(cohort, sourceLabel) : null;
}

function collectNcbiFrequencyCohorts(json) {
  const cohorts = new Map();
  (json.primary_snapshot_data?.allele_annotations || []).forEach((annotation) => {
    (annotation.frequency || []).forEach((frequency) => {
      const study = String(frequency.study_name || frequency.study || "").trim();
      const version = frequency.study_version;
      const rowId = frequency.local_row_id;
      const allele = normalizeAlleleLabel(frequency.observation?.inserted_sequence);
      const count = Number(frequency.allele_count);
      const total = Number(frequency.total_count ?? frequency.total);
      if (!study || version == null || rowId == null || frequency.allele_count == null || !allele ||
          !Number.isSafeInteger(count) || count < 0 ||
          !Number.isSafeInteger(total) || total <= 0 || count > total) {
        return;
      }
      const key = JSON.stringify([study, version, rowId, total]);
      if (!cohorts.has(key)) {
        cohorts.set(key, { study, version, rowId, total, counts: new Map(), invalid: false });
      }
      const cohort = cohorts.get(key);
      if (cohort.counts.has(allele) && cohort.counts.get(allele) !== count) {
        cohort.invalid = true;
      }
      cohort.counts.set(allele, count);
    });
  });
  return [...cohorts.values()].filter((cohort) =>
    !cohort.invalid && cohort.counts.size > 0 &&
    [...cohort.counts.values()].reduce((sum, count) => sum + count, 0) <= cohort.total);
}

function frequencyModelFromCohort(cohort, sourceLabel = `NCBI ${cohort.study}`) {
  const values = {};
  cohort.counts.forEach((count, allele) => {
    values[allele] = { count, total: cohort.total, percent: (count / cohort.total) * 100 };
  });
  return {
    source: sourceLabel,
    studyVersion: cohort.version,
    total: cohort.total,
    basis: "allele_count",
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
          count: null,
          total: row.sampleSize,
          percent: entry.ratio * 100,
        };
      });
    });

  if (!Object.keys(values).length) {
    return null;
  }

  return {
    source: "NCBI ALFA Total Global",
    total: maxSampleSize,
    basis: "reported_ratio",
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
  const candidates = collectNcbiFrequencyCohorts(json)
    .map((cohort) => ({
      ...frequencyModelFromCohort(cohort),
      isTotal: isTotalFrequencySource(cohort.study),
      score: frequencySourceScore(cohort.study, cohort.total, cohort.counts.size),
    }))
    .sort((a, b) =>
      Number(b.isTotal) - Number(a.isTotal) ||
      b.total - a.total ||
      b.score - a.score ||
      a.source.localeCompare(b.source));

  return candidates[0] || null;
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

function tryAcquireRemoteRequest(clientKey) {
  if (activeRemoteRequests >= maxConcurrentRemoteRequests) {
    return false;
  }
  if (clientKey && (activeRemoteRequestsByClient.get(clientKey) || 0) >= maxConcurrentRemoteRequestsPerClient) {
    return false;
  }

  activeRemoteRequests += 1;
  if (clientKey) {
    activeRemoteRequestsByClient.set(clientKey, (activeRemoteRequestsByClient.get(clientKey) || 0) + 1);
  }
  return true;
}

function releaseRemoteRequest(clientKey) {
  activeRemoteRequests = Math.max(0, activeRemoteRequests - 1);
  if (!clientKey) return;
  const activeForClient = activeRemoteRequestsByClient.get(clientKey) || 0;
  if (activeForClient <= 1) {
    activeRemoteRequestsByClient.delete(clientKey);
  } else {
    activeRemoteRequestsByClient.set(clientKey, activeForClient - 1);
  }
}

async function fetchText(url, timeoutMs = remoteTimeoutMs) {
  let targetUrl;
  try {
    targetUrl = new URL(url);
  } catch {
    throw new Error("Uzak servis adresi geçersiz");
  }
  if (targetUrl.protocol !== "https:") {
    throw new Error("Uzak servis bağlantıları HTTPS kullanmalıdır");
  }
  if (targetUrl.hostname === ncbiEutilsHost) {
    targetUrl.searchParams.set("tool", "TrakCut");
    const ncbiEmail = readContactEmail(process.env.TRAKCUT_NCBI_EMAIL ?? defaultNcbiEmail);
    if (ncbiEmail) targetUrl.searchParams.set("email", ncbiEmail);
  }

  const deadline = Date.now() + timeoutMs;
  try {
    return await fetchTextAttempt(targetUrl, timeoutMs);
  } catch (error) {
    if (!remoteRetryHosts.has(targetUrl.hostname) || ![502, 503].includes(error?.upstreamStatus)) throw error;
    const retryAfter = String(error.retryAfter ?? "").trim();
    const requestedDelay = /^\d+$/.test(retryAfter)
      ? Number(retryAfter) * 1000
      : Math.max(0, Date.parse(retryAfter) - Date.now()) || 0;
    const delay = Math.max(250, requestedDelay);
    if (delay > maxRemoteRetryDelayMs || Date.now() + delay >= deadline) throw error;
    // Release the first request's slots before waiting. The second attempt
    // is subject to the same per-client/global limits and original deadline.
    await new Promise((resolve) => setTimeout(resolve, delay));
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw error;
    return fetchTextAttempt(targetUrl, remaining);
  }
}

function fetchTextAttempt(targetUrl, timeoutMs) {
  const clientKey = requestContext.getStore()?.rateLimitAddress || "";
  if (!tryAcquireRemoteRequest(clientKey)) {
    return Promise.reject(createUpstreamError("Uzak servis istek kapasitesine ulaşıldı", "UPSTREAM_CAPACITY"));
  }

  return new Promise((resolve, reject) => {
    let body = "";
    let receivedBytes = 0;
    let settled = false;
    let deadlineTimer;
    let launchTimer;

    const settle = (callback, value) => {
      if (settled) return false;
      settled = true;
      clearTimeout(deadlineTimer);
      clearTimeout(launchTimer);
      releaseRemoteRequest(clientKey);
      callback(value);
      return true;
    };

    const fail = (error, remoteResponse) => {
      if (settle(reject, error)) remoteResponse?.destroy();
    };

    const requestOptions = {
      headers: {
        Accept: targetUrl.hostname === new URL(ensemblBaseUrl).hostname ? "application/json" : "*/*",
        "User-Agent": `TrakCut/${readAppVersion()}`,
      },
    };
    if (targetUrl.hostname === "rebase.neb.com" && (!targetUrl.port || targetUrl.port === "443")) {
      // NEB currently omits this intermediate; pin the verified issuer only for this host.
      // The peer certificate, hostname, validity period, and TLS signature are still checked.
      requestOptions.agent = rebaseHttpsAgent;
    }

    let remoteRequest;
    const timeOut = () => {
      if (settle(reject, createUpstreamError("Uzak servis zaman aşımına uğradı", "UPSTREAM_TIMEOUT"))) {
        remoteRequest?.destroy();
      }
    };
    const readResponse = (remoteResponse) => {
      remoteResponse.on("error", (error) => fail(error, remoteResponse));
      const status = remoteResponse.statusCode;
      if (status < 200 || status >= 300) {
        const needsErrorBody = status === 400 && targetUrl.hostname === "rest.ensembl.org" &&
          /^\/variation\/human\/rs\d{1,12}$/i.test(targetUrl.pathname);
        if (!needsErrorBody) {
          fail(createUpstreamHttpError(targetUrl, status, "", remoteResponse.headers?.["retry-after"]), remoteResponse);
          return;
        }
        let errorBody = "";
        let errorBytes = 0;
        remoteResponse.setEncoding("utf8");
        remoteResponse.on("data", (chunk) => {
          errorBytes += Buffer.byteLength(chunk, "utf8");
          if (errorBytes <= 8192) errorBody += chunk;
          else {
            // Only the exact, bounded Ensembl 400 body can prove absence.
            fail(createUpstreamHttpError(targetUrl, status), remoteResponse);
          }
        });
        remoteResponse.on("end", () => fail(createUpstreamHttpError(targetUrl, status, errorBody)));
        return;
      }
      remoteResponse.setEncoding("utf8");
      remoteResponse.on("data", (chunk) => {
        receivedBytes += Buffer.byteLength(chunk, "utf8");
        if (receivedBytes > maxRemoteBytes) {
          fail(new Error("Uzak servis yanıtı çok büyük"), remoteResponse);
          return;
        }
        body += chunk;
      });
      remoteResponse.on("end", () => settle(resolve, body));
    };
    const launch = () => {
      if (settled) return;
      if (targetUrl.hostname === ncbiEutilsHost) {
        const now = performance.now();
        const wait = Math.ceil(nextNcbiEutilsAt - now);
        if (wait > 0) {
          // Queue only while holding a bounded upstream slot. Recheck on
          // wake to avoid a burst if timers fire late together.
          launchTimer = setTimeout(launch, wait);
          return;
        }
        nextNcbiEutilsAt = now + ncbiEutilsSpacingMs;
      }
      try {
        remoteRequest = https.get(targetUrl.href, requestOptions, readResponse)
          .on("error", (error) => fail(error));
        remoteRequest.setTimeout(timeoutMs, timeOut);
      } catch (error) {
        fail(error);
      }
    };
    deadlineTimer = setTimeout(timeOut, timeoutMs);
    deadlineTimer.unref?.();
    launch();
  });
}

function parseEmbossEnzymes(text, commercialByName, suppliersByCode) {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => line.split(/\s+/))
    .filter((columns) => columns.length >= 9)
    .map(([name, motif, , ncuts, , c1, c2, c3, c4]) => {
      const supplierCodes = commercialByName.get(name) || [];
      const suppliers = supplierCodes.map((code) => suppliersByCode.get(code) || code);
      const cuts = Number(ncuts);
      const cutPairs = [[Number(c1), Number(c2)]];
      if (cuts === 4) cutPairs.push([Number(c3), Number(c4)]);
      return {
        name,
        motif: motif.toUpperCase(),
        cut: Number(c1),
        cuts,
        cutPairs,
        cleavageAvailable: true,
        set: "rebase",
        supplierCodes,
        suppliers,
        commercial: supplierCodes.length > 0,
        priority: commercialPriority(supplierCodes),
      };
    })
    .filter((enzyme) => validEnzymeCoordinates(enzyme) && /^[ACGTRYSWKMBDHVN]+$/.test(enzyme.motif));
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

  desktopPlatform = options.desktopPlatform || "";
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.off("error", onError);
      const address = server.address();
      const activePort = typeof address === "object" && address ? address.port : port;
      // Preserve the existing startup output unless the new configuration is opted in.
      if (proxyConfigurationProvided) {
        console.log(`[TrakCut] Public hosts: ${[...publicHosts].join(", ")}; loopback proxy trust: ${trustLoopbackProxy ? "on" : "off"}.`);
      }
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
  clientAddress,
  normalizeRateLimitAddress,
  isAllowedHostHeader,
  requestOrigin,
  tryAcquireRemoteRequest,
  releaseRemoteRequest,
  getCached,
  getCompressedStaticBody,
  sendApiError,
  setCached,
  parseEmbossEnzymes,
  parseType2CommercialAvailability,
  parseSupplierCodes,
  parseNcbiTopmedGlobalFrequencies,
  parseNcbiGlobalFrequencies,
  grch38ChromosomeRefSeq,
  fetchText,
  isTrustedUpdateUrl,
  isTrustedManifestUrl,
  isTrustedReleaseAssetUrl,
  isTrustedReleasePageUrl,
  isAllowedEnsemblRequest,
};
