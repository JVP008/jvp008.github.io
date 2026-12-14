(function () {
  const container = document.querySelector(".container");
  const btn = document.getElementById("theme-toggle");
  const root = document.documentElement;
  let themeTransitionTimer = null;

  function isDarkMode() {
    return root.classList.contains("dark");
  }

  function getStoredThemeDark() {
    try {
      return localStorage.getItem("theme") === "dark";
    } catch (_e) {
      // Ignore localStorage errors in private browsing/iframe sandboxing
      return isDarkMode();
    }
  }

  function applyTheme(dark, withTransition) {
    if (themeTransitionTimer) {
      clearTimeout(themeTransitionTimer);
      themeTransitionTimer = null;
    }

    if (withTransition) {
      root.classList.remove("no-theme-transition");
      root.classList.add("theme-transition");
      root.classList.toggle("dark", dark);
      document.body.classList.toggle("dark", dark);
      themeTransitionTimer = setTimeout(function () {
        root.classList.remove("theme-transition");
        themeTransitionTimer = null;
      }, 350);
    } else {
      root.classList.remove("theme-transition");
      root.classList.add("no-theme-transition");
      root.classList.toggle("dark", dark);
      document.body.classList.toggle("dark", dark);
      void root.offsetHeight;
      root.classList.remove("no-theme-transition");
    }
  }

  applyTheme(getStoredThemeDark(), false);

  if (btn) {
    btn.addEventListener("click", function () {
      const nextDark = !isDarkMode();
      applyTheme(nextDark, true);
      try {
        localStorage.setItem("theme", nextDark ? "dark" : "light");
      } catch (_e) {
        // Ignore localStorage errors
      }
      window.dispatchEvent(
        new CustomEvent("themechange", { detail: { dark: nextDark } }),
      );
    });
  }

  window.addEventListener("pageshow", function () {
    const shouldBeDark = getStoredThemeDark();
    if (
      shouldBeDark !== isDarkMode() ||
      shouldBeDark !== document.body.classList.contains("dark")
    ) {
      applyTheme(shouldBeDark, false);
      window.dispatchEvent(
        new CustomEvent("themechange", { detail: { dark: shouldBeDark } }),
      );
    }
  });

  window.addEventListener("storage", function (e) {
    if (e.key === "theme") {
      const nextDark = e.newValue === "dark";
      applyTheme(nextDark, false);
      window.dispatchEvent(
        new CustomEvent("themechange", { detail: { dark: nextDark } }),
      );
    }
  });

  // Container Resizer Logic
  if (container) {
    const resizer = container.querySelector(".resizer-handle");
    if (resizer) {
      let isDragging = false;

      function onStart(e) {
        if (isDragging) return;
        e.preventDefault();
        isDragging = true;
        resizer.classList.add("dragging");
        document.body.classList.add("dragging-width");

        window.addEventListener("mousemove", onMove, { passive: false });
        window.addEventListener("mouseup", onEnd);
        window.addEventListener("touchmove", onMove, { passive: false });
        window.addEventListener("touchend", onEnd);
        window.addEventListener("touchcancel", onEnd);
      }

      function onMove(e) {
        if (!isDragging) return;
        const clientX =
          e.touches && e.touches.length > 0 ? e.touches[0].clientX : e.clientX;

        // Assumes .container is horizontally centered (margin: 0 auto)
        const rect = container.getBoundingClientRect();
        const center = rect.left + rect.width / 2;
        let newWidth = Math.abs(clientX - center) * 2;

        const minWidth = Math.min(400, window.innerWidth - 32);
        const maxWidthLimit = window.innerWidth * 0.95;

        if (newWidth < minWidth) newWidth = minWidth;
        if (newWidth > maxWidthLimit) newWidth = maxWidthLimit;

        container.style.maxWidth = `${newWidth}px`;
      }

      function onEnd() {
        if (!isDragging) return;
        isDragging = false;
        resizer.classList.remove("dragging");
        document.body.classList.remove("dragging-width");

        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onEnd);
        window.removeEventListener("touchmove", onMove);
        window.removeEventListener("touchend", onEnd);
        window.removeEventListener("touchcancel", onEnd);
      }

      resizer.addEventListener("mousedown", onStart);
      resizer.addEventListener("touchstart", onStart, { passive: false });
    }
  }

  // Copy button for fenced code blocks
  document.addEventListener("click", function (e) {
    const copyBtn = e.target && e.target.closest(".code-copy-btn");
    if (!copyBtn) return;

    const block = copyBtn.closest(".blog-code-block");
    const codeEl = block ? block.querySelector("pre code") : null;
    if (!codeEl || !navigator.clipboard) return;

    navigator.clipboard
      .writeText(codeEl.textContent || "")
      .then(function () {
        const original = copyBtn.textContent;
        copyBtn.textContent = "Copied";
        copyBtn.classList.add("copied");
        setTimeout(function () {
          copyBtn.textContent = original;
          copyBtn.classList.remove("copied");
        }, 1500);
      })
      .catch(function () {});
  });

  // Theme-aware Mermaid diagram rendering
  function renderMermaidDiagrams() {
    if (typeof mermaid === "undefined") return;
    const nodes = Array.from(document.querySelectorAll("article .mermaid"));
    if (nodes.length === 0) return;

    nodes.forEach(function (node) {
      if (!node.dataset.mermaidSource) {
        node.dataset.mermaidSource = node.textContent || "";
      } else {
        node.removeAttribute("data-processed");
        node.textContent = node.dataset.mermaidSource;
      }
    });

    mermaid.initialize({
      startOnLoad: false,
      theme: isDarkMode() ? "dark" : "default",
      securityLevel: "strict",
    });

    mermaid.run({ nodes: nodes }).catch(function (err) {
      console.warn("Mermaid render failed:", err);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", renderMermaidDiagrams);
  } else {
    renderMermaidDiagrams();
  }
  window.addEventListener("themechange", renderMermaidDiagrams);
})();
