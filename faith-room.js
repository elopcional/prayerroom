
// =====================================
// 2. PRAYER ROOM APPLICATION
// =====================================
import { supabase } from "./supabase.js";

let editingEntryId = null;
let entriesCache = [];

const $ = (id) => document.getElementById(id);

const authSection = $("authSection");
const roomSection = $("roomSection");
const authForm = $("authForm");
const authMessage = $("authMessage");
const entryForm = $("entryForm");
const entryMessage = $("entryMessage");
const feed = $("feed");
const feedMessage = $("feedMessage");
const notificationWrap = $("notificationWrap");
const bellButton = $("bellButton");
const notificationPanel = $("notificationPanel");
const notificationList = $("notificationList");
const notificationCount = $("notificationCount");

// Continue with the rest of your existing code below...


let currentUser = null;
let roomChannel = null;
let notificationChannel = null;
let knownNotificationIds = new Set();

async function testConnection() {

    const { data: { session } } =
        await supabase.auth.getSession();

    if (!session) {
        console.log("Please sign in before testing the database.");
        return;
    }

    console.log("Testing authenticated Supabase connection...");

    const { data, error } = await supabase
        .from("faith_entries")
        .select("*")
        .limit(5);

    if (error) {
        console.error("DATABASE ERROR:", error);
        return;
    }

    console.log("SUPABASE DATABASE CONNECTION SUCCESSFUL!");
    console.log("Prayer entries:", data);
}

const ENTRY_LABELS = {
  prayer: "Prayer request",
  bible_reflection: "Bible reflection",
  gratitude: "Gratitude",
  testimony: "Testimony",
  message: "Personal message"
};

function setMessage(element, message, type = "") {
  element.textContent = message;
  element.className = `form-hint ${type}`;
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium", timeStyle: "short"
  }).format(new Date(value));
}

function displayName() {
  const entered = $("authorName").value.trim();
  return entered || currentUser?.email?.split("@")[0] || "Room member";
}

async function showRoom(user) {
  currentUser = user;

    // Test Supabase database connection
    await testConnection();

    authSection.hidden = true;
    roomSection.hidden = false;
    notificationWrap.hidden = false;

    $("signedInLabel").hidden = false;
    $("signedInLabel").textContent = user.email || "Signed in";

    $("signOutButton").hidden = false;

    await loadFeed();
    await loadNotifications();

    subscribeToChanges();
}

function showSignedOut() {
  currentUser = null;
  authSection.hidden = false;
  roomSection.hidden = true;
  notificationWrap.hidden = true;
  $("signedInLabel").hidden = true;
  $("signOutButton").hidden = true;
  notificationPanel.hidden = true;
  if (roomChannel) supabase.removeChannel(roomChannel);
  if (notificationChannel) supabase.removeChannel(notificationChannel);
  roomChannel = null;
  notificationChannel = null;
}

async function handleAuth(mode) {
  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;
  setMessage(authMessage, "");

  if (!email || !password) {
    setMessage(authMessage, "Enter your email and password.", "error");
    return;
  }

  $("signInButton").disabled = true;
  $("signUpButton").disabled = true;

  try {
    let result;
    if (mode === "signup") {
      result = await supabase.auth.signUp({ email, password });
      if (result.error) throw result.error;
      if (result.data.session) {
        await showRoom(result.data.user);
      } else {
        setMessage(authMessage, "Account created. Check your email to confirm your address, then sign in.", "success");
      }
} else {
  result = await supabase.auth.signInWithPassword({ email, password });
  if (result.error) throw result.error;

  window.location.replace("./shared-space.html");
}

  } catch (error) {
    setMessage(authMessage, error.message || "Authentication failed.", "error");
  } finally {
    $("signInButton").disabled = false;
    $("signUpButton").disabled = false;
  }
}

authForm.addEventListener("submit", event => {
  event.preventDefault();
  handleAuth("signin");
});
$("signUpButton").addEventListener("click", () => handleAuth("signup"));

$("signOutButton").addEventListener("click", async () => {
  const { error } = await supabase.auth.signOut();
  if (error) setMessage(authMessage, error.message, "error");
  else showSignedOut();
});


entryForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!currentUser) return;

  const payload = {
    author_name: displayName(),
    title: $("entryTitle").value.trim(),
    content: $("entryContent").value.trim(),
    entry_type: $("entryType").value,
    verse_reference: $("verseReference").value.trim() || null
  };

  if (!payload.title || !payload.content) {
    setMessage(entryMessage, "Please add a title and your message.", "error");
    return;
  }

  $("publishButton").disabled = true;

  try {
    if (editingEntryId) {
      // Update an existing entry
      const { data, error } = await supabase
        .from("faith_entries")
        .update(payload)
        .eq("id", editingEntryId)
       .eq("user_id", currentUser.id)
        .select("id");

      if (error) throw error;

      if (!data || data.length === 0) {
        throw new Error("You are not authorized to edit this post.");
      }

      editingEntryId = null;
      $("publishButton").textContent = "Share with us ♡";

      setMessage(entryMessage, "Your changes have been saved. ♡", "success");

    } else {
      // Publish a new entry
      const { error } = await supabase
        .from("faith_entries")
        .insert({
          ...payload,
          user_id: currentUser.id,
          created_by: currentUser.id
        });

      if (error) throw error;

      setMessage(entryMessage, "Your post has been shared. ♡", "success");
    }

    entryForm.reset();
    await loadFeed();
    await loadNotifications();

  } catch (error) {
    setMessage(entryMessage, error.message || "Could not save your post.", "error");

  } finally {
    $("publishButton").disabled = false;
  }
});


document.addEventListener("click", event => {
  const editButton = event.target.closest("[data-edit-entry]");
  if (!editButton) return;

  const entryId = editButton.dataset.editEntry;

  const entry = entriesCache.find(
    item => String(item.id) === String(entryId)
  );

  if (!entry) {
    console.error("Entry not found:", entryId);
    return;
  }

  editingEntryId = entry.id;

  $("entryTitle").value = entry.title || "";
  $("entryContent").value = entry.content || "";
  $("entryType").value = entry.entry_type || "";
  $("verseReference").value = entry.verse_reference || "";

  $("publishButton").textContent = "Update Entry ♡";

  setMessage(entryMessage, "Editing your entry...", "success");

  entryForm.scrollIntoView({
    behavior: "smooth",
    block: "center"
  });
});


$("refreshButton").addEventListener("click", async () => {
  await loadFeed();
  await loadNotifications();
});

async function loadFeed() {
  feed.innerHTML = '<div class="loading-card">Loading your shared prayer room…</div>';
  feedMessage.textContent = "";

  try {
    const { data: entries, error } = await supabase
      .from("faith_entries")
      .select("id, user_id, created_by, author_name, title, content, entry_type, verse_reference, created_at")
      .order("created_at", { ascending: false });

  if (error) throw error;

entriesCache = entries || [];

if (!entriesCache.length) {
  feed.innerHTML = '<div class="loading-card">Your prayer wall is ready. Share the first prayer, reflection, or message.</div>';
  return;
}

    const ids = entriesCache.map(entry => entry.id);
    const { data: comments, error: commentError } = await supabase
      .from("faith_comments")
      .select("id, post_id, user_id, created_by, author_name, content, created_at")
      .in("post_id", ids)
      .order("created_at", { ascending: true });

    if (commentError) throw commentError;

    const grouped = new Map();
    (comments || []).forEach(comment => {
      if (!grouped.has(String(comment.post_id))) grouped.set(String(comment.post_id), []);
      grouped.get(String(comment.post_id)).push(comment);
    });
feed.innerHTML = entriesCache.map(entry =>
  renderEntry(entry, grouped.get(String(entry.id)) || [])
).join("");

  } catch (error) {
    feed.innerHTML = "";
    setMessage(feedMessage, `Could not load the prayer wall: ${error.message}`, "error");
  }
}

function renderEntry(entry, comments, reactionsByComment = new Map()) {
  const label = ENTRY_LABELS[entry.entry_type] || "Shared post";

  const commentsHTML = comments.map(comment => {
    const isOwner = currentUser &&
      (comment.user_id === currentUser.id ||
       comment.created_by === currentUser.id);

    const reactions = reactionsByComment.get(String(comment.id)) || [];

    return `
      <div class="comment" data-comment-id="${escapeHTML(comment.id)}">

        <strong>${escapeHTML(comment.author_name || "Member")}</strong>

        <p class="comment-content">${escapeHTML(comment.content)}</p>

        <time>${formatDate(comment.created_at)}</time>

        <div class="faith-comment-reactions">
          ${FAITH_REACTIONS.map(reaction => {
            const matchingReactions = reactions.filter(
              item => item.reaction_type === reaction.type
            );

            const count = matchingReactions.length;

            const hasReacted = matchingReactions.some(
              item => item.user_id === currentUser?.id
            );

            return `
              <button
                type="button"
                class="faith-comment-reaction ${hasReacted ? "active" : ""}"
                data-comment-id="${escapeHTML(comment.id)}"
                data-reaction-type="${reaction.type}"
                aria-label="${reaction.label}"
                aria-pressed="${hasReacted}">
                ${reaction.emoji}
                <span>${count}</span>
              </button>
            `;
          }).join("")}
        </div>

        ${isOwner ? `
          <div class="comment-actions">
            <button
              type="button"
              class="comment-edit-button"
              data-comment-id="${escapeHTML(comment.id)}">
              Edit
            </button>

            <button
              type="button"
              class="comment-delete-button"
              data-comment-id="${escapeHTML(comment.id)}">
              Delete
            </button>
          </div>
        ` : ""}

      </div>
    `;
  }).join("");

  return `
    <article class="post-card" id="entry-${escapeHTML(entry.id)}">

      <div class="post-top">
        <div>
          <span class="post-type">${escapeHTML(label)}</span>
          <h3>${escapeHTML(entry.title)}</h3>
        </div>

        ${currentUser && entry.user_id === currentUser.id ? `
          <div class="post-actions">
            <button
              type="button"
              class="button button-small"
              data-edit-entry="${escapeHTML(entry.id)}">
              Edit
            </button>

            <button
              type="button"
              class="button button-small button-danger"
              data-delete-entry="${escapeHTML(entry.id)}">
              Delete
            </button>
          </div>
        ` : ""}
      </div>

      <p class="post-content">${escapeHTML(entry.content)}</p>

      ${entry.verse_reference
        ? `<p class="verse-tag">📖 ${escapeHTML(entry.verse_reference)}</p>`
        : ""}

      <div class="post-meta">
        Shared by ${escapeHTML(entry.author_name || "Member")} · ${formatDate(entry.created_at)}
      </div>

      <section class="comment-area">
        <strong class="small">Comments (${comments.length})</strong>

        <div>
          ${commentsHTML || '<p class="muted small">No comments yet. Leave an encouraging word.</p>'}
        </div>

        <form class="comment-form" data-entry-id="${escapeHTML(entry.id)}">
          <input
            name="comment"
            maxlength="3000"
            required
            placeholder="Write a comment or encouragement…"
            aria-label="Write a comment">

          <button class="button button-small" type="submit">Comment</button>
        </form>
      </section>
    </article>
  `;
}



feed.addEventListener("submit", async event => {
  const form = event.target.closest(".comment-form");
  if (!form) return;

  event.preventDefault();

  if (!currentUser) return;

  const input = form.elements.comment;
  const content = input.value.trim();
  if (!content) return;

  const button = form.querySelector("button");
  button.disabled = true;

  try {
    const { error } = await supabase
      .from("faith_comments")
      .insert({
        post_id: Number(form.dataset.entryId),
        user_id: currentUser.id,
        author_name:
          $("authorName").value.trim() ||
          currentUser.email?.split("@")[0] ||
          "Room member",
        content
      });

    if (error) throw error;

    input.value = "";

    await loadFeed();
    await loadNotifications();

  } catch (error) {
    setMessage(
      feedMessage,
      `Could not add comment: ${error.message}`,
      "error"
    );

  } finally {
    button.disabled = false;
  }
});


feed.addEventListener("click", async event => {
  if (!currentUser) return;

  // EDIT COMMENT
  const editButton = event.target.closest(".comment-edit-button");

  if (editButton) {
    const commentId = editButton.dataset.commentId;
    const commentElement = editButton.closest(".comment");

    const currentContent = commentElement
      .querySelector(".comment-content")
      .textContent;

    const newContent = prompt("Edit your comment:", currentContent);

    if (newContent === null) return;

    const content = newContent.trim();

    if (!content) {
      alert("Comment cannot be empty.");
      return;
    }

    editButton.disabled = true;

    try {
      const { error } = await supabase
        .from("faith_comments")
        .update({ content })
        .eq("id", commentId)
       .eq("user_id", currentUser.id);

      if (error) throw error;

      await loadFeed();
    } catch (error) {
      setMessage(
        feedMessage,
        `Could not edit comment: ${error.message}`,
        "error"
      );
    } finally {
      editButton.disabled = false;
    }

    return;
  }

  // DELETE COMMENT

  const deleteButton = event.target.closest(".comment-delete-button");

  if (deleteButton) {
    const commentId = deleteButton.dataset.commentId;

    const confirmed = confirm(
      "Are you sure you want to delete this comment?"
    );

    if (!confirmed) return;

    deleteButton.disabled = true;

    try {
      const { error } = await supabase
        .from("faith_comments")
        .delete()
        .eq("id", commentId)
        .eq("user_id", currentUser.id);

      if (error) throw error;

      await loadFeed();
    } catch (error) {
      setMessage(
        feedMessage,
        `Could not delete comment: ${error.message}`,
        "error"
      );
    } finally {
      deleteButton.disabled = false;
    }
  }
});


async function loadNotifications() {
  if (!currentUser) return;
  try {
    const { data, error } = await supabase
      .from("prayer_notifications")
      .select("id, actor_id, notification_type, message, is_read, created_at, entry_id, comment_id")
      .eq("recipient_id", currentUser.id)
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) throw error;

    const notifications = data || [];
    const unread = notifications.filter(item => !item.is_read);
    notificationCount.hidden = unread.length === 0;
    notificationCount.textContent = unread.length > 9 ? "9+" : String(unread.length);

    if (!notifications.length) {
      notificationList.innerHTML = '<p class="muted small">No notifications yet. New posts and comments from your partner will appear here.</p>';
      return;
    }

    notificationList.innerHTML = notifications.map(item => `
      <button class="notification-item ${item.is_read ? "" : "unread"}" type="button"
        data-id="${item.id}" data-entry-id="${item.entry_id || ""}">
        <strong>${escapeHTML(item.message)}</strong>
        <span>${item.is_read ? "Read" : "Unread"} · ${formatDate(item.created_at)}</span>
      </button>
    `).join("");
  } catch (error) {
    notificationList.innerHTML = `<p class="muted small">Notifications unavailable: ${escapeHTML(error.message)}</p>`;
  }
}

bellButton.addEventListener("click", () => {
  notificationPanel.hidden = !notificationPanel.hidden;
  bellButton.setAttribute("aria-expanded", String(!notificationPanel.hidden));
});

document.addEventListener("click", event => {
  if (!event.target.closest("#notificationWrap")) {
    notificationPanel.hidden = true;
    bellButton.setAttribute("aria-expanded", "false");
  }
});

notificationList.addEventListener("click", async event => {
  const item = event.target.closest(".notification-item");
  if (!item) return;
  const id = Number(item.dataset.id);
  const entryId = item.dataset.entryId;

  const { error } = await supabase
    .from("prayer_notifications")
    .update({ is_read: true })
    .eq("id", id)
    .eq("recipient_id", currentUser.id);

  if (error) {
    setMessage(feedMessage, `Could not mark notification as read: ${error.message}`, "error");
    return;
  }

  notificationPanel.hidden = true;
  await loadNotifications();

  if (entryId) {
    const target = document.getElementById(`entry-${entryId}`);
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
    target?.classList.add("highlight-post");
    setTimeout(() => target?.classList.remove("highlight-post"), 1600);
  }
});

$("markAllReadButton").addEventListener("click", async () => {
  if (!currentUser) return;
  const { error } = await supabase
    .from("prayer_notifications")
    .update({ is_read: true })
    .eq("recipient_id", currentUser.id)
    .eq("is_read", false);

  if (error) setMessage(feedMessage, error.message, "error");
  await loadNotifications();
});

function subscribeToChanges() {
  if (roomChannel) supabase.removeChannel(roomChannel);
  if (notificationChannel) supabase.removeChannel(notificationChannel);

  roomChannel = supabase.channel("faith-room-live")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "faith_entries" }, () => {
      loadFeed();
      loadNotifications();
    })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "faith_comments" }, () => {
      loadFeed();
      loadNotifications();
    })
    .subscribe();

  notificationChannel = supabase.channel(`prayer-notifications-${currentUser.id}`)
    .on("postgres_changes", {
      event: "INSERT", schema: "public", table: "prayer_notifications",
      filter: `recipient_id=eq.${currentUser.id}`
    }, payload => {
      loadNotifications();
      if (payload.new?.id) {
        // Browser notification is optional and only appears after permission is granted.
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification("Our Prayer Room", { body: payload.new.message });
        }
      }
    })
    .subscribe();
}

async function initialize() {
  const { data: { session }, error } = await supabase.auth.getSession();

  if (error) {
    setMessage(authMessage, error.message, "error");
    return;
  }

  if (session?.user) {
    window.location.replace("./shared-space.html");
    return;
  }

  showSignedOut();

  supabase.auth.onAuthStateChange((_event, session) => {
    if (session?.user) {
      window.location.replace("./shared-space.html");
    } else {
      showSignedOut();
    }
  });
}

initialize();

// Ask for browser notification permission only after the user explicitly clicks the bell.
bellButton.addEventListener("dblclick", async () => {
  if ("Notification" in window && Notification.permission === "default") {
    await Notification.requestPermission();
  }
});