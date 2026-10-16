<p align="center">
  <img src="./trackcut-logo.png" width="420" alt="TrakCut logo">
</p>

<h1 align="center">TrakCut</h1>

<p align="center">
  <strong>Silent Mutation Scanning & SNP-RFLP</strong><br>
  Allele-specific restriction enzyme selection, indel-aware digest simulation, and mismatch cut-site design.
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.2.13-0f766e">
  <img alt="Node" src="https://img.shields.io/badge/node-%3E%3D24-2563eb">
  <img alt="Electron" src="https://img.shields.io/badge/desktop-Electron-7c3aed">
  <img alt="Publisher" src="https://img.shields.io/badge/publisher-Y%C4%B1ld%C4%B1zLab-f97316">
</p>

## What TrakCut Does

TrakCut is a PCR-RFLP design platform for SNP and indel analysis. It accepts an rsID (`rs243865`), the numeric part alone (`243865`, automatically converted to `rs243865` when analyzed), or a custom allele notation such as:

```text
ACCCCGGGGTCCCTTCGAGCCCAGC[C/G]TCGGGGCGAGCCAAGGGGTGTCCTT
AACTTTGGACCTCAGCCACAACC[AACT/DEL]GACCACTGTCCCTGAGAGATTATCCAACTGTTCCAGAAGCCTCAAGAATCTGATTC
```

The application prioritizes:

1. Natural allele-discriminating restriction sites.
2. Indel-aware natural digestion, including inserted and deleted alleles.
3. Commercial 1-base mismatch designs.
4. Commercial 2-base mismatch designs when the user enables deeper scanning.
5. Virtual gel fragment profiles for the selected enzyme/allele design.

Restriction motifs are checked on both DNA strands, which is important because not every restriction enzyme recognition pattern is palindromic.

## Highlights

- rsID lookup with NCBI/Ensembl-backed context.
- Reference and alternate allele handling, including rare multi-allelic cases.
- SNP, insertion, deletion, and mixed indel notation support.
- Commercial enzyme prioritization and isoschizomer grouping.
- Extra cut warning inside the analyzed local sequence.
- Turkish and English interface support.
- New or failed queries clear previous results; missing variants and temporary provider outages have distinct messages.
- Region annotations and enzyme warnings are translated when switching language; Turkish frequencies use local percent notation.
- Responsive language controls and labeled mobile result cards keep details accessible on smaller screens.
- Self-hosted Roboto/Roboto Mono fonts (including Turkish glyphs), a lightweight WebP logo, and a local sharing preview; no external font requests.
- A transparent featured computational candidate and matching single-enzyme gel profiles with a product-scaled ladder, separated labels, and PNG export.
- Accessible error/retry states, real analysis stages, loading skeletons, reduced-motion support, and print layouts.
- Desktop build with YıldızLab publisher metadata and TrakCut desktop icon.
- Render-ready Node.js web deployment.

## Local Web Run

The featured candidate is a computational sorting aid, not an experimentally validated recommendation. Gel bands describe digestion of the supplied local sequence window, not a validated PCR amplicon. Migration and glow are schematic: gel resolution and small-fragment visibility are not modeled. All allele lanes use the same selected enzyme and mismatch design. Equal-sized fragments co-migrate and are marked with a multiplicity label in the exported PNG.

Roboto and Roboto Mono are distributed under their separate SIL Open Font License files in `assets/fonts/`. Sources, subsets and file hashes are recorded in `assets/fonts/manifest.json`. The logo and software copyright remain separate from these third-party font licenses.

Use Node.js 24 LTS or newer.

```bash
npm install
npm start
```

Open:

```text
http://127.0.0.1:4173/index.html
```

## Desktop Build

```bash
npm install
npm run dist
```

Windows packaging is configured to fail rather than emit an unsigned installer. Keep the `.pfx` outside the repository, then provide `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` as environment variables before running the build. Do not commit the certificate or its password. The installer is signed only when a valid code-signing certificate is available. Azure Trusted Signing also requires an Azure signing account/profile and its authentication secrets; those account-specific values must be configured separately and must not be committed.

GitHub Actions runs `npm test` for each push and pull request. Dependabot checks npm dependencies and GitHub Actions weekly.

The Windows installer is written to:

```text
release/TrakCut-Setup-0.2.13.exe
```

## GitHub + Render Deployment

Upload the contents of the web package to the root of a GitHub repository:

```text
index.html
app.js
styles.css
server.js
package.json
render.yaml
assets/
.github/
```

Then create a Render Web Service from that repository.

Recommended Render settings:

```text
Environment: Node 24 (LTS)
Build command: npm ci --omit=dev
Start command: npm start
```

Render configures `CF-Connecting-IP` for API throttling. The server accepts it only when a valid Cloudflare `CF-Ray` marker is also present; otherwise it falls back to the socket address. Render routes public web-service traffic through Cloudflare. Do not set this variable on a host that does not guarantee those edge headers. IPv6 limits are grouped by /64, and upstream requests are limited both globally and per client. Remote responses are capped at 8 MiB, cache memory is bounded, and Ensembl proxy queries are limited to human paths and regions of at most one million bases. Static gzip bodies are cached after first compression.

The HTTP server accepts only `127.0.0.1:<listening-port>`, `localhost:<listening-port>`, and `trakcut.onrender.com` Host values. API failures return generic messages; diagnostic details are written to the server log.

Malformed, nested-encoded, dot-segment, backslash, and control-character paths are rejected before routing or filesystem access. Static files are checked against their resolved filesystem paths, and assets must remain inside the assets directory. File-read failures are caught. Incomplete headers time out after 10 seconds, incomplete requests after 15 seconds, and idle keep-alive connections after 5 seconds; these incoming-request limits do not shorten upstream data-fetch timeouts.

If Render keeps showing an older build, use:

```text
Manual Deploy > Clear build cache & deploy
```

## Windows Pilot (24/7 Local Test)

For a separate, always-on Windows PC, use the packaged web service rather than keeping the Electron desktop window open. See [pilot installation and update instructions](deploy/windows-pilot/README.md). The installer starts the local server at Windows startup and records health and upstream data-source checks. It listens on `127.0.0.1` by default; publishing it through a university domain additionally requires an IT-managed reverse proxy, HTTPS, and access policy.

## Updating REBASE Enzyme Data

In the interface, use the refresh icon beside the enzyme set selector. TrakCut only contacts REBASE over HTTPS; if a verified connection is unavailable, it keeps using the bundled enzyme snapshot. The legacy browser and server caches from earlier HTTP-based versions are intentionally ignored. Refresh attempts are shared and limited to one per ten minutes.

## Desktop Update Manifest

The desktop app can check a GitHub-hosted manifest from `About > Check for updates`.

1. Create a GitHub Release such as `v0.2.13`.
2. Upload the signed `release/TrakCut-Setup-0.2.13.exe` to that release.
3. Copy `latest.example.json` to `latest.json`.
4. Keep the manifest at `main/latest.json` in the `yildizmustafa58/TrakCut` repository. Its download and release page must both point to the matching `v0.2.13` release and `TrakCut-Setup-0.2.13.exe` installer; the checker rejects mismatched versions and filenames.
5. Calculate the installer checksum and place its 64-character SHA-256 hex value in `sha256`:

```powershell
Get-FileHash .\release\TrakCut-Setup-0.2.13.exe -Algorithm SHA256
```

6. Put the raw GitHub URL of `latest.json` into `package.json` under:

```json
"build.extraMetadata.trakcut.updateManifestUrl"
```

7. Rebuild the desktop installer once.

The checker only accepts the exact TrakCut repository and only exposes a download when the manifest has a valid SHA-256 value. It shows that checksum beside the download link; verify the downloaded installer with `Get-FileHash` before running it. The checksum is useful for detecting an asset mismatch, but it is not a detached publisher signature because it comes from the same manifest. For cryptographic publisher identity, sign the Windows installer with a valid code-signing certificate and verify the signature; without one, Windows may show "Unknown publisher". A private GitHub manifest cannot be fetched by this public server without credentials, so do not put a token in the app or URL—use a deliberately public release manifest or keep update checking disabled.

## Attribution and Release Records

The original TrakCut code carries the existing Mustafa Yildiz attribution and the rights-reservation notice in `LICENSE`. Third-party software and scientific data retain their own terms. JavaScript delivered to a browser remains readable; copyright headers are attribution, not a technical method of hiding client code.

Run `npm run provenance` to create a uniquely named JSON record under `release/`. It includes the version, Git commit, dirty-worktree flag, UTC creation time, and SHA-256 hashes of shipped source/data files. If the matching versioned installer exists, its digest is included. A successful `npm run dist` also creates this record automatically. The script does not change scientific inputs, results, or ranking.

For optional HMAC authentication, set `TRAKCUT_PROVENANCE_HMAC_KEY` to the base64 encoding of at least 32 cryptographically random bytes from your secret store. Keep this key outside the repository and application. Verify a saved record with:

```text
npm run provenance -- --verify "release/TrakCut-Provenance-0.2.13-<record-id>.json"
```

The HMAC authenticates the recorded JSON to a holder of the same secret; it is not a public-key signature, an independent timestamp, or proof of authorship. The recorded UTC time is supplied by the build computer. Independent timestamping, DOI publication, signed Git commits, and formal registration are separate actions and are not performed by this script. Institutional or contractual rights must be established separately; the [official Turkish copyright office guidance](https://telifhaklari.ktb.gov.tr/TR-332392/istege-bagli-kayit-tescil-islemi-nedir.html) describes optional registration as a declarative record, not a grant of rights.

## Contact

Mustafa Yildiz  
YıldızLab  
Trakya University, Faculty of Medicine, Department of Biophysics  
22030 AD Merkez/Edirne, Turkiye  
myildiz@live.com
