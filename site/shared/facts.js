// Facts every site version shows. Change them here, not in the pages: each page
// has the same text written in, and this script fills [data-fact] and
// [data-fact-href] elements from it. The Pages workflow sets `version` from
// the latest release when there is one.
window.FACTS = {
  name: "OpenWindow",
  version: "0.1.0",
  windows: "Windows 10 or later",
  // Release build on 64-bit Windows: the window program, then the agent command.
  appSize: "12 MB",
  commandSize: "2.4 MB",
  accounts: "0",
  files: "1",
  repo: "https://github.com/davidanukam/openwindow",
  issues: "https://github.com/davidanukam/openwindow/issues",
  // The release workflow can attach this name to every release, so the link stays put.
  download: "https://github.com/davidanukam/openwindow/releases/latest/download/OpenWindow.exe",
  releases: "https://github.com/davidanukam/openwindow/releases",
  build: "https://github.com/davidanukam/openwindow#build-from-source",
  license: "https://github.com/davidanukam/openwindow/blob/main/LICENSE",
  agents: "https://github.com/davidanukam/openwindow/blob/main/AGENTS.md",
};

(() => {
  const facts = window.FACTS;
  const fill = () => {
    for (const el of document.querySelectorAll("[data-fact]")) {
      const value = facts[el.dataset.fact];
      if (value !== undefined) el.textContent = value;
    }
    for (const el of document.querySelectorAll("[data-fact-href]")) {
      const value = facts[el.dataset.factHref];
      if (value !== undefined) el.setAttribute("href", value);
    }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fill);
  else fill();
})();
