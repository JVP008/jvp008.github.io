# Writing & Publishing Blog Posts

1. Create a new Markdown file in `blog/posts/<slug>.md` (for example `blog/posts/my-post.md`).
2. Add optional frontmatter at the top:

```markdown
---
title: My Post Title
date: 2026-12-14
description: Short summary for link previews
hero: my-cover.png
hero_alt: Cover image description
---
```

3. Write plain Markdown:
   - **Images**: put files in `blog/` (or `blog/assets/`) and use `![alt](image.png)` anywhere — they render right where you place them.
   - **Diagrams**: use fenced ` ```mermaid ` blocks.
   - **Math**: use `$...$` inline and `$$...$$` for display equations.
   - **Callouts**: use `> [!NOTE]`, `> [!TIP]`, `> [!WARNING]`, `> [!IMPORTANT]`, or `> [!SUMMARY]`.
   - **Code blocks**: use ` ```python `, ` ```js `, etc. — syntax highlighting and Copy button are automatic.
4. Commit and push to `main` (from local or directly on GitHub). GitHub Actions automatically builds `blog/<slug>.html` and updates `blog/index.html`.
5. To preview locally before pushing, run `npm run build`.
