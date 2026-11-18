import {
  createContext,
  useContext,
  useEffect,
  useState,
} from "react";

import {
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
} from "firebase/auth";

import { auth } from "../firebase";
import { clearActiveChatId } from "../utils/chatSession";
import { clearCompareSession } from "../utils/compareSession";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // ==========================================
  // FIREBASE AUTH STATE
  // ==========================================

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      (user) => {
        if (!user) {
          clearActiveChatId();
          clearCompareSession();
        }
        setCurrentUser(user);
        setLoading(false);
      }
    );

    return unsubscribe;
  }, []);

  // ==========================================
  // REGISTER
  // ==========================================

  async function register(email, password, name) {
    try {
      const credential =
        await createUserWithEmailAndPassword(
          auth,
          email,
          password
        );

      if (name) {
        await updateProfile(credential.user, {
          displayName: name,
        });
      }

      await sendEmailVerification(
        credential.user
      );

      return {
        success: true,
        user: credential.user,
      };
    } catch (error) {
      console.error("Register Error:", error);

      return {
        success: false,
        error: error.message,
      };
    }
  }

  // ==========================================
  // LOGIN
  // ==========================================

  async function login(email, password) {
    try {
      const credential =
        await signInWithEmailAndPassword(
          auth,
          email,
          password
        );

      // Email verification check
      if (!credential.user.emailVerified) {
        return {
          success: false,
          error:
            "Please verify your email before logging in.",
          user: credential.user,
        };
      }

      // New session starts with a clean chat and fresh compare state
      clearActiveChatId();
      clearCompareSession();
      setCurrentUser(credential.user);

      return {
        success: true,
        user: credential.user,
      };
    } catch (error) {
      console.error("Login Error:", error);

      return {
        success: false,
        error: error.message,
      };
    }
  }

  // ==========================================
  // LOGOUT
  // ==========================================

  async function logout() {
    try {
      clearActiveChatId();
      clearCompareSession();
      await signOut(auth);
      setCurrentUser(null);

      return {
        success: true,
      };
    } catch (error) {
      console.error("Logout Error:", error);

      return {
        success: false,
        error: error.message,
      };
    }
  }

  // ==========================================
  // RESET PASSWORD
  // ==========================================

  async function resetPassword(email) {
    try {
      await sendPasswordResetEmail(
        auth,
        email
      );

      return {
        success: true,
      };
    } catch (error) {
      console.error(
        "Password Reset Error:",
        error
      );

      return {
        success: false,
        error: error.message,
      };
    }
  }

  // ==========================================
  // RESEND VERIFICATION
  // ==========================================

  async function resendVerificationEmail() {
    try {
      if (!auth.currentUser) {
        return {
          success: false,
          error: "No logged-in user found.",
        };
      }

      if (auth.currentUser.emailVerified) {
        return {
          success: false,
          error: "Your email is already verified.",
        };
      }

      await sendEmailVerification(
        auth.currentUser
      );

      return {
        success: true,
      };
    } catch (error) {
      console.error(
        "Verification Error:",
        error
      );

      return {
        success: false,
        error: error.message,
      };
    }
  }

  // ==========================================
  // AUTH STATUS
  // ==========================================

  const isAuthenticated =
    !!currentUser &&
    currentUser.emailVerified;

  // ==========================================
  // CONTEXT VALUE
  // ==========================================

  const value = {
    user: currentUser,
    currentUser,
    loading,
    isAuthenticated,

    register,
    login,
    logout,
    resetPassword,
    resendVerificationEmail,
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
}

// ==========================================
// USE AUTH
// ==========================================

export function useAuth() {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error(
      "useAuth must be used within AuthProvider"
    );
  }

  return context;
}