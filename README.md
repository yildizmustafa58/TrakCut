<p align="center">
  <img src="./trackcut-logo.png" width="420" alt="TrakCut logo">
</p>

<h1 align="center">TrakCut</h1>

<p align="center">
  <strong>Silent Mutation Scanning & SNP-RFLP</strong><br>
  Allele-specific restriction enzyme selection, indel-aware digest simulation, and mismatch cut-site design.
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-0.2.8-0f766e">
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
- Desktop build with YıldızLab publisher metadata and TrakCut desktop icon.
- Render-ready Node.js web deployment.

## Local Web Run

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

The Windows installer is written to:

```text
release/TrakCut-Setup-0.2.8.exe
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

Render configures `CF-Connecting-IP` as the trusted client address for API throttling. On another reverse proxy, set `TRAKCUT_TRUSTED_CLIENT_IP_HEADER` only to a header that the proxy overwrites with the verified client IP; never trust a client-supplied forwarding header. All outbound data requests require HTTPS, and remote API requests are rate- and concurrency-limited.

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

1. Create a GitHub Release such as `v0.2.8`.
2. Upload `release/TrakCut-Setup-0.2.8.exe` to that release.
3. Copy `latest.example.json` to `latest.json`.
4. Replace `downloadUrl` and `releaseUrl` with your real GitHub release URLs.
5. Put the raw GitHub URL of `latest.json` into `package.json` under:

```json
"build.extraMetadata.trakcut.updateManifestUrl"
```

6. Rebuild the desktop installer once.

The update checker accepts HTTPS manifests and GitHub-hosted download/release links only. Windows may still show "Unknown publisher" unless the installer is signed with a valid code-signing certificate. The project metadata identifies the publisher as YıldızLab, but certificate signing is a separate Windows security requirement.

## Contact

Mustafa Yildiz  
YıldızLab  
Trakya University, Faculty of Medicine, Department of Biophysics  
22030 AD Merkez/Edirne, Turkiye  
myildiz@live.com
