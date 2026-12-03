<p align="center">
  <img src="./assets/favicon.svg" width="72" alt="TrakCut DNA mark">
</p>

<h1 align="center">TrakCut</h1>

<p align="center">
  <strong>Restriction-site screening for SNP and indel PCR-RFLP</strong><br>
  Allele-specific restriction sites, simulated base changes and sequence-window fragment profiles.
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.3.5-0f766e">
  <img alt="Node" src="https://img.shields.io/badge/node-%3E%3D24-2563eb">
  <img alt="Electron" src="https://img.shields.io/badge/desktop-Electron-7c3aed">
  <img alt="Publisher" src="https://img.shields.io/badge/publisher-Y%C4%B1ld%C4%B1zLab-f97316">
</p>

## What TrakCut Does

TrakCut screens SNPs and indels for restriction sites. It does not design PCR primers or scan for silent mutations. It accepts an rsID (`rs243865`), the numeric part alone (`243865`, automatically converted to `rs243865` when analyzed), or a custom allele notation such as:

```text
ACCCCGGGGTCCCTTCGAGCCCAGC[C/G]TCGGGGCGAGCCAAGGGGTGTCCTT
AACTTTGGACCTCAGCCACAACC[AACT/DEL]GACCACTGTCCCTGAGAGATTATCCAACTGTTCCAGAAGCCTCAAGAATCTGATTC
```

The application prioritizes:

1. Natural allele-discriminating restriction sites.
2. Indel-aware natural digestion, including inserted and deleted alleles.
3. Commercial candidates for simulated 1-base changes.
4. Commercial candidates for simulated 2-base changes when deeper scanning is enabled.
5. Virtual gel fragment profiles for the selected enzyme/allele design.

Restriction motifs are checked on both DNA strands, which is important because not every restriction enzyme recognition pattern is palindromic.

## Highlights

- rsID lookup with NCBI/Ensembl-backed context.
- Reference and alternate allele handling, including rare multi-allelic cases.
- SNP, insertion, deletion, and mixed indel notation support.
- Commercial catalog candidates by default, with isoschizomer grouping and an opt-in exploratory list.
- Extra cut warning inside the analyzed local sequence.
- Turkish and English interface support.
- New or failed queries clear previous results; missing variants and temporary provider outages have distinct messages.
- Region annotations and enzyme warnings are translated when switching language; Turkish frequencies use local percent notation.
- Compact mobile results with on-demand details, large touch targets, and scroll-to-results after a submitted analysis.
- Self-hosted Roboto/Roboto Mono fonts, a local DNA mark and social preview, and a system-preference dark theme.
- Candidate CSV, rsID-only share links, a sequential batch of up to 10 unique rsIDs, and catalog/version information in the footer.
- A transparent featured computational candidate and matching single-enzyme gel profiles with a product-scaled ladder, separated labels, and PNG export.
- Accessible error/retry states, real analysis stages, loading skeletons, reduced-motion support, and print layouts.
- Desktop build with YıldızLab publisher metadata and TrakCut desktop icon.
- Render-ready Node.js web deployment.

## Local Web Run

The featured candidate is a computational sorting aid, not an experimentally validated recommendation. Gel bands describe digestion of the supplied local sequence window, not a validated PCR amplicon. Migration and glow are schematic: gel resolution and small-fragment visibility are not modeled. All allele lanes use the same selected enzyme and mismatch design. Equal-sized fragments co-migrate and are marked with a multiplicity label in the exported PNG.

REBASE/EMBOSS coordinates describe cuts on both strands. For a reverse-oriented recognition site, strand coordinates are swapped and reflected; enzymes with four cuts contribute both cut pairs. Fragment lengths are measured along the displayed top strand. At staggered ends the number of paired base pairs can differ from that strand's nucleotide length, and the simulated band is not an experimental sizing prediction. A break is included only when both strand cuts fall inside the supplied sequence window. See the [EMBOSS format definition](https://emboss.bioinformatics.nl/cgi-bin/emboss/help/rebaseextract) and the [NEB BsaXI description](https://www.neb.com/en/products/r0609-bsaxi).

The 722-record bundled catalog keeps the supplier snapshot saved on 2026-09-30. Its cleavage pairs were supplemented from REBASE `emboss_e` release 611 (2026-10-29); the file's source, retrieval time and SHA-256 are recorded in the catalog and exported CSV. The LpnPI record differs between these sources, so its cleavage geometry is marked unavailable rather than guessed; it is also excluded as modification-dependent. Catalog hashes identify the complete resulting set of enzyme records. Older caches lacking the new strand coordinates are ignored.

The default commercial filter also excludes motifs of one or two bases and a conservative list of known modification-dependent enzymes (for example [DpnI](https://www.neb.com/en/faqs/what-s-the-difference-between-dpni-dpnii-mboi-and-sau3ai), [MspJI/FspEI/LpnPI](https://www.neb.com/en-us/products/restriction-endonucleases/hf-nicking-master-mix-time-saver-other/restriction-enzymes-for-epigenetic-analysis-epimark-validated), [SgeI](https://www.thermofisher.com/order/catalog/product/es/en/ER2211), and [SibEnzyme's methyl-directed enzymes](https://sibenzyme.com/wp-content/uploads/pdf/1md-dna-endonucleases.pdf)). This is not a comprehensive methylation screen. The exploratory view keeps those natural motif matches visible on request but does not produce a predicted digest for known modification-dependent enzymes. Catalog supplier names do not guarantee current stock or validate chemistry. The mismatch score is a heuristic for ordering candidate site changes, not a primer-quality or thermodynamic score.

The engineered-site filter looks for recognition motifs across the complete analyzed window of each allele. An extra motif inside that window can exclude a candidate even if it falls outside the experimental PCR product. Offline rsID records can only provide the flanking bases stored in the catalog. If the product sequence is known, it can be entered as a custom variant with the polymorphism marked in brackets.

The single-analysis CSV respects the active natural filter and scan depth and expands natural groups by allele and motif position. It includes the assembly (when known), scan settings, source, and catalog date without exporting a user's raw custom sequence. Share links contain only a public rsID. Batch rows identify offline fallback and failed queries separately; the batch stops rather than sending remaining IDs after a reported provider rate limit.

The live rsID lookup waits for the primary NCBI dbSNP RefSNP placement within the 55-second browser request timeout. For a merged identifier, TrakCut follows an unambiguous dbSNP merge chain within the server's 45-second lookup budget and uses the current record's GRCh38 placement. The browser keeps the submitted rsID in the URL and shows the current identifier in the result. Optional frequency and gene lookups do not determine which alleles are analyzed.

If dbSNP marks a record unsupported, TrakCut can use the corresponding Ensembl record with an explicit warning. The fallback does not use dbSNP's historical alleles. Withdrawn records and merges with multiple targets require a current rsID. The summary labels Ensembl allele fallback and a new submission rechecks RefSNP. Both CSV formats preserve the submitted `rsid`, `resolved_rsid`, allele source, fallback reason, analyzed allele set, and actual left and right flank lengths. Single-analysis exports retain these fields for merged IDs and Ensembl fallback even when the current filters yield no candidates.

For validation, each batch reports the number processed, excluded after a reference mismatch, using the placement-checked NCBI sequence fallback, using that fallback after an Ensembl reference mismatch, and using an offline variant record. A mismatch recovered by NCBI is not an exclusion. The NCBI count describes the sequence used, including cached results; it is not a count of network requests. Interrupted or unsent IDs are not counted as exclusions. The complete batch CSV records the sequence source, fallback reason and stable error code for each row, as well as the UTC batch start and full-batch totals. The separate exclusions CSV contains only failed rows with their explanation and preserves the same totals. Save the complete CSV for every run: batches contain at most 10 unique IDs, so a larger cohort requires multiple batches; reconcile duplicates and interrupted queries when combining them. These records do not by themselves establish results for an unperformed validation run.

The footer lists the TrakCut version, the REBASE snapshot date and record count, and any Ensembl releases recorded for the displayed analysis. The result's source details and the CSV exports include the RefSNP record's last update build and the available Ensembl releases and retrieval times. The exports distinguish Ensembl's variant and sequence responses and include the time at which its REST server reported the releases. [Ensembl's release endpoint](https://rest.ensembl.org/documentation/info/data) reports server-level metadata. It can list several releases. Cached provider responses retain the metadata captured when they were retrieved.

Roboto and Roboto Mono are distributed under their separate SIL Open Font License files in `assets/fonts/`. Sources, subsets and file hashes are recorded in `assets/fonts/manifest.json`. The logo and software copyright remain separate from these third-party font licenses.

Use Node.js 24 LTS or newer.

```bash
npm ci --omit=dev
npm start
```

Open:

```text
http://127.0.0.1:4173/index.html
```

## Desktop Build

For Windows, Linux and macOS packages, see the [desktop installation guides](deploy/desktop/README.md). GitHub Actions builds packages on an eligible push to main or a manual workflow dispatch.

```bash
npm ci
npm run dist
```

Production Windows packaging (`npm run dist`) requires a publisher signature. The separate `npm run dist:win:test` command creates an explicitly named unsigned pilot installer. Keep the `.pfx` outside the repository, then provide `WIN_CSC_LINK` and `WIN_CSC_KEY_PASSWORD` as environment variables before running the build. Do not commit the certificate or its password. The installer is signed only when a valid code-signing certificate is available. Azure Trusted Signing also requires an Azure signing account/profile and its authentication secrets; those account-specific values must be configured separately and must not be committed.

GitHub Actions runs `npm test` for each push and pull request. Dependabot checks npm dependencies and GitHub Actions weekly.
The CI actions are pinned to verified commit SHAs; checkout credentials are not persisted. The keep-alive workflow has no repository token permissions.

The earlier Electron 42.11.16 addressed [GHSA-jr5w-w6x2-84p9](https://github.com/electron/electron/security/advisories/GHSA-jr5w-w6x2-84p9) without changing major version. Desktop packaging now pins Electron 45.5.0, a supported stable line. Unsigned installers built with `npm run dist:win:test` and `npm run dist:mac:test` are named `TrakCut-<version>-windows-x64.exe` and `TrakCut-<version>-mac-<arch>.dmg`; production Windows and Mac build commands still require signing. Platform build success does not replace testing on end-user machines. Review development advisories separately from `npm audit --omit=dev`, which covers the web server's production npm dependencies, not the packaged Electron runtime.

The Windows installer is written to:

```text
release/TrakCut-Setup-0.3.5.exe
```

## GitHub + Render Deployment

For an opt-in Windows PC deployment under an additional public domain, see the [Windows server guide (NSSM + Caddy)](deploy/windows-server/README.md). Existing Render settings remain unchanged.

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

The Render Blueprint sets `TRAKCUT_REBASE_PINNED=1` to serve the bundled catalog. The production Render service also pins the catalog when Render supplies `trakcut.onrender.com` as its external hostname. Confirm `rebasePinned: true` in `/api/app/info` and `pinned: true` in `/api/rebase/enzymes` before using the deployment for validation.

The server holds successful NCBI/Ensembl variant and validated sequence data in bounded, in-memory caches for up to 24 hours. Entries can be evicted earlier, and restarts clear caches and rate limits. Temporary provider HTTP 502/503 replies receive at most one retry within the original request deadline; not-found, TLS, and throttled responses are not blindly retried. E-utilities requests use `tool=TrakCut` and default to the institutional contact `trakcut@trakya.edu.tr`. Use the server-only `TRAKCUT_NCBI_EMAIL` environment variable to override the contact. Verify that the mailbox is active and register the tool and contact with NCBI before public use. [NCBI E-utilities usage guidelines](https://www.ncbi.nlm.nih.gov/books/NBK25497/).

HTTP responses include `Cross-Origin-Opener-Policy: same-origin`. HSTS applies to the current host only. Consider `includeSubDomains` only after moving to a domain you control and verifying HTTPS coverage for its subdomains.

Render configures `CF-Connecting-IP` for API throttling. The server accepts it only when a valid Cloudflare `CF-Ray` marker is also present; otherwise it falls back to the socket address. Render routes public web-service traffic through Cloudflare. Do not set this variable on a host that does not guarantee those edge headers. IPv6 limits are grouped by /64, and upstream requests are limited both globally and per client. Remote responses are capped at 8 MiB, cache memory is bounded, and Ensembl proxy queries are limited to human paths and regions of at most one million bases. Static gzip bodies are cached after first compression.

The HTTP server accepts only `127.0.0.1:<listening-port>`, `localhost:<listening-port>`, and `trakcut.onrender.com` Host values. API failures return generic messages; diagnostic details are written to the server log.

Malformed, nested-encoded, dot-segment, backslash, and control-character paths are rejected before routing or filesystem access. Static files are checked against their resolved filesystem paths, and assets must remain inside the assets directory. File-read failures are caught. Incomplete headers time out after 10 seconds, incomplete requests after 15 seconds, and idle keep-alive connections after 5 seconds; these incoming-request limits do not shorten upstream data-fetch timeouts.

If Render keeps showing an older build, use:

```text
Manual Deploy > Clear build cache & deploy
```

### Health checks, cold starts, and external monitoring

The `Render keep-alive` workflow runs every ten minutes (offset from the start of the hour) and can also be started with **Actions > Render keep-alive > Run workflow**. In **Settings > Secrets and variables > Actions > Variables**, set the repository variable `TRAKCUT_RENDER_URL` to `https://trakcut.onrender.com`. An unset variable skips the job; any other host is rejected before a request is sent. This public health check needs no token or password.

The check uses a 30-second connection timeout, a 120-second timeout per attempt, up to six retries separated by 20 seconds, and a 300-second retry budget. This is not a guaranteed five-minute wait: fast failures can exhaust the retry count earlier, and an attempt started before the budget expires can finish afterwards (up to roughly 420 seconds in total). The job has an eight-minute hard limit. Persistent failures still fail the workflow; they are not hidden with `continue-on-error`. Both workflows use `ubuntu-24.04`; update that runner deliberately before it is retired.

[GitHub scheduled workflows can be delayed or dropped](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule), so this workflow is a best-effort check, not an uptime guarantee. [Render Free web services sleep after 15 minutes without incoming traffic](https://render.com/docs/free); waking one can take about a minute. The health endpoint checks TrakCut's HTTP server only, not the availability of NCBI, Ensembl, REBASE, or a complete scientific analysis.

For independent monitoring, create or update **one** HTTP monitor in your own account using these settings:

```text
Name: TrakCut health
Type: HTTP(S)
Request method: HEAD (UptimeRobot Free default)
URL: https://trakcut.onrender.com/api/health
Interval: 5 minutes
Request timeout: 60 seconds
Expected endpoint response: HTTP 200
UptimeRobot Free success rule: default 2xx and 3xx statuses
Authentication/custom headers: none
TLS certificate validation: enabled (where configurable)
```

[UptimeRobot's Free plan currently offers five-minute HTTP checks](https://uptimerobot.com/pricing/) for hobby/non-profit projects; confirm that the current terms fit your use before signing up. In the Free monitor editor, selecting GET instead of the default HEAD method and customizing which status codes count as "Up" require a paid plan. Leave those defaults in place: TrakCut supports HEAD on `/api/health` and should return HTTP 200 with no response body. The monitor's broader default success rule is not a strict HTTP-200 assertion. A successful HEAD check confirms HTTP reachability only; it does not inspect the JSON `ok`/`version` fields or validate external data providers or scientific results.

Its monitor timeout can be shorter than a Render cold start, so an initial timeout does not necessarily mean the application has crashed. Review the next check and Render's logs before diagnosing a persistent outage. Account creation and monitor activation are separate steps: adding these instructions does not create a monitor.

[cron-job.org is another free option](https://cron-job.org/en/faq/), but its 30-second request limit can also flag a cold start, and its FAQ says it does not verify HTTPS certificates. Do not use its successful response as evidence of verified TLS health. Neither external checking nor GitHub cron guarantees continuous availability. For a service without Free-plan idle spin-down, explicitly choose paid **web-service compute** in Render; this repository does not change billing or the Free plan in `render.yaml`.

## Windows Pilot (24/7 Local Test)

For a separate, always-on Windows PC, use the packaged web service rather than keeping the Electron desktop window open. See [pilot installation and update instructions](deploy/windows-pilot/README.md). The installer starts the local server at Windows startup and records health and upstream data-source checks. It listens on `127.0.0.1` by default; publishing it through a university domain additionally requires an IT-managed reverse proxy, HTTPS, and access policy.

## Updating REBASE Enzyme Data

For reproducibility tests, start a separate local server with the bundled REBASE catalog pinned:

```powershell
$env:HOST = '127.0.0.1'
$env:PORT = '4174'
$env:TRAKCUT_REBASE_PINNED = '1'
npm start
```

Open `http://127.0.0.1:4174/index.html` in a new tab. The server uses the bundled snapshot and disables catalog refresh for that process. In the result CSV, record `catalog_date_utc`, `catalog_count`, and `catalog_enzymes_sha256` and check that `catalog_pinned` is true. The digest covers the ordered enzyme records serialized as UTF-8 JSON. Run the commands in a dedicated PowerShell session so the validation settings apply only to that session.

In the interface, use the refresh icon beside the enzyme set selector. Catalog GET/HEAD requests only read the current or bundled snapshot; they do not trigger downloads. Manual refresh uses `POST /api/rebase/refresh` with `X-TrakCut-Refresh: 1` and rejects cross-origin browser requests. This is a browser request guard, not authentication. Attempts are shared across client addresses within one server process, including failed attempts, with a ten-minute cooldown and a `Retry-After` header. REBASE connections use HTTPS; a failed refresh retains the available snapshot.

## Desktop Update Manifest

The desktop app can check a GitHub-hosted manifest from `About > Check for updates`.

1. Create a GitHub Release such as `v0.3.5`.
2. Upload the signed `release/TrakCut-Setup-0.3.5.exe` to that release.
3. Copy `latest.example.json` to `latest.json`.
4. Keep the manifest at `main/latest.json` in the `yildizmustafa58/TrakCut` repository. Its download and release page must both point to the matching `v0.3.5` release and `TrakCut-Setup-0.3.5.exe` installer; the checker rejects mismatched versions and filenames.
5. Calculate the installer checksum and place its 64-character SHA-256 hex value in `sha256`:

```powershell
Get-FileHash .\release\TrakCut-Setup-0.3.5.exe -Algorithm SHA256
```

6. Put the raw GitHub URL of `latest.json` into `package.json` under:

```json
"build.extraMetadata.trakcut.updateManifestUrl"
```

7. Rebuild the desktop installer once.

The checker only accepts the exact TrakCut repository and only exposes a download when the manifest has a valid SHA-256 value. It shows that checksum beside the download link; verify the downloaded installer with `Get-FileHash` before running it. The checksum is useful for detecting an asset mismatch, but it is not a detached publisher signature because it comes from the same manifest. For cryptographic publisher identity, sign the Windows installer with a valid code-signing certificate and verify the signature; without one, Windows may show "Unknown publisher". A private GitHub manifest cannot be fetched by this public server without credentials, so do not put a token in the app or URL—use a deliberately public release manifest or keep update checking disabled.

## Attribution and Release Records

The web footer cites the archived 0.3.5 release and its Zenodo DOI. The citation panel also offers the earlier 0.3.4 archive with its own DOI, and a repository citation for a running version that has not yet been archived. This repository also includes [CITATION.cff](CITATION.cff).

The original TrakCut source code is released under the MIT License (see `LICENSE`). Third-party software, fonts and scientific data (REBASE, dbSNP, Ensembl, NCBI RefSeq) retain their own terms. JavaScript delivered to a browser remains readable; copyright headers are attribution, not a technical method of hiding client code.

Run `npm run provenance` to create a uniquely named JSON record under `release/`. It includes the version, Git commit, dirty-worktree flag, UTC creation time, and SHA-256 hashes of shipped source/data files. If the matching versioned installer exists, its digest is included. A successful `npm run dist` also creates this record automatically. The script does not change scientific inputs, results, or ranking.

For optional HMAC authentication, set `TRAKCUT_PROVENANCE_HMAC_KEY` to the base64 encoding of at least 32 cryptographically random bytes from your secret store. Keep this key outside the repository and application. Verify a saved record with:

```text
npm run provenance -- --verify "release/TrakCut-Provenance-0.3.5-<record-id>.json"
```

The HMAC authenticates the recorded JSON to a holder of the same secret; it is not a public-key signature, an independent timestamp, or proof of authorship. The recorded UTC time is supplied by the build computer. Independent timestamping, DOI publication, signed Git commits, and formal registration are separate actions and are not performed by this script. Institutional or contractual rights must be established separately; the [official Turkish copyright office guidance](https://telifhaklari.ktb.gov.tr/TR-332392/istege-bagli-kayit-tescil-islemi-nedir.html) describes optional registration as a declarative record, not a grant of rights.

## Contact

Mustafa Yildiz  
YıldızLab  
Trakya University, Faculty of Medicine, Department of Biophysics  
22030 AD Merkez/Edirne, Turkiye  

To publish a contact, set `TRAKCUT_PUBLIC_CONTACT` in the hosting environment to an approved, maintained institutional address. Set `TRAKCUT_SECURITY_EXPIRES` to an actual UTC expiry in `YYYY-MM-DDTHH:MM:SSZ` format, no more than 365 days in the future, and renew it before expiry. With valid values the HTTPS host serves [RFC 9116](https://www.rfc-editor.org/rfc/rfc9116.html) `/.well-known/security.txt` with `Contact`, `Expires`, `Preferred-Languages`, and a production `Canonical` URL. The page does not publish a personal address by default; the security endpoint returns 404 until these settings are valid. Do not use an unmonitored placeholder address.


## Windows, macOS and Linux installation

See the [desktop installation index](deploy/desktop/README.md) and the individual [Windows](deploy/desktop/WINDOWS.md), [macOS](deploy/desktop/MACOS.md), and [Linux](deploy/desktop/LINUX.md) guides. The web interface links to a [bilingual installation guide](https://trakcut.onrender.com/assets/installation.html?lang=en). These describe package selection, SHA-256 verification, installation, first-run checks, updates, uninstalling, and running the local web server from source.

The **TrakCut desktop packages** Actions workflow builds Windows x64 NSIS, Linux x64 AppImage/deb, and separate Apple Silicon and Intel DMGs on their native runners. Windows and Mac artifacts are pilot builds without a trusted publisher certificate. Artifacts contain guides, checksums, and provenance and expire after 90 days. Download published installers directly from the public GitHub Releases page; sign in to GitHub to use Actions artifacts as an alternative. The workflow does not publish a GitHub Release or create a version tag. Production signing remains separately configured.

## How to cite

Cite the software version actually used. The **How to cite** panel provides MDPI/IJMS, APA, Vancouver, BibTeX and EndNote, copying and `.txt`/`.bib`/`.enw` downloads. The default citation is the archived 0.3.5 release with its own Zenodo DOI and authors Metin Budak followed by Mustafa Yildiz. The earlier 0.3.4 release remains selectable with its original DOI and archived attribution. `CITATION.cff` identifies version 0.3.5 and its DOI and references the older archive separately. These are software citations; the submitted manuscript has no published article citation here.

For **0.3.5**:

> Budak, M., & Yildiz, M. (2026). TrakCut: Restriction-site screening for SNP and indel PCR-RFLP (Version 0.3.5) [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.24717437

MDPI/IJMS software reference:

> Budak, M.; Yildiz, M. TrakCut: Restriction-site screening for SNP and indel PCR-RFLP; Version 0.3.5; Zenodo, 2026. https://doi.org/10.5281/zenodo.24717437

For the earlier **0.3.4** source used in manuscript validation:

> Yildiz, M. (2026). TrakCut: Restriction-site screening for SNP and indel PCR-RFLP (Version 0.3.4) [Computer software]. Zenodo. https://doi.org/10.5281/zenodo.24710925

DOI `10.5281/zenodo.24717437` identifies the archived 0.3.5 source at commit `37bba1606c7cb699982a48d330e3990f7b90e0cb`. DOI `10.5281/zenodo.24710925` identifies the earlier 0.3.4 source at commit `e4a1f850ebcec42c8c413d43e570646a07490270`. Each DOI belongs to its own version; use the one matching your study. The 0.3.5 record and files are openly available; 0.3.4 files remain restricted. The source ZIP preserves the original release commit. Standalone Zenodo documentation and citation metadata are corrected separately to reflect public access, the MIT License and the current author order. The 0.3.5 update changes packaging, runtime, documentation and citation controls; scientific analysis functions and the bundled enzyme catalog are unchanged from 0.3.4.


### Persistent desktop releases

Published installers are openly available under [GitHub Releases](https://github.com/yildizmustafa58/TrakCut/releases). Release assets are separate from the expiring Actions artifacts.

The historical **TrakCut private release** workflow was used while the repository was private. It deliberately refuses public repositories and is not the publication path for this public repository. Its source-build and checksum validation logic is preserved. Windows/Mac pilot signing limitations still apply. The version tag points to the verified build's source commit, not to later documentation or citation corrections.

Use the published Release for persistent downloads. The desktop build workflow provides new Actions artifacts and does not publish releases or create tags automatically. Existing version tags must not be moved to later documentation commits.
