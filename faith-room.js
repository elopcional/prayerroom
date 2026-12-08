
import { supabase } from "./supabase.js";

// Only these two accounts can access the private dashboard.
const APPROVED_MEMBER_IDS = new Set([
  "2220ca7b-3042-4d16-bfcb-f492c03fdd52",
  "5ada8bcb-85ac-4708-81f6-0f12c0b6f6e6"
]);

const authForm = document.getElementById("authForm");
const authEmail = document.getElementById("authEmail");
const authPassword = document.getElementById("authPassword");
const authMessage = document.getElementById("authMessage");
const signInButton = document.getElementById("signInButton");
const signUpButton = document.getElementById("signUpButton");

function setMessage(message, type = "") {
  authMessage.textContent = message;
  authMessage.className = `form-hint ${type}`;
}

// Check whether an existing session belongs to an approved member.
async function initializeLoginPage() {
  const { data, error } = await supabase.auth.getSession();

  if (error) {
    console.error("Session error:", error);
    setMessage("Could not verify your session. Please try again.", "error");
    return;
  }

  const user = data.session?.user;

  if (!user) return;

  if (!APPROVED_MEMBER_IDS.has(user.id)) {
    await supabase.auth.signOut({ scope: "local" });
    setMessage("ACCESS DENIED ♡ This is a private space.", "error");
    return;
  }

  // Already signed in and approved: open the dashboard.
  window.location.replace("./shared-space.html");
}

// Handle sign-in.
authForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = authEmail.value.trim();
  const password = authPassword.value;

  if (!email || !password) {
    setMessage("Please enter your email and password.", "error");
    return;
  }

  signInButton.disabled = true;
  setMessage("Signing in...");

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (error) throw error;

    if (!data.user || !APPROVED_MEMBER_IDS.has(data.user.id)) {
      await supabase.auth.signOut({ scope: "local" });
      setMessage("ACCESS DENIED ♡ This is a private space.", "error");
      return;
    }

    setMessage("Welcome! Opening your private space...", "success");

    window.location.replace("./shared-space.html");

  } catch (error) {
    console.error("Sign-in error:", error);
    setMessage("Sign-in failed. Please check your credentials.", "error");

  } finally {
    signInButton.disabled = false;
  }
});

// Public registration is disabled.
signUpButton.addEventListener("click", () => {
  setMessage("Private access only. Please use your approved account.", "error");
});

initializeLoginPage();
