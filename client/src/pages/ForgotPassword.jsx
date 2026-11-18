
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ErrorBanner from '../components/ErrorBanner';
import './ForgotPassword.css';

export default function ForgotPassword() {
  const { resetPassword } = useAuth();

  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      await resetPassword(email.trim());
      setSent(true);
    } catch (err) {
      setError(
        err.message.replace('Firebase: ', '')
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page forgot-password-page">

      <div className="auth-card forgot-password-card">

        {/* Brand Icon */}
        <div className="forgot-password-icon">
          🧠
        </div>

        {/* Brand Name */}
        <div className="brand forgot-password-brand">
          <span className="brand-mark">🧠</span>
          <span>MindVault AI</span>
        </div>

        {/* Heading */}
        <h1>Reset your password</h1>

        <p className="forgot-password-description">
          Forgot your password? Don't worry!
          Enter your registered email address
          and we'll send you a secure password
          reset link.
        </p>

        {/* Error Message */}
        <ErrorBanner message={error} />

        {sent ? (

          /* Success Message */
          <div className="forgot-password-success">

            <div className="success-icon">
              ✓
            </div>

            <h2>Email Sent Successfully!</h2>

            <p>
              We've sent a password reset link to:
            </p>

            <strong className="sent-email">
              {email}
            </strong>

            <p className="success-note">
              Please check your inbox and spam folder.
            </p>

          </div>

        ) : (

          /* Reset Password Form */
          <form
            className="forgot-password-form"
            onSubmit={handleSubmit}
          >

            <label htmlFor="forgot-email">
              Email Address
            </label>

            <input
              id="forgot-email"
              type="email"
              placeholder="Enter your email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />

            <button
              type="submit"
              className="btn btn--primary btn--block forgot-password-button"
              disabled={loading}
            >
              {loading ? (
                <>
                  <span className="button-spinner"></span>
                  Sending...
                </>
              ) : (
                'Send Reset Link →'
              )}
            </button>

          </form>

        )}

        {/* Back to Login */}
        <div className="auth-card__footer forgot-password-footer">
          <Link to="/login">
            ← Back to log in
          </Link>
        </div>

      </div>

    </div>
  );
}
