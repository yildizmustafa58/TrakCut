/* Copyright (c) 2026 Mustafa Yildiz. All rights reserved. See LICENSE. */
(function () {
  "use strict";

  // A version DOI must never be attached to a different runtime version.
  function formats(metadata, version, archived = true) {
    const release = archived ? metadata.archive.version : version;
    if (!/^\d+\.\d+\.\d+$/.test(release || "")) throw new Error("A software version is required");
    const hasArchive = release === metadata.archive.version;
    const doi = hasArchive ? metadata.archive.doi : "";
    const url = doi ? `https://doi.org/${doi}` : metadata.repository;
    const publisher = doi ? metadata.archive.publisher : "YıldızLab";
    return {
      apa: `${metadata.familyName}, M. (${metadata.year}). ${metadata.title} (Version ${release}) [Computer software]. ${publisher}. ${url}`,
      vancouver: `${metadata.familyName} M. ${metadata.title} [computer software]. Version ${release}. ${publisher}; ${metadata.year}. Available from: ${url}`,
      bibtex: `@software{yildiz_trakcut_${release.replaceAll(".", "_")},\n  author = {${metadata.familyName}, ${metadata.givenName}},\n  title = {${metadata.title}},\n  version = {${release}},\n  year = {${metadata.year}},\n  publisher = {${publisher}},\n  url = {${url}}${doi ? `,\n  doi = {${doi}}` : ""}\n}\n`,
      endnote: `%0 Computer Program\n%A ${metadata.familyName}, ${metadata.givenName}\n%T ${metadata.title}\n%D ${metadata.year}\n%V ${release}\n%I ${publisher}\n%U ${url}\n${doi ? `%R ${doi}\n` : ""}`,
      version: release,
    };
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { formats };
    return;
  }

  const labels = {
    tr: {
      open: "Atıf biçimleri ve indirme", guide: "Kurulum rehberi · Windows / macOS / Linux",
      title: "Nasıl atıf yapılır?", copy: "Kopyala", download: "İndir", close: "Kapat",
      select: "Atıf yapılacak sürüm", archive: "Zenodo arşivi", current: "Çalışan sürüm",
      note: "DOI, Zenodo’da arşivlenen {archive} sürümüne aittir. Çalışan sürüm farklıysa kendi sürüm numarası ve depo bağlantısıyla atıf oluşturulur. Makalenizde kullandığınız sürümü seçin.",
      copied: "Atıf kopyalandı.", copyFailed: "Otomatik kopyalama kullanılamıyor. Yukarıdaki metni seçip kopyalayabilirsiniz.",
      downloaded: "Atıf dosyası indirildi.", unavailable: "Atıf bilgileri alınamadı. DOI bağlantısını kullanabilir veya sayfayı yenileyebilirsiniz.",
    },
    en: {
      open: "Citation formats and downloads", guide: "Installation guide · Windows / macOS / Linux",
      title: "How to cite", copy: "Copy", download: "Download", close: "Close",
      select: "Version to cite", archive: "Zenodo archive", current: "Running version",
      note: "The DOI identifies the archived Zenodo version {archive}. A different running version is cited with its own version number and repository URL. Select the version used in your study.",
      copied: "Citation copied.", copyFailed: "Automatic copying is unavailable. Select and copy the text above.",
      downloaded: "Citation file downloaded.", unavailable: "Citation metadata could not be loaded. Use the DOI link or reload the page.",
    },
  };
  const dialog = document.querySelector("#citationDialog");
  let metadata;
  let runtimeVersion = "";
  let language = document.documentElement.lang === "tr" ? "tr" : "en";
  let rendered;
  let opener;
  const text = () => labels[language];

  function update(options = {}) {
    runtimeVersion = options.version || runtimeVersion;
    language = options.language === "tr" ? "tr" : "en";
    document.querySelectorAll("[data-citation-label]").forEach(node => {
      node.textContent = text()[node.dataset.citationLabel];
    });
    document.querySelectorAll("[data-install-guide]").forEach(node => {
      node.textContent = text().guide;
      node.href = `assets/installation.html?lang=${language}`;
    });
    if (!metadata) return;
    const selector = document.querySelector("#citationRelease");
    selector.options[0].textContent = `${text().archive} · ${metadata.archive.version} · DOI`;
    selector.options[1].textContent = `${text().current} · ${runtimeVersion || "—"}`;
    selector.options[1].disabled = !runtimeVersion;
    rendered = formats(metadata, runtimeVersion, selector.value !== "current");
    document.querySelector("#citationSummary").textContent = formats(metadata, runtimeVersion).apa;
    document.querySelector("#citationNote").textContent = text().note.replace("{archive}", metadata.archive.version);
    for (const kind of ["apa", "vancouver", "bibtex", "endnote"]) {
      document.querySelector(`#citation-${kind}`).textContent = rendered[kind];
    }
    document.querySelectorAll("[data-citation-open]").forEach(node => { node.disabled = false; });
  }

  document.querySelectorAll("[data-citation-open]").forEach(button => {
    button.addEventListener("click", () => {
      opener = button;
      document.querySelector("#citationStatus").textContent = "";
      dialog.showModal();
    });
  });
  document.querySelector("#citationRelease").addEventListener("change", () => {
    document.querySelector("#citationStatus").textContent = "";
    update({ version: runtimeVersion, language });
  });
  document.querySelector("#citationClose").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => opener?.focus());
  dialog.addEventListener("click", async event => {
    const button = event.target.closest("[data-citation-copy], [data-citation-download]");
    if (!button || !rendered) return;
    const kind = button.dataset.citationCopy || button.dataset.citationDownload;
    if (!["apa", "vancouver", "bibtex", "endnote"].includes(kind)) return;
    const status = document.querySelector("#citationStatus");
    if (button.hasAttribute("data-citation-copy")) {
      try {
        await navigator.clipboard.writeText(rendered[kind]);
        status.textContent = text().copied;
      } catch {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(document.querySelector(`#citation-${kind}`));
        selection.removeAllRanges();
        selection.addRange(range);
        status.textContent = text().copyFailed;
      }
    } else {
      const extensions = { apa: "txt", vancouver: "txt", bibtex: "bib", endnote: "enw" };
      const link = document.createElement("a");
      const url = URL.createObjectURL(new Blob([rendered[kind]], { type: "text/plain;charset=utf-8" }));
      link.href = url;
      link.download = `TrakCut-${rendered.version}-${kind}.${extensions[kind]}`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      status.textContent = text().downloaded;
    }
  });
  window.TrakCutCitation = { update };
  update({ language });
  fetch("assets/citation.json?v=0.3.5", { signal: AbortSignal.timeout(6000) })
    .then(response => { if (!response.ok) throw new Error("Citation metadata unavailable"); return response.json(); })
    .then(value => { metadata = value; update({ version: runtimeVersion, language }); })
    .catch(() => { document.querySelector("#citationSummary").textContent = text().unavailable; });
})();
