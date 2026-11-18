import { useEffect, useState } from 'react';
import { sendEmailVerification } from 'firebase/auth';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import Loader from '../components/Loader';
import ErrorBanner from '../components/ErrorBanner';
import './Profile.css';

function ProfileStat({ icon, value, label, description }) {
  return (
    <article className="profile-stat">
      <div className="profile-stat__top">
        <span className="profile-stat__icon" aria-hidden="true">
          {icon}
        </span>
        <span className="profile-stat__tag">Overview</span>
      </div>

      <div className="profile-stat__value">{value}</div>
      <h3>{label}</h3>
      <p>{description}</p>
    </article>
  );
}

export default function Profile() {
  const { currentUser } = useAuth();

  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [verificationSent, setVerificationSent] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        const res = await api.get('/auth/me');

        if (active) {
          setStats(res?.data?.data?.stats ?? {});
        }
      } catch (err) {
        if (active) {
          setError(
            err?.response?.data?.message ||
            err.message ||
            'Unable to load your profile information.'
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadProfile();

    return () => {
      active = false;
    };
  }, []);

  async function handleResendVerification() {
    if (!currentUser || sendingVerification || verificationSent) {
      return;
    }

    setError('');
    setSendingVerification(true);

    try {
      await sendEmailVerification(currentUser);
      setVerificationSent(true);
    } catch (err) {
      setError(
        err?.message ||
        'Unable to send the verification email. Please try again.'
      );
    } finally {
      setSendingVerification(false);
    }
  }

  if (loading) {
    return (
      <div className="profile-page profile-page--loading">
        <Loader label="Loading profile..." />
      </div>
    );
  }

  const displayName = currentUser?.displayName?.trim() || 'MindVault User';
  const email = currentUser?.email || 'No email address available';
  const avatarLetter = (
    currentUser?.displayName?.trim() ||
    currentUser?.email?.trim() ||
    'M'
  ).charAt(0).toUpperCase();

  const emailVerified = Boolean(currentUser?.emailVerified);

  return (
    <main className="profile-page">
      <header className="profile-page__header">
        <div>
          <span className="profile-eyebrow">MINDVAULT WORKSPACE</span>
          <h1>My Profile</h1>
          <p>
            Manage your account information and view your knowledge
            workspace activity.
          </p>
        </div>

        <div className="profile-header__decoration" aria-hidden="true">
          <span>✦</span>
        </div>
      </header>

      {error && (
        <div className="profile-error">
          <ErrorBanner message={error} />
        </div>
      )}

      <section className="profile-section" aria-labelledby="account-heading">
        <div className="profile-section__heading">
          <div>
            <span className="profile-eyebrow">ACCOUNT DETAILS</span>
            <h2 id="account-heading">Personal information</h2>
            <p>Your currently authenticated MindVault account.</p>
          </div>
        </div>

        <article className="profile-card">
          <div className="profile-card__banner">
            <div className="profile-card__banner-glow" />
          </div>

          <div className="profile-card__content">
            <div className="profile-identity">
              <div className="profile-avatar" aria-label={`Avatar for ${displayName}`}>
                {avatarLetter}
                <span
                  className={`profile-avatar__indicator ${emailVerified
                    ? 'profile-avatar__indicator--verified'
                    : ''
                    }`}
                />
              </div>

              <div className="profile-identity__details">
                <span className="profile-eyebrow">YOUR ACCOUNT</span>
                <h2>{displayName}</h2>
                <p>{email}</p>
              </div>

              <span
                className={`profile-account-badge ${emailVerified
                  ? 'profile-account-badge--verified'
                  : 'profile-account-badge--pending'
                  }`}
              >
                <span className="profile-account-badge__dot" />
                {emailVerified ? 'Verified account' : 'Verification pending'}
              </span>
            </div>

            <div className="profile-divider" />

            <div className="profile-details-grid">
              <div className="profile-detail">
                <span className="profile-detail__icon" aria-hidden="true">
                  @
                </span>
                <div>
                  <span className="profile-detail__label">Email address</span>
                  <p>{email}</p>
                </div>
              </div>

              <div className="profile-detail">
                <span className="profile-detail__icon" aria-hidden="true">
                  ◈
                </span>
                <div>
                  <span className="profile-detail__label">Authentication</span>
                  <p>Firebase Authentication</p>
                </div>
              </div>

              <div className="profile-detail">
                <span className="profile-detail__icon" aria-hidden="true">
                  ✓
                </span>
                <div>
                  <span className="profile-detail__label">Email status</span>
                  <p>{emailVerified ? 'Verified' : 'Not verified'}</p>
                </div>
              </div>
            </div>

            {!emailVerified && (
              <div className="profile-verification">
                <div className="profile-verification__icon" aria-hidden="true">
                  !
                </div>

                <div className="profile-verification__content">
                  <h3>Verify your email address</h3>
                  <p>
                    Verify your email to help confirm ownership of your
                    account. You can request a verification link below.
                  </p>

                  {verificationSent && (
                    <p className="profile-verification__success" role="status">
                      Verification email sent. Check your inbox and spam folder.
                    </p>
                  )}

                  <button
                    type="button"
                    className="profile-button"
                    onClick={handleResendVerification}
                    disabled={sendingVerification || verificationSent || !currentUser}
                  >
                    {sendingVerification
                      ? 'Sending email...'
                      : verificationSent
                        ? 'Email sent'
                        : 'Resend verification email'}

                    {!sendingVerification && !verificationSent && (
                      <span aria-hidden="true">↗</span>
                    )}
                  </button>
                </div>
              </div>
            )}

            {emailVerified && (
              <div className="profile-verified-message">
                <span aria-hidden="true">✓</span>
                Your email address is verified.
              </div>
            )}
          </div>
        </article>
      </section>

      <section className="profile-section" aria-labelledby="activity-heading">
        <div className="profile-section__heading">
          <div>
            <span className="profile-eyebrow">YOUR ACTIVITY</span>
            <h2 id="activity-heading">Workspace overview</h2>
            <p>A quick look at your documents and AI conversations.</p>
          </div>
        </div>

        <div className="profile-stats-grid">
          <ProfileStat
            icon="▤"
            value={Number(stats?.total_documents ?? 0).toLocaleString()}
            label="Documents"
            description="Documents in your knowledge base"
          />

          <ProfileStat
            icon="✧"
            value={Number(stats?.total_questions ?? 0).toLocaleString()}
            label="Questions asked"
            description="Questions recorded by your account"
          />

          <ProfileStat
            icon="☷"
            value={Number(stats?.total_conversations ?? 0).toLocaleString()}
            label="Conversations"
            description="Your saved AI chat conversations"
          />
        </div>
      </section>

      <footer className="profile-footer">
        <span aria-hidden="true">✦</span>
        <p>
          Your MindVault profile brings your knowledge and AI activity
          together in one secure workspace.
        </p>
      </footer>
    </main>
  );
}