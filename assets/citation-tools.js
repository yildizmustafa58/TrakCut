/* Copyright (c) 2026 Mustafa Yildiz and Metin Budak. Released under the MIT License. See LICENSE. */
(function () {
  "use strict";

  // A version DOI must never be attached to a different runtime version.
  function formats(metadata, version, archived = true) {
    const release = typeof archived === "string" ? archived : archived ? metadata.archive.version : version;
    if (!/^\d+\.\d+\.\d+$/.test(release || "")) throw new Error("A software version is required");
    const archive = [metadata.archive, ...(metadata.previousArchives || [])].find(record => record.version === release);
    const doi = archive?.doi || "";
    const url = doi ? `https://doi.org/${doi}` : metadata.repository;
    const publisher = doi ? archive.publisher : "YıldızLab";
    const authors = archive?.authors || metadata.authors;
    const initials = author => author.givenName.match(/\p{L}+/gu).map(name => `${name[0]}.`).join(" ");
    const apaNames = authors.map(author => `${author.familyName}, ${initials(author)}`);
    const apaAuthors = authors.length === 1 ? apaNames[0] : `${apaNames.slice(0, -1).join(", ")}, & ${apaNames.at(-1)}`;
    const fullNames = authors.map(author => `${author.familyName}, ${author.givenName}`);
    return {
      apa: `${apaAuthors} (${metadata.year}). ${metadata.title} (Version ${release}) [Computer software]. ${publisher}. ${url}`,
      vancouver: `${authors.map(author => `${author.familyName} ${initials(author).replaceAll(/[. ]/g, "")}`).join(", ")}. ${metadata.title} [computer software]. Version ${release}. ${publisher}; ${metadata.year}. Available from: ${url}`,
      mdpi: `${apaNames.join("; ")} ${metadata.title}; Version ${release}; ${publisher}, ${metadata.year}. ${url}`,
      bibtex: `@software{${authors[0].familyName.toLowerCase()}_trakcut_${release.replaceAll(".", "_")},\n  author = {${fullNames.join(" and ")}},\n  title = {${metadata.title}},\n  version = {${release}},\n  year = {${metadata.year}},\n  publisher = {${publisher}},\n  url = {${url}}${doi ? `,\n  doi = {${doi}}` : ""}\n}\n`,
      endnote: `%0 Computer Program\n${fullNames.map(name => `%A ${name}\n`).join("")}%T ${metadata.title}\n%D ${metadata.year}\n%V ${release}\n%I ${publisher}\n%U ${url}\n${doi ? `%R ${doi}\n` : ""}`,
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
      note: "Çalışmanızda kullandığınız sürümü seçin. Her Zenodo sürümü kendi DOI’siyle alıntılanır. Henüz arşivlenmemiş bir sürüm için sürüm numarası ve depo bağlantısı kullanılır.",
      copied: "Atıf kopyalandı.", copyFailed: "Otomatik kopyalama kullanılamıyor. Yukarıdaki metni seçip kopyalayabilirsiniz.",
      downloaded: "Atıf dosyası indirildi.", unavailable: "Atıf bilgileri alınamadı. DOI bağlantısını kullanabilir veya sayfayı yenileyebilirsiniz.",
    },
    en: {
      open: "Citation formats and downloads", guide: "Installation guide · Windows / macOS / Linux",
      title: "How to cite", copy: "Copy", download: "Download", close: "Close",
      select: "Version to cite", archive: "Zenodo archive", current: "Running version",
      note: "Select the version used in your study. Each archived Zenodo version is cited with its own DOI. A version that has not yet been archived is cited with its version number and repository URL.",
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
    const selected = selector.value;
    const archives = [metadata.archive, ...(metadata.previousArchives || [])];
    const choices = archives.map(record => {
      const option = document.createElement("option");
      option.value = record.version;
      option.textContent = `${text().archive} · ${record.version} · DOI`;
      return option;
    });
    if (runtimeVersion && !archives.some(record => record.version === runtimeVersion)) {
      const option = document.createElement("option");
      option.value = "current";
      option.textContent = `${text().current} · ${runtimeVersion}`;
      choices.push(option);
    }
    selector.replaceChildren(...choices);
    selector.value = choices.some(option => option.value === selected) ? selected : metadata.archive.version;
    rendered = formats(metadata, runtimeVersion, selector.value === "current" ? false : selector.value);
    document.querySelector("#citationSummary").textContent = formats(metadata, runtimeVersion).apa;
    document.querySelector("#citationNote").textContent = text().note;
    document.querySelectorAll("[data-citation-doi]").forEach(node => {
      node.href = `https://doi.org/${metadata.archive.doi}`;
      node.textContent = `DOI · ${metadata.archive.doi}`;
    });
    for (const kind of ["apa", "vancouver", "mdpi", "bibtex", "endnote"]) {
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
    if (!["apa", "vancouver", "mdpi", "bibtex", "endnote"].includes(kind)) return;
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
      const extensions = { apa: "txt", vancouver: "txt", mdpi: "txt", bibtex: "bib", endnote: "enw" };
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
  fetch("assets/citation.json?v=0.3.5-authors-20261202", { signal: AbortSignal.timeout(6000) })
    .then(response => { if (!response.ok) throw new Error("Citation metadata unavailable"); return response.json(); })
    .then(value => { metadata = value; update({ version: runtimeVersion, language }); })
    .catch(() => { document.querySelector("#citationSummary").textContent = text().unavailable; });
})();
