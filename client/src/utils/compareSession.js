/**
 * Compare Session Management
 *
 * Persists the document comparison state (selected documents, analysis, diff, metrics)
 * across page navigation (e.g. sidebar navigation, reading document details, or returning).
 * Remains visible until explicitly cleared or a new comparison is triggered.
 */

const COMPARE_SESSION_KEY = "mindvault_compare_state";

export function getCompareSession() {
  try {
    const raw = sessionStorage.getItem(COMPARE_SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (err) {
    console.warn("Failed to load compare session:", err);
    return null;
  }
}

export function saveCompareSession(data) {
  try {
    if (!data) {
      clearCompareSession();
      return;
    }
    sessionStorage.setItem(COMPARE_SESSION_KEY, JSON.stringify(data));
  } catch (err) {
    console.warn("Failed to save compare session:", err);
  }
}

export function clearCompareSession() {
  try {
    sessionStorage.removeItem(COMPARE_SESSION_KEY);
  } catch (err) {
    console.warn("Failed to clear compare session:", err);
  }
}

