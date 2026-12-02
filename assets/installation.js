/* Copyright (c) 2026 Mustafa Yildiz and Metin Budak. Released under the MIT License. See LICENSE. */
"use strict";
function setGuideLanguage(value) {
  const language = value === "tr" ? "tr" : "en";
  document.documentElement.lang = language;
  document.querySelectorAll("[data-guide-content]").forEach(node => { node.hidden = node.dataset.guideContent !== language; });
  document.querySelectorAll("[data-guide-language]").forEach(button => { button.setAttribute("aria-pressed", String(button.dataset.guideLanguage === language)); });
  document.title = `TrakCut · ${language === "tr" ? "Kurulum rehberi" : "Installation guide"}`;
  const url = new URL(location.href);
  url.searchParams.set("lang", language);
  if (url.hash) url.hash = url.hash.replace(/-(?:tr|en)$/, `-${language}`);
  history.replaceState({}, "", url);
}
function setGuideVersion(version) {
  document.querySelectorAll("[data-guide-version]").forEach(node => { node.textContent = version; });
  document.querySelectorAll("[data-package-template], [data-command-template]").forEach(node => {
    node.textContent = (node.dataset.packageTemplate || node.dataset.commandTemplate).replaceAll("{version}", version);
  });
}
document.querySelectorAll("[data-guide-language]").forEach(button => button.addEventListener("click", () => setGuideLanguage(button.dataset.guideLanguage)));
setGuideLanguage(new URLSearchParams(location.search).get("lang") || "en");
setGuideVersion(document.querySelector("[data-guide-version]").textContent);
fetch("/api/app/info", { signal: AbortSignal.timeout(6000) })
  .then(response => response.ok ? response.json() : null)
  .then(data => { if (/^\d+\.\d+\.\d+$/.test(data?.version || "")) setGuideVersion(data.version); })
  .catch(() => {});
