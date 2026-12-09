import { supabase } from "./supabase.js";

let currentUser = null;
let editingEntryId = null;
let entriesCache = [];
let notificationTableAvailable = true;
let roomChannel = null;
let notificationChannel = null;
let presenceChannel = null;
let presenceProfiles = [];
let presenceVisits = [];

const ENTRY_LABELS = {
  message: "Personal message",
  prayer: "Prayer request",
  bible_reflection: "Bible reflection",
  gratitude: "Gratitude",
  testimony: "Testimony"
};
const FAITH_REACTIONS = [
  { type: "like", label: "Like", emoji: "👍" },
  { type: "dislike", label: "Dislike", emoji: "👎" },
  { type: "love", label: "Love", emoji: "❤️" },
  { type: "laugh", label: "Laugh", emoji: "😂" },
  { type: "cry", label: "Sad", emoji: "😢" },
  { type: "surprised", label: "Surprised", emoji: "😮" },
  { type: "angry", label: "Angry", emoji: "😡" }
];
function setMessage(message, type = "") {
  const element = $("globalMessage");

  if (!element) return;

  element.textContent = message;
  element.className = `global-message ${type}`;
}
function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}
function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}


function formatLastEntered(value) {
  if (!value) return "Last entered: Not yet recorded";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Last entered: Unknown";
  }

  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);

  const isYesterday = date.toDateString() === yesterday.toDateString();

  let dayLabel = new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium"
  }).format(date);

  if (isToday) dayLabel = "Today";
  if (isYesterday) dayLabel = "Yesterday";

  const timeLabel = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit"
  }).format(date);

  return `Last entered: ${dayLabel}, ${timeLabel}`;
}

function renderPresencePanel() {
  const container = $("presenceMembers");

  if (!container) return;

  const state = presenceChannel?.presenceState() || {};

  container.replaceChildren();

  for (const memberId of APPROVED_MEMBER_IDS) {
    const profile = presenceProfiles.find(
      item => item.user_id === memberId
    );

    const isOnline = Object.entries(state).some(([key, metas]) =>
      key === memberId ||
      (Array.isArray(metas) &&
        metas.some(meta => meta.user_id === memberId))
    );

    const name =
      profile?.display_name ||
      profile?.full_name ||
      (memberId === currentUser?.id
        ? currentUser.email
        : "Our member");

    const visit = presenceVisits.find(
      item => item.user_id === memberId
    );

    const card = document.createElement("article");
    card.className = "presence-member-card";

    const dot = document.createElement("span");
    dot.className = `presence-dot${isOnline ? " online" : ""}`;
    dot.setAttribute("aria-label", isOnline ? "Online" : "Offline");

    const info = document.createElement("div");
    info.className = "presence-member-info";

    const nameElement = document.createElement("strong");
    nameElement.className = "presence-member-name";
    nameElement.textContent = name;

    const status = document.createElement("span");
    status.className = `presence-status${isOnline ? " online" : ""}`;
    status.textContent = isOnline ? "Online now" : "Offline";

    const lastEntered = document.createElement("span");
    lastEntered.className = "presence-last-entered";
    lastEntered.textContent = formatLastEntered(
      visit?.last_entered_at
    );

    info.append(nameElement, status, lastEntered);
    card.append(dot, info);
    container.appendChild(card);
  }
}


async function loadPresenceData() {
  if (!currentUser) return;

  try {
    const [profilesResult, visitsResult] = await Promise.all([
      supabase
        .from("couple_profiles")
        .select("user_id, display_name, full_name"),

      supabase
        .from("room_visits")
        .select("user_id, last_entered_at")
    ]);

    if (profilesResult.error) throw profilesResult.error;
    if (visitsResult.error) throw visitsResult.error;

    presenceProfiles = profilesResult.data || [];
    presenceVisits = visitsResult.data || [];

    renderPresencePanel();

  } catch (error) {
    console.error("Could not load presence data:", error);
  }
}


async function recordRoomVisit() {
  if (!currentUser) return;

  const { error } = await supabase
    .from("room_visits")
    .upsert(
      {
        user_id: currentUser.id,
        last_entered_at: new Date().toISOString()
      },
      {
        onConflict: "user_id"
      }
    );

  if (error) {
    console.error("Could not record room visit:", error);
    throw error;
  }
}


async function subscribeToPresence() {
  if (!currentUser) return;

  if (presenceChannel) {
    await supabase.removeChannel(presenceChannel);
  }

  presenceChannel = supabase.channel("shared-space-presence", {
    config: {
      presence: {
        key: currentUser.id
      }
    }
  });

  presenceChannel
    .on("presence", { event: "sync" }, () => {
      renderPresencePanel();
    })
    .on("presence", { event: "join" }, () => {
      renderPresencePanel();
    })
    .on("presence", { event: "leave" }, () => {
      renderPresencePanel();
    })
    .subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        const { error } = await presenceChannel.track({
          user_id: currentUser.id,
          online_at: new Date().toISOString()
        });

        if (error) {
          console.error("Could not register live presence:", error);
        }

        renderPresencePanel();
      }
    });
}



const $ = (id) => document.getElementById(id);

const APPROVED_MEMBER_IDS = new Set([
  "2220ca7b-3042-4d16-bfcb-f492c03fdd52",
  "5ada8bcb-85ac-4708-81f6-0f12c0b6f6e6"
]);

const PROFILE_BUCKET = "profile-photos";

const profileFields = {
  full_name: "profileFullName",
 display_name: "profileDisplayNameInput",
  username: "profileUsername",
  bio: "profileBio",
  birthday: "profileBirthday",
  location: "profileLocation",
  occupation: "profileOccupation",
  hobbies: "profileHobbies",
  languages: "profileLanguages",
  favorite_verse: "profileVerse",
  favorite_quote: "profileQuote"
};

function setProfileMessage(message, type = "") {
  const element = document.getElementById("profileMessage");
  if (!element) return;

  element.textContent = message;
  element.className = type;
}

async function getProfilePhoto(path) {
  if (!path) return "";

  const { data, error } = await supabase.storage
    .from(PROFILE_BUCKET)
    .createSignedUrl(path, 3600);

  if (error) {
    console.error("Could not load profile photograph:", error);
    return "";
  }

  return data.signedUrl;
}

// NEW UPLOAD FUNCTION HERE
async function uploadProfilePhoto(file, photoType) {
  if (!file) return null;

  const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

  if (!allowedTypes.includes(file.type)) {
    throw new Error("Please select a JPG, PNG, or WebP image.");
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Each photograph must be smaller than 5 MB.");
  }

  const extension = file.name.split(".").pop().toLowerCase();
  const filePath = `${currentUser.id}/${photoType}-${Date.now()}.${extension}`;

  const { data, error } = await supabase.storage
    .from(PROFILE_BUCKET)
    .upload(filePath, file, {
      cacheControl: "3600",
      upsert: false
    });

  if (error) throw error;

  return data.path;
}


async function loadOurProfiles() {

  const container = document.getElementById("coupleProfiles");

  if (!container || !currentUser) return;

  container.textContent = "Loading our profiles...";

  try {
    const { data: profiles, error } = await supabase
      .from("couple_profiles")
      .select("*");

    if (error) throw error;

    const profileMap = new Map(
      (profiles || []).map(profile => [profile.user_id, profile])
    );

    container.replaceChildren();

    for (const memberId of APPROVED_MEMBER_IDS) {
      const profile = profileMap.get(memberId) || {};
      const isOwnProfile = memberId === currentUser.id;

      const card = document.createElement("article");
      card.className = "couple-profile-card";

      const cover = document.createElement("div");
      cover.className = "profile-cover";

     
if (profile.cover_path) {
  const coverUrl = await getProfilePhoto(profile.cover_path);

  if (coverUrl) {
    cover.style.backgroundImage = `url("${coverUrl}")`;
    cover.style.cursor = "zoom-in";

    cover.addEventListener("click", () => {
      openMemoryLightbox(coverUrl, "Cover photograph");
    });
  }
}


      const avatar = document.createElement("img");
      avatar.className = "profile-avatar";
      avatar.alt = "Profile photograph";

     
if (profile.avatar_path) {
  const avatarUrl = await getProfilePhoto(profile.avatar_path);

  if (avatarUrl) {
    avatar.src = avatarUrl;
    avatar.style.cursor = "zoom-in";

    avatar.addEventListener("click", () => {
      openMemoryLightbox(avatarUrl, "Profile photograph");
    });
  }
}


      const name = document.createElement("h3");
      name.textContent =
        profile.display_name ||
        profile.full_name ||
        (isOwnProfile ? currentUser.email : "Our member");

      const username = document.createElement("p");
      username.className = "profile-username";
      username.textContent = profile.username
        ? `@${profile.username}`
        : "";

      const bio = document.createElement("p");
      bio.textContent = profile.bio || "A little introduction coming soon.";

      const details = document.createElement("div");
      details.className = "profile-details";

      const detailItems = [
        ["Birthday", profile.birthday],
        ["Location", profile.location],
        ["Occupation", profile.occupation],
        ["Hobbies", profile.hobbies],
        ["Languages", profile.languages],
        ["Favorite Bible verse", profile.favorite_verse],
        ["Favorite quote", profile.favorite_quote]
      ];

      for (const [label, value] of detailItems) {
        if (!value) continue;

        const line = document.createElement("p");
        const strong = document.createElement("strong");

        strong.textContent = `${label}: `;
        line.append(strong, document.createTextNode(value));
        details.appendChild(line);
      }

      const memberLabel = document.createElement("span");
      memberLabel.className = "profile-member-label";
      memberLabel.textContent = isOwnProfile
        ? "Your profile ♡"
        : "Our member ♡";

      card.append(
        cover,
        avatar,
        memberLabel,
        name,
        username,
        bio,
        details
      );

      container.appendChild(card);
    }

    const ownProfile = profileMap.get(currentUser.id);

    if (ownProfile) {
      for (const [column, elementId] of Object.entries(profileFields)) {
        const input = document.getElementById(elementId);

        if (input) {
          input.value = ownProfile[column] || "";
        }
      }
    }

  } catch (error) {
    console.error("Loading couple profiles failed:", error);
    container.textContent = "Could not load our profiles.";
  }
}


const profileForm = document.getElementById("profileForm");

if (profileForm) {
  profileForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    if (!currentUser) return;

    const saveButton = document.getElementById("saveProfileButton");
    const message = document.getElementById("profileMessage");

    saveButton.disabled = true;
    message.textContent = "Saving your profile...";

    try {
      // Collect text information.
      const profileData = {
        user_id: currentUser.id
      };

      for (const [column, elementId] of Object.entries(profileFields)) {
        const input = document.getElementById(elementId);

        if (input) {
          profileData[column] = input.value.trim() || null;
        }
      }

      // Keep existing photograph paths if no new photos are selected.
      const { data: existingProfile, error: fetchError } = await supabase
        .from("couple_profiles")
        .select("avatar_path, cover_path")
        .eq("user_id", currentUser.id)
        .maybeSingle();

      if (fetchError) throw fetchError;

      profileData.avatar_path = existingProfile?.avatar_path || null;
      profileData.cover_path = existingProfile?.cover_path || null;

      // Upload a new profile photograph if selected.
      const avatarInput = document.getElementById("profileAvatar");

      if (avatarInput?.files?.[0]) {
        profileData.avatar_path = await uploadProfilePhoto(
          avatarInput.files[0],
          "avatar"
        );
      }

      // Upload a new cover photograph if selected.
      const coverInput = document.getElementById("profileCover");

      if (coverInput?.files?.[0]) {
        profileData.cover_path = await uploadProfilePhoto(
          coverInput.files[0],
          "cover"
        );
      }

      // Save text and photograph paths.
      const { error } = await supabase
        .from("couple_profiles")
        .upsert(profileData, { onConflict: "user_id" });

      if (error) throw error;

      // Clear selected files after successful saving.
      if (avatarInput) avatarInput.value = "";
      if (coverInput) coverInput.value = "";

      message.textContent = "Your profile and photographs were saved successfully! ♡";

      await loadOurProfiles();

    } catch (error) {
      console.error("Saving profile failed:", error);
      message.textContent = `Could not save profile: ${error.message}`;

    } finally {
      saveButton.disabled = false;
    }
  });
}

function getDisplayName() {
  const inputName = $("authorName")?.value.trim();
  return inputName || currentUser?.email?.split("@")[0] || "Room member";
}

function setMemberDetails(user) {
  const name = user.email?.split("@")[0] || "Our member";
  const prettyName = name.charAt(0).toUpperCase() + name.slice(1);
  $("signedInLabel").textContent = user.email || "Signed in";
  $("profileName").textContent = prettyName;
  $("profileEmail").textContent = user.email || "";
  $("welcomeName").textContent = prettyName;
  $("profileAvatar").textContent = prettyName.charAt(0).toUpperCase();
  $("largeAvatar").textContent = prettyName.charAt(0).toUpperCase();
  $("profileDisplayName").textContent = prettyName;
  $("profileDisplayEmail").textContent = user.email || "";
}
function switchView(viewName) {
  document.querySelectorAll(".view").forEach(view => {
    view.classList.toggle("active", view.id === `view-${viewName}`);
  });

  document.querySelectorAll("[data-view]").forEach(button => {
    button.classList.toggle("active", button.dataset.view === viewName);
  });

  if (viewName === "notifications") loadNotifications(true);
  if (viewName === "prayers") renderPrayerFeed();
  if (viewName === "profile") loadOurProfiles();
  if (viewName === "memories") loadMemories();

  window.scrollTo({ top: 0, behavior: "smooth" });
}


async function loadMemoryComments(memoryPath, container) {
  container.replaceChildren();

  const heading = document.createElement("h4");
  heading.textContent = "Comments";
  container.appendChild(heading);

  // 1. Load comments
  const { data: comments, error } = await supabase
    .from("memory_comments")
    .select("*")
    .eq("memory_path", memoryPath)
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Loading photo comments failed:", error);
    const message = document.createElement("p");
    message.textContent = `Could not load comments: ${error.message}`;
    container.appendChild(message);
    return;
  }

  // 2. Load reactions belonging to these comments
  const commentIds = (comments || []).map(comment => comment.id);
  let reactions = [];

  if (commentIds.length) {
    const { data: reactionData, error: reactionError } = await supabase
      .from("memory_comment_reactions")
      .select("comment_id, user_id, reaction_type")
      .in("comment_id", commentIds);

    if (reactionError) {
      console.error("Loading memory comment reactions failed:", reactionError);
      const message = document.createElement("p");
      message.textContent = `Could not load reactions: ${reactionError.message}`;
      container.appendChild(message);
      return;
    }

    reactions = reactionData || [];

    console.log("Loaded Prayer Room comment IDs:", commentIds);
    console.log("Loaded Prayer Room reaction data:", reactionData);
  }

  // 3. Group reactions by comment
  const reactionsByComment = new Map();

  reactions.forEach(reaction => {
    const key = String(reaction.comment_id);

    if (!reactionsByComment.has(key)) {
      reactionsByComment.set(key, []);
    }

    reactionsByComment.get(key).push(reaction);
  });

  const list = document.createElement("div");
  list.className = "memory-comments-list";

  // 4. Display comments and their reactions
  for (const comment of comments || []) {
    const item = document.createElement("div");
    item.className = "memory-comment";

    const author = document.createElement("strong");
    author.textContent = comment.author_name || "Our member";

    const content = document.createElement("p");
    content.textContent = comment.content || "";

    const date = document.createElement("small");
    date.textContent = comment.created_at
      ? new Date(comment.created_at).toLocaleString()
      : "";

    item.append(author, content, date);

    // Reaction buttons
    const commentReactions =
      reactionsByComment.get(String(comment.id)) || [];

    const reactionContainer = document.createElement("div");
    reactionContainer.className = "memory-comment-reactions";

    FAITH_REACTIONS.forEach(reaction => {
      const matching = commentReactions.filter(
        item => item.reaction_type === reaction.type
      );

      const hasReacted = matching.some(
        item => item.user_id === currentUser?.id
      );

      const reactionButton = document.createElement("button");
      reactionButton.type = "button";
      reactionButton.className =
        `memory-comment-reaction ${hasReacted ? "active" : ""}`;

      reactionButton.dataset.commentId = comment.id;
      reactionButton.dataset.reactionType = reaction.type;
      reactionButton.setAttribute("aria-pressed", String(hasReacted));
      reactionButton.setAttribute("aria-label", reaction.label);

      reactionButton.innerHTML =
        `${reaction.emoji} <span>${matching.length}</span>`;

      reactionButton.addEventListener("click", async () => {
        if (!currentUser) {
          alert("Please sign in to react to a comment.");
          return;
        }

        reactionButton.disabled = true;

        try {
          const { data: existing, error: selectError } = await supabase
            .from("memory_comment_reactions")
            .select("reaction_type")
            .eq("comment_id", comment.id)
            .eq("user_id", currentUser.id)
            .maybeSingle();

          if (selectError) throw selectError;

          if (existing?.reaction_type === reaction.type) {
            // Clicking the same reaction removes it.
            const { error: deleteError } = await supabase
              .from("memory_comment_reactions")
              .delete()
              .eq("comment_id", comment.id)
              .eq("user_id", currentUser.id);

            if (deleteError) throw deleteError;

          } else {
            // Replace any previous reaction with the new one.
            if (existing) {
              const { error: removeError } = await supabase
                .from("memory_comment_reactions")
                .delete()
                .eq("comment_id", comment.id)
                .eq("user_id", currentUser.id);

              if (removeError) throw removeError;
            }

            const { error: insertError } = await supabase
              .from("memory_comment_reactions")
              .insert({
                comment_id: comment.id,
                user_id: currentUser.id,
                reaction_type: reaction.type
              });

            if (insertError) throw insertError;
          }

          await loadMemoryComments(memoryPath, container);

        } catch (error) {
          console.error("Saving memory comment reaction failed:", error);
          alert(`Could not save reaction: ${error.message}`);
          reactionButton.disabled = false;
        }
      });

      reactionContainer.appendChild(reactionButton);
    });

    item.appendChild(reactionContainer);

    // Only the author can delete their comment.
    if (currentUser && comment.user_id === currentUser.id) {
      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.textContent = "Delete";
      deleteButton.className = "button button-small button-danger";

      deleteButton.addEventListener("click", async () => {
        if (!confirm("Delete this comment?")) return;

        deleteButton.disabled = true;

        try {
          const { error } = await supabase
            .from("memory_comments")
            .delete()
            .eq("id", comment.id)
            .eq("user_id", currentUser.id);

          if (error) throw error;

          await loadMemoryComments(memoryPath, container);

        } catch (error) {
          console.error("Deleting comment failed:", error);
          alert(error.message);
          deleteButton.disabled = false;
        }
      });

      item.appendChild(deleteButton);
    }

    list.appendChild(item);
  }

  if (!comments || comments.length === 0) {
    const empty = document.createElement("p");
    empty.textContent = "No comments yet. Leave a little message ♡";
    list.appendChild(empty);
  }

  container.appendChild(list);

  // 5. Form for posting new comments
  const form = document.createElement("form");
  form.className = "memory-comment-form";

  const input = document.createElement("textarea");
  input.placeholder = "Write a comment...";
  input.required = true;
  input.maxLength = 1000;

  const button = document.createElement("button");
  button.type = "submit";
  button.textContent = "Post comment";
  button.className = "button button-small";

  form.append(input, button);

  form.addEventListener("submit", async event => {
    event.preventDefault();

    const content = input.value.trim();

    if (!content || !currentUser) return;

    button.disabled = true;

    try {
      const { error } = await supabase
        .from("memory_comments")
        .insert({
          memory_path: memoryPath,
          user_id: currentUser.id,
          author_name: getDisplayName(),
          content
        });

      if (error) throw error;

      await loadMemoryComments(memoryPath, container);

    } catch (error) {
      console.error("Posting comment failed:", error);
      alert(error.message);
      button.disabled = false;
    }
  });

  container.appendChild(form);
}


document.querySelectorAll("[data-view]").forEach(button => {
  button.addEventListener("click", () => switchView(button.dataset.view));
});
document.querySelectorAll("[data-go]").forEach(button => {
  button.addEventListener("click", () => switchView(button.dataset.go));
});

function renderComments(comments, reactionsByComment = new Map()) {
  return comments.map(comment => {
    const isOwner = currentUser && (
      comment.user_id === currentUser.id ||
      comment.created_by === currentUser.id
    );

    const reactions = reactionsByComment.get(String(comment.id)) || [];

    return `
      <div class="comment" data-comment-id="${escapeHTML(comment.id)}">

        <strong>${escapeHTML(comment.author_name || "Member")}</strong>

        <p class="comment-content">
          ${escapeHTML(comment.content)}
        </p>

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
}


function renderPost(entry, comments = [], reactionsByComment = new Map()) {
  const label = ENTRY_LABELS[entry.entry_type] || "Shared post";

  const isOwner = currentUser && (
    entry.user_id === currentUser.id ||
    entry.created_by === currentUser.id
  );

  return `
    <article class="post-card" id="entry-${escapeHTML(entry.id)}">
      <div class="post-top">
        <div>
          <span class="post-type">${escapeHTML(label)}</span>
          <h3>${escapeHTML(entry.title)}</h3>
        </div>

        ${isOwner ? `
          <div class="post-actions">
            <button class="button button-small"
              type="button"
              data-edit-entry="${escapeHTML(entry.id)}">
              Edit
            </button>
            <button class="button button-small button-danger"
              type="button"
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
${renderComments(comments, reactionsByComment) || '<p class="muted small">No comments yet. Leave an encouraging word.</p>'}
        </div>

        <form class="comment-form" data-entry-id="${escapeHTML(entry.id)}">
          <input name="comment" maxlength="3000" required
            placeholder="Write a comment or encouragement…"
            aria-label="Write a comment">
          <button class="button button-small" type="submit">Comment</button>
        </form>
      </section>
    </article>`;
}


async function loadEntries() {
  const { data, error } = await supabase
    .from("faith_entries")
    .select("id, created_by, author_name, title, content, entry_type, verse_reference, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) throw error;
  entriesCache = data || [];
  const ids = entriesCache.map(entry => entry.id);
  let comments = [];

  if (ids.length) {
    const result = await supabase
      .from("faith_comments")
      .select("id, post_id, user_id, created_by, author_name, content, created_at")
      .in("post_id", ids)
      .order("created_at", { ascending: true });
    if (result.error) throw result.error;
    comments = result.data || [];
  }

  const grouped = new Map();
  comments.forEach(comment => {
    const key = String(comment.post_id);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(comment);
  });

  const cards = entriesCache.map(entry => renderPost(entry, grouped.get(String(entry.id)) || []));
  $("postsFeed").innerHTML = cards.length ? cards.join("") : '<div class="loading-card">Nothing here yet. Share the first post with each other. ♡</div>';
  $("homeFeed").innerHTML = cards.length ? cards.slice(0, 4).join("") : '<div class="loading-card">Your shared space is ready for its first post. ♡</div>';
  renderPrayerFeed(grouped);
}

function renderPrayerFeed(groupedComments) {
  const prayerEntries = entriesCache.filter(entry => entry.entry_type !== "message");
  if (!prayerEntries.length) {
    $("prayerFeed").innerHTML = '<div class="loading-card">Your prayer journal is waiting for its first entry. ♡</div>';
    return;
  }

  if (groupedComments) {
    $("prayerFeed").innerHTML = prayerEntries.map(entry => renderPost(entry, groupedComments.get(String(entry.id)) || [])).join("");
    return;
  }

  // The feed is re-rendered from the comments already embedded in the full posts feed.
  // Refreshing from the database ensures comment counts remain current.
  loadPrayerEntriesOnly();
}


async function loadPrayerEntriesOnly() {
  console.log("STEP A: loadPrayerEntriesOnly STARTED");
  const ids = entriesCache
    .filter(entry => entry.entry_type !== "message")
    .map(entry => entry.id);

  if (!ids.length) {
    $("prayerFeed").innerHTML =
      '<div class="loading-card">Your prayer journal is waiting for its first entry. ♡</div>';
    return;
  }

  // 1. Load Prayer Room comments
  const { data: comments, error } = await supabase
    .from("faith_comments")
    .select("id, post_id, created_by, author_name, content, created_at, user_id")
    .in("post_id", ids)
    .order("created_at", { ascending: true });

  if (error) {
    setMessage(`Could not load prayer comments: ${error.message}`, "error");
    return;
  }

  // 2. Load reactions for those comments
  const commentIds = (comments || []).map(comment => comment.id);

  let reactions = [];

  if (commentIds.length) {
    const { data: reactionData, error: reactionError } = await supabase
      .from("faith_comment_reactions")
      .select("comment_id, user_id, reaction_type")
      .in("comment_id", commentIds);

    if (reactionError) {
      setMessage(`Could not load comment reactions: ${reactionError.message}`, "error");
      return;
    }

    reactions = reactionData || [];
  }

  // 3. Group comments by Prayer Room entry
  const grouped = new Map();

  (comments || []).forEach(comment => {
    const key = String(comment.post_id);

    if (!grouped.has(key)) {
      grouped.set(key, []);
    }

    grouped.get(key).push(comment);
  });

  // 4. Group reactions by comment
  const reactionsByComment = new Map();

  reactions.forEach(reaction => {
    const key = String(reaction.comment_id);

    if (!reactionsByComment.has(key)) {
      reactionsByComment.set(key, []);
    }

    reactionsByComment.get(key).push(reaction);
  });

  // TEMPORARY DEBUGGING
console.log("========== REACTION DIAGNOSTICS ==========");

console.log("Comment IDs:", commentIds);

console.log("Raw reactions from Supabase:", reactions);

console.log(
  "Reactions grouped by comment:",
  Object.fromEntries(reactionsByComment)
);

console.log(
  "Reactions for comment 7:",
  reactionsByComment.get("7") || []
);

console.log("==========================================");

  // 5. Render Prayer Room entries with comments and reactions
  $("prayerFeed").innerHTML = entriesCache
    .filter(entry => entry.entry_type !== "message")
    .map(entry =>
      renderPost(
        entry,
        grouped.get(String(entry.id)) || [],
        reactionsByComment
      )
    )
    .join("");
}


async function refreshAll() {
  $("postsFeed").innerHTML = '<div class="loading-card">Refreshing your posts…</div>';
  $("homeFeed").innerHTML = '<div class="loading-card">Refreshing…</div>';
  try {
    await loadEntries();
    await loadNotifications(true);
  } catch (error) {
    setMessage(`Could not load shared posts: ${error.message}`, "error");
    $("postsFeed").innerHTML = '<div class="loading-card">Posts could not be loaded. Check your Supabase table permissions.</div>';
  }
}

$("entryForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentUser) return;

  const payload = {
    author_name: getDisplayName(),
    title: $("entryTitle").value.trim(),
    content: $("entryContent").value.trim(),
    entry_type: $("entryType").value,
    verse_reference: $("verseReference").value.trim() || null
  };


  if (!payload.title || !payload.content) {
    $("entryMessage").textContent = "Please add a title and your thoughts.";
    $("entryMessage").className = "form-hint error";
    return;
  }

  const button = $("publishButton");
  button.disabled = true;

  try {
    if (editingEntryId) {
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
      button.textContent = "Share with us ♡";
      $("entryMessage").textContent = "Your changes have been saved. ♡";

    } else {
      const { error } = await supabase
        .from("faith_entries")
        .insert({
          ...payload,
          user_id: currentUser.id,
          created_by: currentUser.id
        });

      if (error) throw error;

      $("entryMessage").textContent = "Your post has been shared. ♡";
    }

    $("entryForm").reset();
    $("entryMessage").className = "form-hint success";
    await refreshAll();

  } catch (error) {
    $("entryMessage").textContent = `Could not save: ${error.message}`;
    $("entryMessage").className = "form-hint error";

  } finally {
    button.disabled = false;
  }
});
  
document.addEventListener("submit", async (event) => {
  const form = event.target.closest(".comment-form");
  if (!form) return;
  event.preventDefault();
  if (!currentUser) return;

  const content = form.elements.comment.value.trim();
  if (!content) return;
  const button = form.querySelector("button");
  button.disabled = true;

 
try {
  const { error } = await supabase.from("faith_comments").insert({
    post_id: Number(form.dataset.entryId),
    user_id: currentUser.id,
    author_name: getDisplayName(),
    content
  });

    if (error) throw error;
    await refreshAll();
  } catch (error) {
    setMessage(`Could not add comment: ${error.message}`, "error");
    button.disabled = false;
  }
});

$("refreshButton").addEventListener("click", refreshAll);

function notificationMarkup(item) {
  return `<button class="notification-item ${item.is_read ? "" : "unread"}" type="button"
    data-id="${escapeHTML(item.id)}" data-entry-id="${escapeHTML(item.entry_id || "")}">
    <strong>${escapeHTML(item.message || "There is a new update in your shared space.")}</strong>
    <span>${item.is_read ? "Read" : "Unread"} · ${formatDate(item.created_at)}</span>
  </button>`;
}

async function loadNotifications(renderFull = false) {
  if (!currentUser || !notificationTableAvailable) return;
  try {
    const { data, error } = await supabase
      .from("prayer_notifications")
      .select("id, actor_id, notification_type, message, is_read, created_at, entry_id, comment_id, recipient_id")
      .eq("recipient_id", currentUser.id)
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) {
      notificationTableAvailable = false;
      const unavailable = '<p class="muted small">Notifications need the prayer_notifications table and its access policies configured in Supabase.</p>';
      $("notificationList").innerHTML = unavailable;
      $("fullNotificationList").innerHTML = unavailable;
      $("notificationCount").hidden = true;
      return;
    }

    const notifications = data || [];
    const unread = notifications.filter(item => !item.is_read);
    $("notificationCount").hidden = unread.length === 0;
    $("notificationCount").textContent = unread.length > 9 ? "9+" : String(unread.length);

    const html = notifications.length
      ? notifications.map(notificationMarkup).join("")
      : '<p class="muted small empty-note">No notifications yet. New updates will appear here.</p>';
    $("notificationList").innerHTML = html;
    if (renderFull || $("view-notifications").classList.contains("active")) {
      $("fullNotificationList").innerHTML = html;
    }
  } catch (error) {
    setMessage(`Notifications unavailable: ${error.message}`, "error");
  }
}

async function markNotificationRead(item) {
  if (!currentUser || !notificationTableAvailable) return;
  const id = item.dataset.id;
  const { error } = await supabase.from("prayer_notifications")
    .update({ is_read: true })
    .eq("id", id)
    .eq("recipient_id", currentUser.id);
  if (error) {
    setMessage(`Could not mark notification as read: ${error.message}`, "error");
    return;
  }
  await loadNotifications(true);
  const entryId = item.dataset.entryId;
  if (entryId) {
    switchView("posts");
    setTimeout(() => {
      const target = document.getElementById(`entry-${entryId}`);
      target?.scrollIntoView({ behavior: "smooth", block: "center" });
      target?.classList.add("highlight-post");
      setTimeout(() => target?.classList.remove("highlight-post"), 1700);
    }, 100);
  }
}

document.addEventListener("click", async (event) => {
  const item = event.target.closest(".notification-item");
  if (item) await markNotificationRead(item);
});

// EDIT AND DELETE COMMENTS
document.addEventListener("click", async (event) => {

  // EDIT COMMENT
  const editButton = event.target.closest(".comment-edit-button");

  if (editButton) {
    const commentId = editButton.dataset.commentId;
    const commentElement = editButton.closest(".comment");

    const currentContent = commentElement
      ?.querySelector(".comment-content")?.textContent;

    if (!currentContent) return;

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

      await refreshAll();
      setMessage("Your comment has been updated. ♡", "success");

    } catch (error) {
      setMessage(`Could not edit comment: ${error.message}`, "error");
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

      await refreshAll();
      setMessage("Your comment has been deleted. ♡", "success");

    } catch (error) {
      setMessage(`Could not delete comment: ${error.message}`, "error");
      deleteButton.disabled = false;
    }
  }
});


$("markAllReadButton").addEventListener("click", async () => {
  if (!currentUser || !notificationTableAvailable) return;
  const { error } = await supabase.from("prayer_notifications")
    .update({ is_read: true })
    .eq("recipient_id", currentUser.id)
    .eq("is_read", false);
  if (error) setMessage(`Could not mark notifications as read: ${error.message}`, "error");
  await loadNotifications(true);
});

$("bellButton").addEventListener("click", () => {
  const panel = $("notificationPanel");
  panel.hidden = !panel.hidden;
  $("bellButton").setAttribute("aria-expanded", String(!panel.hidden));
  if (!panel.hidden) loadNotifications(true);
});

document.addEventListener("click", (event) => {
  if (!event.target.closest("#notificationWrap")) {
    $("notificationPanel").hidden = true;
    $("bellButton").setAttribute("aria-expanded", "false");
  }
});

$("bellButton").addEventListener("click", () => {
  const panel = $("notificationPanel");
  panel.hidden = !panel.hidden;
  $("bellButton").setAttribute("aria-expanded", String(!panel.hidden));
  if (!panel.hidden) loadNotifications(true);
});

document.addEventListener("click", (event) => {
  if (!event.target.closest("#notificationWrap")) {
    $("notificationPanel").hidden = true;
    $("bellButton").setAttribute("aria-expanded", "false");
  }
});

// ==================================
// FAITH ENTRIES: EDIT BUTTON
// PASTE THE NEW CODE HERE
// ==================================

document.addEventListener("click", (event) => {
  const editButton = event.target.closest("[data-edit-entry]");
  if (!editButton) return;

  const entryId = editButton.dataset.editEntry;

  const entry = entriesCache.find(
    (item) => String(item.id) === String(entryId)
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

  $("entryMessage").textContent = "Editing your entry...";
  $("entryMessage").className = "form-hint";

  $("entryForm").scrollIntoView({
    behavior: "smooth",
    block: "center"
  });
});


// ==========================================
// OUR MEMORIES: SUPABASE STORAGE
// Private bucket: memories
// ==========================================

const MEMORY_BUCKET = "memories";
const MEMORY_MAX_SIZE = 5 * 1024 * 1024;

const memoryForm = $("memoryUploadForm");
const memoryFilesInput = $("memoryFiles");
const memoryFileNames = $("memoryFileNames");
const memoryUploadButton = $("memoryUploadButton");
const memoryUploadMessage = $("memoryUploadMessage");
const memoriesGallery = $("memoriesGallery");

// Show the names of the selected photographs.
if (memoryFilesInput) {
  memoryFilesInput.addEventListener("change", () => {
    const files = Array.from(memoryFilesInput.files || []);

    memoryFileNames.textContent = files.length
      ? files.map(file => file.name).join(", ")
      : "No photographs selected yet.";
  });
}

// Display a message in the Memories section.
function setMemoryMessage(message, type = "") {
  if (!memoryUploadMessage) return;
  memoryUploadMessage.textContent = message;
  memoryUploadMessage.className = `form-hint ${type}`;
}

// Load photographs from both approved members' folders.
async function loadMemories() {
  if (!currentUser || !memoriesGallery) return;

  memoriesGallery.innerHTML =
    '<p class="muted">Loading our memories...</p>';

  try {
    const allFiles = [];

    for (const memberId of APPROVED_MEMBER_IDS) {
      const { data: files, error } = await supabase.storage
        .from(MEMORY_BUCKET)
        .list(memberId, {
          limit: 100,
          sortBy: { column: "created_at", order: "desc" }
        });

      if (error) throw error;

      for (const file of files || []) {
        if (!file.name || file.name.startsWith(".")) continue;

        allFiles.push({
          ...file,
          path: `${memberId}/${file.name}`,
          ownerId: memberId
        });
      }
    }

    allFiles.sort((a, b) =>
      new Date(b.created_at || 0) - new Date(a.created_at || 0)
    );

    memoriesGallery.replaceChildren();

    if (!allFiles.length) {
      memoriesGallery.innerHTML =
        '<p class="muted">No photographs yet. Upload your first memory together. ♡</p>';
      return;
    }

    for (const file of allFiles) {
      const { data, error } = await supabase.storage
        .from(MEMORY_BUCKET)
        .createSignedUrl(file.path, 60 * 60);

      if (error) {
        console.error("Could not create image URL:", error);
        continue;
      }

      const card = document.createElement("article");
      card.className = "memory-card";

      const image = document.createElement("img");
      image.src = data.signedUrl;
      image.alt = "Our shared memory";
      image.loading = "lazy";

      const details = document.createElement("div");
      details.className = "memory-card-details";

      const date = document.createElement("p");
      date.textContent = file.created_at
        ? new Date(file.created_at).toLocaleDateString()
        : "Our memory";

      details.appendChild(date);

const commentsContainer = document.createElement("section");
commentsContainer.className = "memory-comments";

// Photograph first.
card.appendChild(image);

// Photograph details underneath.
card.appendChild(details);

// Comments below the photograph.
card.appendChild(commentsContainer);
await loadMemoryComments(file.path, commentsContainer);

memoriesGallery.appendChild(card);

      // Only show Delete for the person who uploaded the photograph.
      if (file.ownerId === currentUser.id) {
        const deleteButton = document.createElement("button");
        deleteButton.type = "button";
        deleteButton.className = "button button-small button-danger";
        deleteButton.textContent = "Delete";

        deleteButton.addEventListener("click", async () => {
          if (!confirm("Are you sure you want to delete this photograph?")) {
            return;
          }

          deleteButton.disabled = true;

          try {
            const { error } = await supabase.storage
              .from(MEMORY_BUCKET)
              .remove([file.path]);

            if (error) throw error;

            setMemoryMessage("Photograph deleted successfully.", "success");
            await loadMemories();

          } catch (error) {
            console.error("Memory deletion failed:", error);
            setMemoryMessage(
              `Could not delete photograph: ${error.message}`,
              "error"
            );
            deleteButton.disabled = false;
          }
        });

        details.appendChild(deleteButton);
      }

      card.appendChild(image);
      card.appendChild(details);
      memoriesGallery.appendChild(card);
    }

  } catch (error) {
    console.error("Loading memories failed:", error);

    memoriesGallery.innerHTML =
      '<p class="muted">Could not load photographs. Check your Storage permissions.</p>';

    setMemoryMessage(
      `Could not load memories: ${error.message}`,
      "error"
    );
  }
}

// Upload one or multiple photographs.
if (memoryForm) {
  memoryForm.addEventListener("submit", async event => {
    event.preventDefault();

    if (!currentUser || !APPROVED_MEMBER_IDS.has(currentUser.id)) {
      setMemoryMessage("Please sign in with an approved account.", "error");
      return;
    }

    const files = Array.from(memoryFilesInput.files || []);

    if (!files.length) {
      setMemoryMessage("Please choose at least one photograph.", "error");
      return;
    }

    for (const file of files) {
      if (!file.type.startsWith("image/")) {
        setMemoryMessage("Please select image files only.", "error");
        return;
      }

      if (file.size > MEMORY_MAX_SIZE) {
        setMemoryMessage(
          `${file.name} is larger than 5 MB. Please choose a smaller image.`,
          "error"
        );
        return;
      }
    }

    memoryUploadButton.disabled = true;

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];

        setMemoryMessage(
          `Uploading photograph ${i + 1} of ${files.length}...`
        );

        const safeName = file.name
          .normalize("NFKD")
          .replace(/[^a-zA-Z0-9._-]/g, "_");

        const uniqueName =
          `${Date.now()}-${crypto.randomUUID()}-${safeName}`;

        const filePath = `${currentUser.id}/${uniqueName}`;

        const { error } = await supabase.storage
          .from(MEMORY_BUCKET)
          .upload(filePath, file, {
            cacheControl: "3600",
            upsert: false,
            contentType: file.type
          });

        if (error) throw error;
      }

      memoryForm.reset();
      memoryFileNames.textContent = "No photographs selected yet.";

    setMemoryMessage("Your photographs have been uploaded! ♡", "success");

// Notify the other member that new memories are available.
if (roomChannel) {
  const { error: broadcastError } = await roomChannel.send({
    type: "broadcast",
    event: "memory-uploaded",
    payload: {
      uploadedBy: currentUser.id
    }
  });

  if (broadcastError) {
    console.error("Memory broadcast failed:", broadcastError);
  }
}

await loadMemories();

    } catch (error) {
      console.error("Memory upload failed:", error);

      setMemoryMessage(
        `Could not upload photographs: ${error.message}`,
        "error"
      );

    } finally {
      memoryUploadButton.disabled = false;
    }
  });
}

function subscribeToChanges() {
  if (roomChannel) {
    supabase.removeChannel(roomChannel);
    roomChannel = null;
  }

  if (notificationChannel) {
    supabase.removeChannel(notificationChannel);
    notificationChannel = null;
  }

  roomChannel = supabase
    .channel("shared-space-live")

    // Posts and prayer comments
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "faith_entries"
      },
      () => refreshAll()
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "faith_comments"
      },
      () => refreshAll()
    )

    // Prayer comment reactions
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "faith_comment_reactions"
      },
      () => {
        if ($("view-prayers")?.classList.contains("active")) {
          loadPrayerEntriesOnly();
        }
      }
    )

    // Profile changes
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "couple_profiles"
      },
      () => {
        if ($("view-profile")?.classList.contains("active")) {
          loadOurProfiles();
        }
      }
    )

    // Memory comments
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "memory_comments"
      },
      () => {
        if ($("view-memories")?.classList.contains("active")) {
          loadMemories();
        }
      }
    )

    // Memory comment reactions
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "memory_comment_reactions"
      },
      () => {
        if ($("view-memories")?.classList.contains("active")) {
          loadMemories();
        }
      }
    )

        // New memory photographs
    .on(
      "broadcast",
      { event: "memory-uploaded" },
      () => {
        if ($("view-memories")?.classList.contains("active")) {
          loadMemories();
        }
      }
    )

    // Last-entered timestamps
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "room_visits"
      },
      () => loadPresenceData()
    )

    .subscribe((status) => {
      console.log("Shared-space Realtime status:", status);
    });

  // Notifications for the signed-in member
  notificationChannel = supabase
    .channel(`shared-space-notifications-${currentUser.id}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "prayer_notifications",
        filter: `recipient_id=eq.${currentUser.id}`
      },
      () => loadNotifications(true)
    )
    .subscribe((status) => {
      console.log("Notification Realtime status:", status);
    });
}



$("signOutButton").addEventListener("click", async () => {
  $("signOutButton").disabled = true;

  const { error } = await supabase.auth.signOut();

  if (error) {
    setMessage(`Could not sign out: ${error.message}`, "error");
    $("signOutButton").disabled = false;
    return;
  }

  window.location.replace("./");
});

async function initialize() {
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    setMessage(`Authentication error: ${error.message}`, "error");
    window.location.replace("./");
    return;
  }

  const user = data.session?.user;

  console.log("SHARED SPACE AUTH CHECK:", {
    hasSession: !!data.session,
    userExists: !!user,
    approvedMember: !!user && APPROVED_MEMBER_IDS.has(user.id),
    authError: error?.message || null
  });

  if (!user || !APPROVED_MEMBER_IDS.has(user.id)) {
    if (user) await supabase.auth.signOut();
    window.location.replace("./");
    return;
  }

  currentUser = user;
  setMemberDetails(user);

  await refreshAll();
  await loadNotifications(true);
  subscribeToChanges();


  // Start live presence and record this visit.
  try {
    await recordRoomVisit();
  } catch (error) {
    console.error("Could not record room entry:", error);
  }

  await loadPresenceData();
  await subscribeToPresence();

  supabase.auth.onAuthStateChange((event, session) => {
    if (
      event === "SIGNED_OUT" ||
      !session?.user ||
      !APPROVED_MEMBER_IDS.has(session.user.id)
    ) {
      window.location.replace("./");
    }
  });
}

initialize();




// ==========================================
// MEMORY GALLERY PHOTO LIGHTBOX
// ==========================================

function createMemoryLightbox() {
  let lightbox = document.getElementById("memoryLightbox");

  // Create the lightbox only once.
  if (lightbox) return lightbox;

  lightbox = document.createElement("div");
  lightbox.id = "memoryLightbox";
  lightbox.className = "memory-lightbox";
  lightbox.hidden = true;

  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "memory-lightbox-close";
  closeButton.setAttribute("aria-label", "Close photograph");
  closeButton.textContent = "×";

  const enlargedImage = document.createElement("img");
  enlargedImage.alt = "Enlarged memory photograph";

  lightbox.appendChild(closeButton);
  lightbox.appendChild(enlargedImage);
  document.body.appendChild(lightbox);

  // Close using the X button.
  closeButton.addEventListener("click", () => {
    lightbox.hidden = true;
  });

  // Close by clicking the dark background.
  lightbox.addEventListener("click", (event) => {
    if (event.target === lightbox) {
      lightbox.hidden = true;
    }
  });

  // Close using the Escape key.
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      lightbox.hidden = true;
    }
  });

  return lightbox;
}


// Open an enlarged photograph.
function openMemoryLightbox(src, alt = "Our shared memory") {
  const lightbox = createMemoryLightbox();
  const enlargedImage = lightbox.querySelector("img");

  enlargedImage.src = src;
  enlargedImage.alt = alt;

  lightbox.hidden = false;
}


// Enable clicking photographs in the gallery.
function enableMemoryLightbox() {
  const gallery = document.getElementById("memoriesGallery");

  if (!gallery || gallery.dataset.lightboxEnabled === "true") {
    return;
  }

  gallery.dataset.lightboxEnabled = "true";

  gallery.addEventListener("click", (event) => {
    const image = event.target.closest(".memory-card img");

    if (!image || !gallery.contains(image)) {
      return;
    }

    openMemoryLightbox(
      image.currentSrc || image.src,
      image.alt || "Our shared memory"
    );
  });
}


// Initialize the gallery lightbox.
enableMemoryLightbox();


// Handle reactions on Prayer Room comments
document.addEventListener("click", async (event) => {
  const button = event.target.closest(".faith-comment-reaction");

  if (!button) return;

  if (!currentUser) {
    setMessage("Please sign in to react to a comment.", "error");
    return;
  }

  const commentId = button.dataset.commentId;
  const reactionType = button.dataset.reactionType;

  // Confirm that this is one of our permitted reactions.
  const validReaction = FAITH_REACTIONS.some(
    reaction => reaction.type === reactionType
  );

  if (!commentId || !validReaction) return;

  button.disabled = true;

  try {
    // Check whether this user has already reacted to this comment.
    const { data: existingReaction, error: selectError } = await supabase
      .from("faith_comment_reactions")
      .select("id, reaction_type")
      .eq("comment_id", commentId)
      .eq("user_id", currentUser.id)
      .maybeSingle();

    if (selectError) throw selectError;

    if (existingReaction?.reaction_type === reactionType) {
      // Clicking the same reaction again removes it.
      const { error: deleteError } = await supabase
        .from("faith_comment_reactions")
        .delete()
        .eq("comment_id", commentId)
        .eq("user_id", currentUser.id);

      if (deleteError) throw deleteError;

    } else {
      // Add a new reaction or replace the user's previous reaction.
      const { error: upsertError } = await supabase
        .from("faith_comment_reactions")
        .upsert(
          {
            comment_id: commentId,
            user_id: currentUser.id,
            reaction_type: reactionType
          },
          {
            onConflict: "comment_id,user_id"
          }
        );

      if (upsertError) throw upsertError;
    }

    // Reload the Prayer Room to show the updated reactions and counts.
    await loadPrayerEntriesOnly();

  } catch (error) {
    console.error("Prayer comment reaction error:", error);
    setMessage(`Could not save reaction: ${error.message}`, "error");

  } finally {
    button.disabled = false;
  }
});

