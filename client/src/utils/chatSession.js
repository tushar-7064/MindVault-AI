/**
 * Chat Session Management
 * 
 * Tracks the active conversation ID within the current user session (sessionStorage).
 * Ensures that if a user logs out, closes the session, or logs in fresh,
 * any previous active chat is cleared and a fresh new chat is presented.
 */

const CHAT_SESSION_KEY = "mindvault_active_chat_id";

/**
 * Get active conversation ID for the current browser session.
 */
export function getActiveChatId() {
  try {
    return sessionStorage.getItem(CHAT_SESSION_KEY) || null;
  } catch {
    return null;
  }
}

/**
 * Set active conversation ID for the current browser session.
 */
export function setActiveChatId(conversationId) {
  try {
    if (conversationId) {
      sessionStorage.setItem(CHAT_SESSION_KEY, String(conversationId));
      // Always remove from localStorage so it never leaks across new logins/sessions
      localStorage.removeItem(CHAT_SESSION_KEY);
    } else {
      clearActiveChatId();
    }
  } catch (err) {
    console.warn("Failed to set active chat session:", err);
  }
}

/**
 * Completely clears active chat session from storage.
 * Called on logout, login, session expiry, or explicit new chat.
 */
export function clearActiveChatId() {
  try {
    sessionStorage.removeItem(CHAT_SESSION_KEY);
    localStorage.removeItem(CHAT_SESSION_KEY);
  } catch (err) {
    console.warn("Failed to clear active chat session:", err);
  }
}

