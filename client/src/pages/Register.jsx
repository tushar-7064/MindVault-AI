import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import SmartAiLogo from "../components/SmartAiLogo";

export default function Register() {
  const navigate = useNavigate();
  const { register } = useAuth();

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  });

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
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
    setSuccess("");

    const {
      name,
      email,
      password,
      confirmPassword,
    } = formData;

    if (!name || !email || !password || !confirmPassword) {
      setError("Please fill in all fields.");
      return;
    }

    if (name.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }

    if (password.length < 6) {
      setError(
        "Password must be at least 6 characters long."
      );
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const result = await register(
        email,
        password,
        name
      );

      if (result.success) {
        setSuccess(
          "Account created successfully! Please check your email and verify your account before logging in."
        );

        setFormData({
          name: "",
          email: "",
          password: "",
          confirmPassword: "",
        });

        setTimeout(() => {
          navigate("/login");
        }, 2500);
      } else {
        setError(
          result.error ||
          "Unable to create your account. Please try again."
        );
      }
    } catch (err) {
      setError(
        err.message ||
        "Something went wrong. Please try again."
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
          <span>Already have an account?</span>

          <Link to="/login" className="auth-nav-button">
            Log In
          </Link>
        </div>
      </nav>

      {/* Register */}
      <main className="auth-main">
        <div className="auth-card auth-card-register">

          {/* Header */}
          <div className="auth-card-header">
            <SmartAiLogo size={48} className="auth-card-logo" />

            <h1>Create your account</h1>

            <p>
              Start building your personal AI-powered knowledge vault.
            </p>
          </div>

          {/* Error */}
          {error && (
            <div className="auth-error">
              <span>⚠️</span>
              <span>{error}</span>
            </div>
          )}

          {/* Success */}
          {success && (
            <div className="auth-success">
              <span>✓</span>
              <span>{success}</span>
            </div>
          )}

          {/* Form */}
          <form
            onSubmit={handleSubmit}
            className="auth-form"
          >

            {/* Name */}
            <div className="auth-field">
              <label htmlFor="name">
                Full name
              </label>

              <div className="auth-input-wrapper">
                <span className="auth-input-icon">
                  👤
                </span>

                <input
                  id="name"
                  type="text"
                  name="name"
                  placeholder="Your full name"
                  value={formData.name}
                  onChange={handleChange}
                  autoComplete="name"
                />
              </div>
            </div>

            {/* Email */}
            <div className="auth-field">
              <label htmlFor="email">
                Email address
              </label>

              <div className="auth-input-wrapper">
                <span className="auth-input-icon">
                  ✉️
                </span>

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
              <label htmlFor="password">
                Password
              </label>

              <div className="auth-input-wrapper">
                <span className="auth-input-icon">
                  🔒
                </span>

                <input
                  id="password"
                  type="password"
                  name="password"
                  placeholder="Minimum 6 characters"
                  value={formData.password}
                  onChange={handleChange}
                  autoComplete="new-password"
                />
              </div>
            </div>

            {/* Confirm Password */}
            <div className="auth-field">
              <label htmlFor="confirmPassword">
                Confirm password
              </label>

              <div className="auth-input-wrapper">
                <span className="auth-input-icon">
                  🔐
                </span>

                <input
                  id="confirmPassword"
                  type="password"
                  name="confirmPassword"
                  placeholder="Repeat your password"
                  value={formData.confirmPassword}
                  onChange={handleChange}
                  autoComplete="new-password"
                />
              </div>
            </div>

            {/* Terms */}
            <div className="auth-terms">
              <span className="auth-check">✓</span>

              <p>
                By creating an account, you agree to use
                MindVault AI responsibly and keep your
                account credentials secure.
              </p>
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
                  Creating account...
                </>
              ) : (
                <>
                  Create Account
                  <span>→</span>
                </>
              )}
            </button>
          </form>

          {/* Bottom */}
          <div className="auth-bottom">
            <span>Already have an account?</span>

            <Link to="/login">
              Sign in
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