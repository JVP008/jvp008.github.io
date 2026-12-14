import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  buildBlog,
  extractMathPlaceholders,
  formatDisplayDate,
  renderBlogIndexHtml,
  renderMarkdownPost,
  renderPostHtml,
} from "../scripts/build-blog.mjs";

test("renders frontmatter, hero image, inline image, table, and callouts", () => {
  const md = `---
title: Test Post
date: 2026-12-14
description: Testing everything
hero: cover.png
hero_alt: Cover photo
---

Intro with **bold** text.

![Inline diagram](diagram.png)

> [!NOTE]
> Pay attention here.

| A | B |
|---|---|
| 1 | 2 |
`;

  const post = renderMarkdownPost(md, "test-post");
  assert.equal(post.title, "Test Post");
  assert.equal(post.date, "december 2026");
  assert.equal(post.hero, "cover.png");
  assert.equal(post.hasMermaid, false);
  assert.equal(post.hasMath, false);
  assert.match(
    post.articleHtml,
    /<img src="diagram\.png" alt="Inline diagram"/,
  );
  assert.match(post.articleHtml, /<blockquote class="blog-note-note">/);
  assert.match(
    post.articleHtml,
    /<div class="blog-table-wrapper">\s*<table class="blog-table">/,
  );

  const html = renderPostHtml(post);
  assert.match(html, /class="blog-hero-img"/);
  assert.doesNotMatch(html, /mermaid\.min\.js/);
  assert.doesNotMatch(html, /katex\.min\.css/);
});

test("renders mermaid diagrams and LaTeX math conditionally without touching currency", () => {
  const md = `---
title: Math and Diagrams
date: july 2026
---

Price is $100 and $50, but Euler is $e^{i\\pi} + 1 = 0$.

$$
a^2 + b^2 = c^2
$$

\`\`\`mermaid
graph LR
  A --> B
\`\`\`

\`\`\`python
x = "$not_math$"
\`\`\`
`;

  const post = renderMarkdownPost(md, "math-diagrams");
  assert.equal(post.hasMermaid, true);
  assert.equal(post.hasMath, true);
  assert.match(post.articleHtml, /class="katex"/);
  assert.match(post.articleHtml, /\$100 and \$50/);
  assert.match(post.articleHtml, /<div class="mermaid">graph LR/);
  assert.match(post.articleHtml, /blog-code-block/);

  const html = renderPostHtml(post);
  assert.match(html, /mermaid@11\/dist\/mermaid\.min\.js/);
  assert.match(html, /katex@0\.16\.21\/dist\/katex\.min\.css/);
});

test("falls back cleanly when frontmatter is omitted", () => {
  const md = `# Quick Note

Just writing plain markdown directly.`;

  const post = renderMarkdownPost(md, "quick-note");
  assert.equal(post.title, "Quick Note");
  assert.doesNotMatch(post.articleHtml, /<h1>Quick Note<\/h1>/);
  assert.match(post.articleHtml, /Just writing plain markdown directly/);
});

test("extractMathPlaceholders ignores inline code and fenced code", () => {
  const { text, mathBlocks } = extractMathPlaceholders(
    "Code `$x$` and math $y^2$.",
  );
  assert.equal(mathBlocks.length, 1);
  assert.equal(mathBlocks[0].expr, "y^2");
  assert.match(text, /Code `\$x\$` and math @@MATH_TOKEN_0@@\./);
});

test("formatDisplayDate formats ISO dates in lowercase and preserves custom strings", () => {
  assert.equal(formatDisplayDate("2026-07-15"), "july 2026");
  assert.equal(formatDisplayDate("july 2026"), "july 2026");
});

test("buildBlog writes HTML posts, updates index, and skips drafts", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "portfolio-blog-"));
  const postsDir = path.join(tmpDir, "posts");
  fs.mkdirSync(postsDir);

  fs.writeFileSync(path.join(postsDir, "pasted.png"), "png");
  fs.writeFileSync(
    path.join(postsDir, "first.md"),
    `---\ntitle: First\ndate: 2026-07-01\n---\nHello!\n\n![Pasted](pasted.png)`,
  );
  fs.writeFileSync(
    path.join(postsDir, "secret.md"),
    `---\ntitle: Secret\ndate: 2026-08-01\ndraft: true\n---\nWIP`,
  );

  const built = buildBlog({ postsDir, outDir: tmpDir });
  assert.equal(built.length, 1);
  assert.equal(built[0].slug, "first");
  assert.equal(fs.existsSync(path.join(tmpDir, "first.html")), true);
  assert.equal(fs.existsSync(path.join(tmpDir, "secret.html")), false);
  const firstHtml = fs.readFileSync(path.join(tmpDir, "first.html"), "utf8");
  assert.match(firstHtml, /src="posts\/pasted\.png"/);

  const indexHtml = fs.readFileSync(path.join(tmpDir, "index.html"), "utf8");
  assert.match(indexHtml, /href="first\.html"/);
  assert.doesNotMatch(indexHtml, /secret\.html/);

  const emptyIndex = renderBlogIndexHtml([]);
  assert.match(emptyIndex, /No posts published yet/);

  fs.rmSync(tmpDir, { recursive: true, force: true });
});
