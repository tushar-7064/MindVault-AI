import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import SmartAiLogo from "../components/SmartAiLogo";

export default function Login() {
  const navigate = useNavigate();
  const { login } = useAuth();

  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });

    if (error) {
      setError("");
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    setError("");

    if (!formData.email || !formData.password) {
      setError("Please enter your email and password.");
      return;
    }

    setLoading(true);

    try {
      const result = await login(
        formData.email,
        formData.password
      );

      if (result.success) {
        navigate("/dashboard");
      } else {
        setError(
          result.error || "Unable to login. Please try again."
        );
      }
    } catch (err) {
      setError(
        err.message || "Something went wrong. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      {/* Background Glow */}
      <div className="auth-glow auth-glow-one"></div>
      <div className="auth-glow auth-glow-two"></div>

      {/* Header */}
      <nav className="auth-navbar">
        <Link to="/" className="auth-brand">
          <SmartAiLogo size={32} />

          <span className="brand-text">
            <span className="brand-name">MindVault</span>
            <span className="brand-ai">AI</span>
          </span>
        </Link>

        <div className="auth-nav-right">
          <span>Don't have an account?</span>

          <Link to="/register" className="auth-nav-button">
            Get Started
          </Link>
        </div>
      </nav>

      {/* Login Container */}
      <main className="auth-main">
        <div className="auth-card">

          {/* Card Header */}
          <div className="auth-card-header">
            <SmartAiLogo size={48} className="auth-card-logo" />

            <h1>Welcome back</h1>

            <p>
              Sign in to access your personal AI knowledge vault.
            </p>
          </div>

          {/* Error */}
          {error && (
            <div className="auth-error">
              <span>⚠️</span>
              <span>{error}</span>
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} className="auth-form">

            {/* Email */}
            <div className="auth-field">
              <label htmlFor="email">
                Email address
              </label>

              <div className="auth-input-wrapper">
                <span className="auth-input-icon">✉️</span>

                <input
                  id="email"
                  type="email"
                  name="email"
                  placeholder="you@example.com"
                  value={formData.email}
                  onChange={handleChange}
                  autoComplete="email"
                />
              </div>
            </div>

            {/* Password */}
            <div className="auth-field">
              <div className="auth-label-row">
                <label htmlFor="password">
                  Password
                </label>

                <Link
                  to="/forgot-password"
                  className="auth-forgot"
                >
                  Forgot password?
                </Link>
              </div>

              <div className="auth-input-wrapper">
                <span className="auth-input-icon">🔒</span>

                <input
                  id="password"
                  type="password"
                  name="password"
                  placeholder="Enter your password"
                  value={formData.password}
                  onChange={handleChange}
                  autoComplete="current-password"
                />
              </div>
            </div>

            {/* Submit */}
            <button
              type="submit"
              className="auth-submit"
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className="auth-spinner"></span>
                  Signing in...
                </>
              ) : (
                <>
                  Sign In
                  <span>→</span>
                </>
              )}
            </button>
          </form>

          {/* Divider */}
          <div className="auth-divider">
            <span>Secure authentication</span>
          </div>

          {/* Security */}
          <div className="auth-security">
            <span>🔐</span>

            <div>
              <strong>Your account is secure</strong>
              <p>
                Authentication is securely handled by Firebase.
              </p>
            </div>
          </div>

          {/* Register */}
          <div className="auth-bottom">
            <span>New to MindVault AI?</span>

            <Link to="/register">
              Create an account
            </Link>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="auth-footer">
        <span>🧠 MindVault AI</span>
        <span>•</span>
        <span>Your knowledge. Your AI.</span>
      </footer>
    </div>
  );
}