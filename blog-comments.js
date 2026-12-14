(function () {
  // ──────────────────────────────────────────────────────────
  // Supabase REST configuration (public publishable key + RLS)
  const SUPABASE_URL = "https://doamoyempkkgrmzsbivn.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY =
    "sb_publishable_xuiib7Y_IOVbHClKS1_VEA_tIC_XUSN";
  const COMMENTS_ENDPOINT = `${SUPABASE_URL}/rest/v1/comments`;
  // ──────────────────────────────────────────────────────────

  const container = document.querySelector(".container");
  const article = document.querySelector("article");
  if (!container || !article) return;

  const commentsSection = document.createElement("section");
  commentsSection.id = "comments-section";
  commentsSection.className = "comments-section";

  // Derive a stable page key regardless of trailing .html or /
  function getPageId() {
    const path = window.location.pathname.replace(/\/+$/, "");
    const lastSegment = path.substring(path.lastIndexOf("/") + 1);
    if (!lastSegment || lastSegment === "blog") return "index";
    return lastSegment.replace(/\.html$/i, "") || "index";
  }

  const pageId = getPageId();
  article.parentNode.insertBefore(commentsSection, article.nextSibling);

  function escapeHTML(str) {
    if (typeof str !== "string") return "";
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  const NAME_STORAGE_KEY = "commenter_name";

  function getSavedName() {
    try {
      return (localStorage.getItem(NAME_STORAGE_KEY) || "").trim();
    } catch (_e) {
      return "";
    }
  }

  function saveName(name) {
    try {
      const clean = (name || "").trim();
      if (clean) {
        localStorage.setItem(NAME_STORAGE_KEY, clean);
        document
          .querySelectorAll("#comment-author, .reply-author-input")
          .forEach((input) => {
            if (input && input.value !== clean) {
              input.value = clean;
            }
          });
      }
    } catch (_e) {}
  }

  document.addEventListener("input", function (e) {
    if (
      e.target &&
      (e.target.id === "comment-author" ||
        e.target.classList.contains("reply-author-input"))
    ) {
      const val = e.target.value.trim();
      if (val) {
        try {
          localStorage.setItem(NAME_STORAGE_KEY, val);
        } catch (_err) {}
      }
    }
  });

  function generateCommentId() {
    return (
      "c_" +
      Date.now().toString(36) +
      "_" +
      Math.random().toString(36).substring(2, 8)
    );
  }

  function getAvatarColor(name) {
    let hash = 0;
    for (let i = 0; i < (name || "").length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    const hue = Math.abs(hash) % 360;
    return `hsl(${hue}, 60%, 40%)`;
  }

  function getInitials(name) {
    if (!name) return "?";
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) {
      return [...parts[0]].slice(0, 2).join("").toUpperCase();
    }
    return ([...parts[0]][0] + [...parts[parts.length - 1]][0]).toUpperCase();
  }

  function formatDate(isoOrTimestamp) {
    const date = new Date(isoOrTimestamp);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  }

  const THREAD_CACHE_KEY = `comments_threads_${pageId}`;

  function getThreadCache() {
    try {
      const raw = localStorage.getItem(THREAD_CACHE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_e) {
      return {};
    }
  }

  function cacheThreadReply(childId, parentId, signature) {
    try {
      const map = getThreadCache();
      if (childId) map[childId] = parentId;
      if (signature) map[signature] = parentId;
      localStorage.setItem(THREAD_CACHE_KEY, JSON.stringify(map));
    } catch (_e) {}
  }

  function buildCommentTree(flatList) {
    const commentMap = new Map();
    const rootComments = [];
    const threadCache = getThreadCache();

    flatList.forEach((comment, idx) => {
      const cleanAuthor = String(comment.author || "").trim();
      const cleanBody = String(comment.body || "").trim();
      const signature = `${cleanAuthor}_${cleanBody}`;

      const rawId = comment.comment_id || comment.commentId || comment.id;
      const commentId = rawId
        ? String(rawId).trim()
        : comment.timestamp
          ? `c_${comment.timestamp}_${cleanAuthor.replace(/\W/g, "")}`
          : `c_row_${idx}`;

      const rawParent = comment.parent_id ?? comment.parentId;
      let parentId =
        rawParent && rawParent !== "null" && rawParent !== "undefined"
          ? String(rawParent).trim()
          : "";

      if (!parentId) {
        if (threadCache[commentId]) {
          parentId = String(threadCache[commentId]).trim();
        } else if (threadCache[signature]) {
          parentId = String(threadCache[signature]).trim();
        }
      }

      commentMap.set(commentId, {
        ...comment,
        commentId,
        parentId,
        createdAt: comment.created_at || comment.timestamp,
        children: [],
      });
    });

    commentMap.forEach((comment) => {
      if (comment.parentId && commentMap.has(comment.parentId)) {
        commentMap.get(comment.parentId).children.push(comment);
      } else {
        rootComments.push(comment);
      }
    });

    return rootComments;
  }

  function createCommentCard(comment, isReply, onSubmitComment) {
    const card = document.createElement("div");
    card.className = "comment-card" + (isReply ? " is-reply" : "");
    card.dataset.commentId = comment.commentId;

    const initials = getInitials(comment.author);
    const avatarColor = getAvatarColor(comment.author);
    const formattedDate = formatDate(comment.createdAt);

    const cardContent = document.createElement("div");
    cardContent.className = "comment-content";

    cardContent.innerHTML = `
      <div class="comment-header">
        <span class="comment-author">${escapeHTML(comment.author)}</span>
        <span class="comment-date">${escapeHTML(formattedDate)}</span>
      </div>
      <div class="comment-body">${escapeHTML(comment.body)}</div>
    `;

    const actionsBar = document.createElement("div");
    actionsBar.className = "comment-actions";

    const replyBtn = document.createElement("button");
    replyBtn.type = "button";
    replyBtn.className = "comment-reply-btn";
    replyBtn.textContent = "Reply";
    actionsBar.appendChild(replyBtn);

    const hasReplies = comment.children && comment.children.length > 0;
    const replyCount = hasReplies ? comment.children.length : 0;
    let toggleBtn = null;

    if (hasReplies) {
      toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.className = "reply-toggle-btn";
      toggleBtn.textContent =
        replyCount > 2 ? `View replies (${replyCount})` : "Hide replies";
      actionsBar.appendChild(toggleBtn);
    }

    cardContent.appendChild(actionsBar);

    const replyFormContainer = document.createElement("div");
    replyFormContainer.className = "reply-form-container";
    replyFormContainer.style.display = "none";

    const currentSavedName = getSavedName();

    replyFormContainer.innerHTML = `
      <form class="comment-form reply-form">
        <div class="comment-honeypot" aria-hidden="true">
          <label>Website</label>
          <input type="text" class="reply-honeypot-input" name="website" tabindex="-1" autocomplete="off" />
        </div>
        <div class="comment-form-group">
          <label>Name <span class="required">*</span></label>
          <input type="text" class="reply-author-input" placeholder="Your name" required maxlength="50" value="${escapeHTML(currentSavedName)}" />
        </div>
        <div class="comment-form-group reply-body-group">
          <label>Message <span class="required">*</span></label>
          <textarea class="reply-body-input" placeholder="Write your reply..." required maxlength="1000"></textarea>
        </div>
        <div class="reply-form-actions">
          <button type="submit" class="reply-submit-btn">Submit Reply</button>
          <button type="button" class="reply-cancel-btn">Cancel</button>
        </div>
      </form>
    `;

    cardContent.appendChild(replyFormContainer);

    const honeypotInput = replyFormContainer.querySelector(
      ".reply-honeypot-input",
    );
    const authorInput = replyFormContainer.querySelector(".reply-author-input");
    const bodyInput = replyFormContainer.querySelector(".reply-body-input");
    const cancelBtn = replyFormContainer.querySelector(".reply-cancel-btn");
    const replyForm = replyFormContainer.querySelector("form");

    replyBtn.addEventListener("click", () => {
      const isVisible = replyFormContainer.style.display !== "none";
      if (isVisible) {
        replyFormContainer.style.display = "none";
      } else {
        replyFormContainer.style.display = "block";
        const latestName = getSavedName();
        if (authorInput && !authorInput.value && latestName) {
          authorInput.value = latestName;
        }
        if (authorInput && !authorInput.value) {
          authorInput.focus();
        } else if (bodyInput) {
          bodyInput.focus();
        }
      }
    });

    if (cancelBtn) {
      cancelBtn.addEventListener("click", () => {
        replyFormContainer.style.display = "none";
      });
    }

    const repliesContainer = document.createElement("div");
    repliesContainer.className = "comment-replies";
    if (replyCount > 2) {
      repliesContainer.classList.add("collapsed");
    }

    if (toggleBtn) {
      toggleBtn.addEventListener("click", () => {
        const isCollapsed = repliesContainer.classList.contains("collapsed");
        if (isCollapsed) {
          repliesContainer.classList.remove("collapsed");
          toggleBtn.textContent = "Hide replies";
        } else {
          repliesContainer.classList.add("collapsed");
          toggleBtn.textContent = `View replies (${comment.children.length})`;
        }
      });
    }

    if (replyForm) {
      replyForm.addEventListener("submit", (e) => {
        e.preventDefault();

        // Honeypot spam trap: silently ignore bot submissions
        if (honeypotInput && honeypotInput.value.trim() !== "") {
          if (bodyInput) bodyInput.value = "";
          replyFormContainer.style.display = "none";
          return;
        }

        const submitBtn = replyForm.querySelector(".reply-submit-btn");
        const author = authorInput ? authorInput.value.trim() : "";
        const body = bodyInput ? bodyInput.value.trim() : "";

        if (!author) {
          if (authorInput) authorInput.focus();
          return;
        }

        if (!body) {
          if (bodyInput) bodyInput.focus();
          return;
        }

        saveName(author);

        const replyCommentData = {
          comment_id: generateCommentId(),
          parent_id: comment.commentId,
          author,
          body,
          created_at: new Date().toISOString(),
        };

        cacheThreadReply(
          replyCommentData.comment_id,
          comment.commentId,
          `${author}_${body}`,
        );

        onSubmitComment(replyCommentData, submitBtn, () => {
          if (bodyInput) bodyInput.value = "";
          replyFormContainer.style.display = "none";
        });
      });
    }

    if (hasReplies) {
      comment.children.forEach((child) => {
        const childCard = createCommentCard(child, true, onSubmitComment);
        repliesContainer.appendChild(childCard);
      });
    }

    cardContent.appendChild(repliesContainer);

    card.innerHTML = `
      <div class="comment-avatar" style="background-color: ${avatarColor};" aria-hidden="true">
        ${escapeHTML(initials)}
      </div>
    `;
    card.appendChild(cardContent);

    return card;
  }

  function renderComments(commentsList, listContainerId, onSubmitComment) {
    const listContainer = document.getElementById(listContainerId);
    if (!listContainer) return;

    listContainer.innerHTML = "";

    if (!commentsList || commentsList.length === 0) {
      listContainer.innerHTML =
        '<p class="no-comments">No comments yet. Be the first to comment!</p>';
      return;
    }

    const tree = buildCommentTree(commentsList);

    if (tree.length === 0) {
      listContainer.innerHTML =
        '<p class="no-comments">No comments yet. Be the first to comment!</p>';
      return;
    }

    tree.forEach((rootComment) => {
      const card = createCommentCard(rootComment, false, onSubmitComment);
      listContainer.appendChild(card);
    });
  }

  function setupUI() {
    const savedName = getSavedName();

    commentsSection.innerHTML = `
      <hr />
      <h2>Comments</h2>
      <div id="comments-list" class="comments-list">
        <p class="no-comments">Loading comments...</p>
      </div>

      <form id="comment-form" class="comment-form">
        <h3>Leave a Comment</h3>
        <div class="comment-honeypot" aria-hidden="true">
          <label for="comment-website">Website</label>
          <input type="text" id="comment-website" name="website" tabindex="-1" autocomplete="off" />
        </div>
        <div class="comment-form-group">
          <label for="comment-author">Name <span class="required">*</span></label>
          <input type="text" id="comment-author" placeholder="Your name" required maxlength="50" value="${escapeHTML(savedName)}" />
        </div>
        <div class="comment-form-group">
          <label for="comment-body-input">Message <span class="required">*</span></label>
          <textarea id="comment-body-input" placeholder="Join the discussion..." required maxlength="1000"></textarea>
        </div>
        <button type="submit" id="comment-submit-btn">Submit Comment</button>
      </form>
    `;
  }

  setupUI();

  let activeComments = [];

  function resetSubmitBtn(submitBtn) {
    if (!submitBtn) return;
    submitBtn.disabled = false;
    submitBtn.textContent =
      submitBtn.classList && submitBtn.classList.contains("reply-submit-btn")
        ? "Submit Reply"
        : "Submit Comment";
  }

  function handleActiveSubmit(commentData, submitBtn, onComplete) {
    const isDuplicate = activeComments.some(
      (c) =>
        String(c.author || "")
          .trim()
          .toLowerCase() === commentData.author.toLowerCase() &&
        String(c.body || "").trim() === commentData.body.trim() &&
        String(c.parent_id || "") === String(commentData.parent_id || ""),
    );
    if (isDuplicate) {
      alert("You have already posted this exact comment!");
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Posting...";
    }

    const payload = {
      comment_id: commentData.comment_id || generateCommentId(),
      parent_id: commentData.parent_id || null,
      page_id: pageId,
      author: commentData.author,
      body: commentData.body,
      approved: true,
    };

    fetch(COMMENTS_ENDPOINT, {
      method: "POST",
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify(payload),
    })
      .then(async (res) => {
        if (res.status === 409) {
          throw Object.assign(new Error("Duplicate comment"), {
            code: "DUPLICATE",
          });
        }
        if (!res.ok) {
          const text = await res.text();
          throw new Error(`HTTP ${res.status}: ${text}`);
        }
        const inserted = await res.json();
        const savedRow =
          Array.isArray(inserted) && inserted[0]
            ? inserted[0]
            : { ...payload, created_at: new Date().toISOString() };

        activeComments.push(savedRow);
        renderComments(activeComments, "comments-list", handleActiveSubmit);
        if (onComplete) onComplete();
        resetSubmitBtn(submitBtn);
      })
      .catch((err) => {
        if (err && err.code === "DUPLICATE") {
          alert("You have already posted this exact comment!");
        } else {
          console.error("Failed to submit comment:", err);
          alert("Failed to submit comment. Please try again.");
        }
        resetSubmitBtn(submitBtn);
      });
  }

  function fetchComments() {
    const url =
      `${COMMENTS_ENDPOINT}?page_id=eq.${encodeURIComponent(pageId)}` +
      `&approved=is.true&select=comment_id,parent_id,author,body,created_at&order=created_at.asc`;

    fetch(url, {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
      },
    })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        activeComments = Array.isArray(data) ? data : [];
        renderComments(activeComments, "comments-list", handleActiveSubmit);
      })
      .catch((err) => {
        console.error("Failed to load comments from Supabase:", err);
        const listEl = document.getElementById("comments-list");
        if (listEl) {
          listEl.innerHTML =
            '<p class="no-comments" style="color: #d35400;">Failed to load comments from the database.</p>';
        }
      });
  }

  fetchComments();

  const commentForm = document.getElementById("comment-form");
  const submitBtn = document.getElementById("comment-submit-btn");

  if (commentForm) {
    commentForm.addEventListener("submit", function (e) {
      e.preventDefault();

      const honeypotInput = document.getElementById("comment-website");
      const authorInput = document.getElementById("comment-author");
      const bodyInput = document.getElementById("comment-body-input");

      // Honeypot spam trap: silently ignore bot submissions
      if (honeypotInput && honeypotInput.value.trim() !== "") {
        if (bodyInput) bodyInput.value = "";
        return;
      }

      const author = authorInput ? authorInput.value.trim() : "";
      const body = bodyInput ? bodyInput.value.trim() : "";

      if (!author) {
        if (authorInput) authorInput.focus();
        return;
      }

      if (!body) {
        if (bodyInput) bodyInput.focus();
        return;
      }

      saveName(author);

      const newComment = {
        comment_id: generateCommentId(),
        parent_id: null,
        author,
        body,
        created_at: new Date().toISOString(),
      };

      handleActiveSubmit(newComment, submitBtn, () => {
        if (bodyInput) bodyInput.value = "";
      });
    });
  }
})();
