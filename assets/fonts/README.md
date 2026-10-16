# Self-hosted TrakCut fonts

Roboto and Roboto Mono are served locally; the browser does not contact Google Fonts.
The four WOFF2 files are official Google Fonts variable, upright fonts for the **400–700** weight range. This includes the UI's 400, 500, 600, and 700 weights without extra font files or synthesized semibold. Only the Latin and Latin Extended subsets are included. Together they cover Turkish `ÇĞİÖŞÜçğıöşü`.

Use one `@font-face` per file, with the family, `font-weight: 400 700`, `font-style: normal`, `font-display: swap`, and the `unicodeRange` given in `manifest.json`. Font URLs in CSS must be relative, e.g. `url("assets/fonts/roboto-latin.woff2") format("woff2")`.

Upstream sources: [Google Fonts Roboto](https://github.com/google/fonts/tree/main/ofl/roboto), [Google Fonts Roboto Mono](https://github.com/google/fonts/tree/main/ofl/robotomono). Both families are distributed under the SIL Open Font License 1.1; their complete copyright and license notices are included as `OFL-Roboto.txt` and `OFL-RobotoMono.txt`.

`manifest.json` records the pinned official download URL, SHA-256 digest, size, and Unicode range of each distributed binary. `scripts/prepare-visual-assets.cjs` can reproduce the assets in a development environment that provides `sharp`. It is a build-only tool; `sharp` and network access are not required to run TrakCut.

The logo WebP is lossless and retains the supplied `assets/trackcut.png`'s 1004 × 704 dimensions and transparency. The original file is not replaced. The 1200 × 630 PNG sharing card uses that same logo on a light background. `assets/favicon.svg` is a simple DNA-only vector icon with the logo's red/orange/green palette.
