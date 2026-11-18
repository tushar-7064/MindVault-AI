import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../hooks/useTheme';
import './Settings.css';

export default function Settings() {
  const { logout, currentUser } = useAuth();
  const navigate = useNavigate();
  const { theme, setTheme } = useTheme();

  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState('');

  const accountCreated = currentUser?.metadata?.creationTime
    ? new Date(currentUser.metadata.creationTime).toLocaleDateString(
      undefined,
      { day: 'numeric', month: 'long', year: 'numeric' }
    )
    : '—';

  async function handleLogout() {
    if (loggingOut) return;

    setLoggingOut(true);
    setError('');

    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err?.message || 'Unable to log out. Please try again.');
      setLoggingOut(false);
    }
  }

  function handleThemeChange(value) {
    setTheme(value);
  }

  return (
    <main className="settings-page">
      <header className="settings-page__header">
        <div>
          <span className="settings-eyebrow">MINDVAULT WORKSPACE</span>
          <h1>Settings</h1>
          <p>Manage your account and personalize your workspace.</p>
        </div>

        <div className="settings-header-icon" aria-hidden="true">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
          >
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.7 2.9-.2-.1a1.7 1.7 0 0 0-1.8.2l-.2.1h-3.4l-.1-.2a1.7 1.7 0 0 0-1.5-1.1 1.7 1.7 0 0 0-1.2.4l-.2.1-2.9-1.7.1-.2a1.7 1.7 0 0 0-.2-1.8l-.1-.2v-3.4l.2-.1a1.7 1.7 0 0 0 1.1-1.5 1.7 1.7 0 0 0-.4-1.2l-.1-.2 1.7-2.9.2.1a1.7 1.7 0 0 0 1.8-.2l.2-.1h3.4l.1.2a1.7 1.7 0 0 0 1.5 1.1 1.7 1.7 0 0 0 1.2-.4l.2-.1 2.9 1.7-.1.2a1.7 1.7 0 0 0 .2 1.8l.1.2v3.4Z" />
          </svg>
        </div>
      </header>

      {error && (
        <div className="settings-error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            aria-label="Dismiss error"
          >
            ×
          </button>
        </div>
      )}

      <section className="settings-card">
        <div className="settings-card__heading">
          <div className="settings-card__icon settings-card__icon--account">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21a8 8 0 0 1 16 0" />
            </svg>
          </div>
          <div>
            <h2>Account information</h2>
            <p>Your account details and membership information.</p>
          </div>
        </div>

        <div className="settings-account">
          <div className="settings-avatar">
            {(currentUser?.displayName || currentUser?.email || 'U')
              .charAt(0)
              .toUpperCase()}
          </div>

          <div className="settings-account__identity">
            <h3>{currentUser?.displayName || 'MindVault User'}</h3>
            <p>{currentUser?.email || 'No email available'}</p>
            <span className="settings-account__badge">
              <span className="settings-status-dot" />
              Account active
            </span>
          </div>
        </div>

        <div className="settings-details">
          <div className="settings-detail">
            <span className="settings-detail__label">Email address</span>
            <span className="settings-detail__value">
              {currentUser?.email || '—'}
            </span>
          </div>

          <div className="settings-detail">
            <span className="settings-detail__label">Authentication</span>
            <span className="settings-detail__value">
              Firebase Authentication
            </span>
          </div>

          <div className="settings-detail">
            <span className="settings-detail__label">Account created</span>
            <span className="settings-detail__value">{accountCreated}</span>
          </div>
        </div>
      </section>

      <section className="settings-card">
        <div className="settings-card__heading">
          <div className="settings-card__icon settings-card__icon--appearance">
            {theme === 'dark' ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M20.5 15.5A8.5 8.5 0 0 1 8.5 3.5 8.5 8.5 0 1 0 20.5 15.5Z" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
              </svg>
            )}
          </div>
          <div>
            <h2>Appearance</h2>
            <p>Choose how MindVault AI looks on your device.</p>
          </div>
        </div>

        <div className="settings-theme">
          <div>
            <h3>Workspace theme</h3>
            <p>Switch between dark and light appearance.</p>
          </div>

          <div className="settings-theme__options" role="group" aria-label="Workspace theme">
            <button
              type="button"
              className={`settings-theme__option ${theme === 'dark' ? 'is-active' : ''}`}
              aria-pressed={theme === 'dark'}
              onClick={() => handleThemeChange('dark')}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <path d="M20.5 15.5A8.5 8.5 0 0 1 8.5 3.5 8.5 8.5 0 1 0 20.5 15.5Z" />
              </svg>
              Dark
              {theme === 'dark' && <span className="settings-theme__check">✓</span>}
            </button>

            <button
              type="button"
              className={`settings-theme__option ${theme === 'light' ? 'is-active' : ''}`}
              aria-pressed={theme === 'light'}
              onClick={() => handleThemeChange('light')}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
              </svg>
              Light
              {theme === 'light' && <span className="settings-theme__check">✓</span>}
            </button>
          </div>
        </div>
      </section>

      <section className="settings-card settings-card--danger">
        <div className="settings-card__heading">
          <div className="settings-card__icon settings-card__icon--danger">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M10 17l5-5-5-5M15 12H3" />
              <path d="M12 3h6a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3h-6" />
            </svg>
          </div>
          <div>
            <h2>Sign out</h2>
            <p>End your current MindVault AI session on this device.</p>
          </div>
        </div>

        <div className="settings-danger__content">
          <div>
            <h3>Log out of your account</h3>
            <p>You may need to sign in again to access your documents and conversations.</p>
          </div>

          <button
            type="button"
            className="settings-logout-btn"
            onClick={handleLogout}
            disabled={loggingOut}
          >
            {loggingOut ? (
              <>
                <span className="settings-spinner" />
                Signing out...
              </>
            ) : (
              <>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M10 17l5-5-5-5M15 12H3" />
                  <path d="M12 3h6a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3h-6" />
                </svg>
                Log out
              </>
            )}
          </button>
        </div>
      </section>

      <footer className="settings-footer">
        <span className="settings-footer__dot" />
        Your account settings are managed securely by MindVault AI.
      </footer>
    </main>
  );
}
