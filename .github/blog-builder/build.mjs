import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";
import { Marked } from "marked";
import hljs from "highlight.js";
import katex from "katex";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..", "..");
const BLOG_DIR = path.join(ROOT_DIR, "blog");
const POSTS_DIR = path.join(BLOG_DIR, "posts");

const SITE_AUTHOR = "Jayesh Vinod Patil";

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Protect fenced/inline code spans while extracting $$...$$ and $...$ math
 * expressions so Markdown formatting does not corrupt LaTeX syntax.
 */
export function extractMathPlaceholders(markdown) {
  const codePlaceholders = [];
  let protectedText = String(markdown).replace(
    /(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]+`)/g,
    (match) => {
      const token = `@@CODE_SPAN_${codePlaceholders.length}@@`;
      codePlaceholders.push(match);
      return token;
    },
  );

  const mathBlocks = [];

  // Display math: $$ ... $$
  protectedText = protectedText.replace(/\$\$([\s\S]+?)\$\$/g, (_m, expr) => {
    const token = `@@MATH_TOKEN_${mathBlocks.length}@@`;
    mathBlocks.push({ expr: expr.trim(), displayMode: true });
    return token;
  });

  // Inline math: $...$ (avoid matching currency like $100 or $5 and $10)
  protectedText = protectedText.replace(
    /(^|[^\\$])\$(?!\s)([^\n$]+?)(?<!\s)\$(?!\d)/g,
    (match, prefix, expr) => {
      const trimmed = expr.trim();
      if (!trimmed || /^\d+(?:[.,]\d+)?$/.test(trimmed)) {
        return match;
      }
      const token = `@@MATH_TOKEN_${mathBlocks.length}@@`;
      mathBlocks.push({ expr: trimmed, displayMode: false });
      return `${prefix}${token}`;
    },
  );

  // Restore code blocks/spans before Marked parses Markdown
  protectedText = protectedText.replace(
    /@@CODE_SPAN_(\d+)@@/g,
    (_m, idx) => codePlaceholders[Number(idx)],
  );

  return {
    text: protectedText,
    mathBlocks,
    hasMath: mathBlocks.length > 0,
  };
}

export function restoreMathPlaceholders(html, mathBlocks) {
  if (!mathBlocks || mathBlocks.length === 0) return html;
  return html.replace(/@@MATH_TOKEN_(\d+)@@/g, (_m, idx) => {
    const item = mathBlocks[Number(idx)];
    if (!item) return "";
    return katex.renderToString(item.expr, {
      displayMode: item.displayMode,
      throwOnError: false,
    });
  });
}

const CALLOUT_LABELS = {
  note: { cls: "blog-note-note", label: "Note" },
  tip: { cls: "blog-note-tip", label: "Tip" },
  warning: { cls: "blog-note-warning", label: "Warning" },
  important: { cls: "blog-note-important", label: "Important" },
  summary: { cls: "blog-note-summary", label: "Summary" },
};

export function resolveAssetSrc(src, postsDir = POSTS_DIR, outDir = BLOG_DIR) {
  const clean = String(src || "").trim();
  if (
    !clean ||
    /^(?:https?:|data:|mailto:|#)/i.test(clean) ||
    clean.startsWith("/")
  ) {
    return clean;
  }

  const decoded = decodeURIComponent(clean);
  if (fs.existsSync(path.join(outDir, decoded))) {
    return clean;
  }
  const inPosts = path.join(postsDir, decoded);
  if (fs.existsSync(inPosts)) {
    return path.relative(outDir, inPosts).replace(/\\/g, "/");
  }
  return clean;
}

export function renderMarkdownPost(
  markdownSource,
  slug = "post",
  { postsDir = POSTS_DIR, outDir = BLOG_DIR } = {},
) {
  const parsed = matter(markdownSource);
  const data = parsed.data || {};
  let body = parsed.content || "";

  let title = data.title ? String(data.title).trim() : "";
  if (!title) {
    const headingMatch = body.match(/^\s*#\s+(.+)\s*$/m);
    if (headingMatch) {
      title = headingMatch[1].trim();
      body = body.replace(headingMatch[0], "").trimStart();
    } else {
      title = slug.replace(/[-_]+/g, " ");
    }
  }

  const {
    text: preppedBody,
    mathBlocks,
    hasMath,
  } = extractMathPlaceholders(body);
  let hasMermaid = false;

  const marked = new Marked({ gfm: true, breaks: false });
  const baseRenderer = new marked.Renderer();

  marked.use({
    renderer: {
      code({ text, lang }) {
        const cleanLang = (lang || "").trim().toLowerCase();
        if (cleanLang === "mermaid") {
          hasMermaid = true;
          return `<div class="mermaid">${escapeHtml(text)}</div>\n`;
        }

        let highlighted = "";
        let displayLang = cleanLang || "text";
        if (cleanLang && hljs.getLanguage(cleanLang)) {
          highlighted = hljs.highlight(text, { language: cleanLang }).value;
        } else {
          const auto = hljs.highlightAuto(text);
          highlighted = auto.value;
          if (!cleanLang && auto.language) {
            displayLang = auto.language;
          }
        }

        return (
          `<div class="blog-code-block">\n` +
          `  <div class="blog-code-header">` +
          `<span class="blog-code-lang">${escapeHtml(displayLang)}</span>` +
          `<button type="button" class="code-copy-btn" aria-label="Copy code">Copy</button>` +
          `</div>\n` +
          `  <pre><code class="hljs language-${escapeHtml(displayLang)}">${highlighted}</code></pre>\n` +
          `</div>\n`
        );
      },

      table(token) {
        const tableHtml = baseRenderer.table.call(this, token);
        return (
          `<div class="blog-table-wrapper">\n` +
          tableHtml.replace("<table>", '<table class="blog-table">') +
          `</div>\n`
        );
      },

      blockquote(token) {
        const inner = this.parser.parse(token.tokens);
        const calloutMatch = inner.match(
          /^<p>\s*\[!(NOTE|TIP|WARNING|IMPORTANT|SUMMARY)\]\s*(?:<br\s*\/?>|\r?\n)?/i,
        );
        if (calloutMatch) {
          const kind = calloutMatch[1].toLowerCase();
          const info = CALLOUT_LABELS[kind];
          const cleaned = inner.replace(
            calloutMatch[0],
            `<p><strong>${info.label}:</strong> `,
          );
          return `<blockquote class="${info.cls}">\n${cleaned}</blockquote>\n`;
        }
        return `<blockquote>\n${inner}</blockquote>\n`;
      },

      image({ href, title, text }) {
        const resolved = resolveAssetSrc(href, postsDir, outDir);
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
        return `<img src="${escapeHtml(resolved)}" alt="${escapeHtml(text || "")}"${titleAttr} />`;
      },
    },
  });

  const rawHtml = marked.parse(preppedBody);
  const articleHtml = restoreMathPlaceholders(rawHtml, mathBlocks);

  const rawDate = data.date ?? "";
  const displayDate = formatDisplayDate(rawDate);
  const sortTimestamp = parseSortDate(data.sort_date ?? rawDate);

  return {
    slug,
    title,
    listTitle: data.list_title ? String(data.list_title).trim() : title,
    date: displayDate,
    sortTimestamp,
    description: data.description ? String(data.description).trim() : title,
    hero: data.hero ? resolveAssetSrc(data.hero, postsDir, outDir) : "",
    heroAlt: data.hero_alt ? String(data.hero_alt).trim() : title,
    draft: Boolean(data.draft),
    hasMermaid,
    hasMath,
    articleHtml,
  };
}

export function formatDisplayDate(rawDate) {
  if (!rawDate) {
    return new Date()
      .toLocaleDateString("en-US", { month: "long", year: "numeric" })
      .toLowerCase();
  }
  if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
    return rawDate
      .toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      })
      .toLowerCase();
  }
  const str = String(rawDate).trim();
  if (/^\d{4}-\d{2}(-\d{2})?$/.test(str)) {
    const normalized = str.length === 7 ? `${str}-01` : str;
    const d = new Date(`${normalized}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) {
      return d
        .toLocaleDateString("en-US", {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        })
        .toLowerCase();
    }
  }
  return str;
}

export function parseSortDate(rawDate) {
  if (!rawDate) return 0;
  if (rawDate instanceof Date) {
    return Number.isNaN(rawDate.getTime()) ? 0 : rawDate.getTime();
  }
  const parsed = Date.parse(String(rawDate));
  return Number.isNaN(parsed) ? 0 : parsed;
}

function renderHead({ title, description, hasMath }) {
  const katexLink = hasMath
    ? `\n    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.css" crossorigin="anonymous" />`
    : "";

  return `  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(title)} — ${SITE_AUTHOR}</title>
    <meta name="description" content="${escapeHtml(description)}" />
    <script>
      (function () {
        try {
          if (localStorage.getItem("theme") === "dark") {
            document.documentElement.classList.add("dark");
          }
        } catch (e) {}
      })();
    </script>
    <style>
      html {
        background: #fff;
        color-scheme: light;
      }
      html.dark {
        background: #1a1a1a;
        color-scheme: dark;
      }
    </style>
    <link rel="stylesheet" href="../style.css" />${katexLink}`;
}

const THEME_TOGGLE_BUTTON = `    <a
      id="bmc-link"
      href="https://buymeacoffee.com/jayesh008"
      target="_blank"
      rel="noopener noreferrer"
      title="Buy me a coffee"
      aria-label="Buy me a coffee"
    >
      <svg
        aria-hidden="true"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M10 2v2" />
        <path d="M14 2v2" />
        <path d="M6 2v2" />
        <path class="bmc-cup-body" d="M3 9a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9z" />
        <path d="M17 8h1a4 4 0 1 1 0 8h-1" />
      </svg>
    </a>

    <button
      id="theme-toggle"
      title="Toggle dark/light mode"
      aria-label="Toggle theme"
    >
      <svg
        class="sun-icon"
        aria-hidden="true"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2" />
        <path d="M12 20v2" />
        <path d="M4.93 4.93l1.41 1.41" />
        <path d="M17.66 17.66l1.41 1.41" />
        <path d="M2 12h2" />
        <path d="M20 12h2" />
        <path d="M6.34 17.66l-1.41 1.41" />
        <path d="M19.07 4.93l-1.41 1.41" />
      </svg>
      <svg
        class="moon-icon"
        aria-hidden="true"
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
      </svg>
    </button>`;

export function renderPostHtml(post) {
  const mermaidScript = post.hasMermaid
    ? `\n    <script src="https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js" defer></script>`
    : "";

  const heroHtml = post.hero
    ? `\n        <img\n          src="${escapeHtml(post.hero)}"\n          alt="${escapeHtml(post.heroAlt)}"\n          class="blog-hero-img"\n        />\n`
    : "";

  return `<!doctype html>
<html lang="en">
${renderHead({ title: post.title, description: post.description, hasMath: post.hasMath })}
    <script src="../blog-comments.js" defer></script>${mermaidScript}
    <script src="blog-ui.js" defer></script>
  </head>
  <body>
${THEME_TOGGLE_BUTTON}

    <div class="container">
      <div
        class="resizer-handle"
        title="Drag to resize page width"
        aria-label="Resize page width"
        role="separator"
      ></div>

      <p class="back"><a href="index.html">← blog</a> <span class="sep">·</span> <a href="../index.html">home</a></p>

      <article>${heroHtml}
        <h1 class="post-title">${escapeHtml(post.title)}</h1>
        <p class="post-date">${escapeHtml(post.date)}</p>

        ${post.articleHtml}
      </article>
    </div>
  </body>
</html>
`;
}

export function renderBlogIndexHtml(posts) {
  const itemsHtml =
    posts.length > 0
      ? posts
          .map(
            (post) => `          <li>
            <a href="${escapeHtml(post.slug)}.html">${escapeHtml(post.listTitle)}</a>
            <span class="blog-date">— ${escapeHtml(post.date)}</span>
          </li>`,
          )
          .join("\n")
      : `          <li class="no-comments">No posts published yet.</li>`;

  return `<!doctype html>
<html lang="en">
${renderHead({
  title: "Blog",
  description: `${SITE_AUTHOR} — blog posts on programming and thoughts.`,
  hasMath: false,
})}
    <script src="blog-ui.js" defer></script>
  </head>
  <body>
${THEME_TOGGLE_BUTTON}

    <div class="container">
      <div
        class="resizer-handle"
        title="Drag to resize page width"
        aria-label="Resize page width"
        role="separator"
      ></div>

      <p class="back"><a href="../index.html">← home</a></p>

      <header>
        <h1>Blog</h1>
        <p class="tagline">thoughts, guides, and programming notes</p>
      </header>

      <hr />

      <section id="blog-posts">
        <ul class="blog-list">
${itemsHtml}
        </ul>
      </section>
    </div>
  </body>
</html>
`;
}

export function buildBlog({ postsDir = POSTS_DIR, outDir = BLOG_DIR } = {}) {
  if (!fs.existsSync(postsDir)) {
    throw new Error(`Posts directory not found: ${postsDir}`);
  }

  const files = fs
    .readdirSync(postsDir)
    .filter((file) => file.endsWith(".md"))
    .sort();

  const posts = [];
  const activeSlugs = new Set();
  for (const file of files) {
    const slug = file.replace(/\.md$/i, "");
    const raw = fs.readFileSync(path.join(postsDir, file), "utf8");
    const post = renderMarkdownPost(raw, slug, { postsDir, outDir });
    if (post.draft) continue;

    activeSlugs.add(slug);
    fs.writeFileSync(
      path.join(outDir, `${slug}.html`),
      renderPostHtml(post),
      "utf8",
    );
    posts.push(post);
  }

  const removed = [];
  for (const entry of fs.readdirSync(outDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (!entry.name.endsWith(".html") || entry.name === "index.html") continue;

    const slug = entry.name.replace(/\.html$/i, "");
    if (!activeSlugs.has(slug)) {
      fs.unlinkSync(path.join(outDir, entry.name));
      removed.push(entry.name);
    }
  }

  posts.sort((a, b) => b.sortTimestamp - a.sortTimestamp);
  fs.writeFileSync(
    path.join(outDir, "index.html"),
    renderBlogIndexHtml(posts),
    "utf8",
  );

  return { posts, removed };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const { posts, removed } = buildBlog();
  const removedMsg =
    removed.length > 0 ? `; removed stale HTML: ${removed.join(", ")}` : "";
  console.log(
    `Built ${posts.length} blog post(s): ${posts.map((p) => p.slug).join(", ")}${removedMsg}`,
  );
}
