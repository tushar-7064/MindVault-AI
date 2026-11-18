import React from "react";
import { Link } from "react-router-dom";
import SmartAiLogo from "../components/SmartAiLogo";
import "../styles/index.css";

const features = [
  {
    icon: "📄",
    title: "Upload Anything",
    description:
      "Upload PDFs, Word documents, text files and other knowledge sources into your private AI vault.",
  },
  {
    icon: "🧠",
    title: "Ask AI Questions",
    description:
      "Ask questions about your documents and get intelligent answers grounded in your own knowledge.",
  },
  {
    icon: "🔎",
    title: "Semantic Search",
    description:
      "Find information by meaning instead of relying only on exact keywords.",
  },
  {
    icon: "✨",
    title: "Instant Summaries",
    description:
      "Summarize long documents, extract important information and create useful insights instantly.",
  },
  {
    icon: "🔐",
    title: "Private by Design",
    description:
      "Your documents are isolated to your account and protected through secure authentication.",
  },
  {
    icon: "☁️",
    title: "Cloud Native",
    description:
      "Built with modern cloud infrastructure, vector search and scalable AI services.",
  },
];

const steps = [
  {
    number: "01",
    title: "Upload your documents",
    description:
      "Upload PDFs, documents or text files and keep all your important knowledge in one place.",
  },
  {
    number: "02",
    title: "Build your knowledge base",
    description:
      "Your documents are processed, split into meaningful chunks and converted into searchable embeddings.",
  },
  {
    number: "03",
    title: "Ask your AI",
    description:
      "Ask natural-language questions and receive answers based on the information stored in your vault.",
  },
];

export default function Landing() {
  return (
    <div className="landing-page">
      {/* =========================================
          NAVBAR
      ========================================= */}
      <header className="navbar">
        <div className="navbar-container">
          <Link to="/" className="brand">
            <SmartAiLogo size={36} />

            <div className="brand-text">
              <span className="brand-name">MindVault</span>
              <span className="brand-ai">AI</span>
            </div>
          </Link>

          <nav className="nav-links">
            <a href="#features">Features</a>
            <a href="#how-it-works">How It Works</a>
            <a href="#technology">Technology</a>
          </nav>

          <div className="nav-actions">
            <Link to="/login" className="login-link">
              Log In
            </Link>

            <Link to="/register" className="nav-button">
              Get Started
            </Link>
          </div>
        </div>
      </header>

      {/* =========================================
          HERO
      ========================================= */}
      <main>
        <section className="hero-section">
          <div className="hero-glow hero-glow-one"></div>
          <div className="hero-glow hero-glow-two"></div>

          <div className="hero-container">
            <div className="hero-content">
              <div className="hero-badge">
                <span className="badge-dot"></span>
                AI-Powered Personal Knowledge Base
              </div>

              <h1>
                Your Personal
                <span className="gradient-text"> AI Knowledge Vault</span>
              </h1>

              <p className="hero-description">
                Upload your documents, securely store your knowledge in the
                cloud, and ask AI questions that are answered directly from
                what you've saved.
              </p>

              <div className="hero-actions">
                <Link to="/register" className="primary-button">
                  Start Free
                  <span>→</span>
                </Link>

                <a href="#how-it-works" className="secondary-button">
                  See How It Works
                </a>
              </div>

              <div className="hero-trust">
                <span>✓ Secure</span>
                <span>✓ AI Powered</span>
                <span>✓ Source Grounded</span>
              </div>
            </div>

            {/* HERO PRODUCT PREVIEW */}
            <div className="hero-preview">
              <div className="preview-window">
                <div className="preview-header">
                  <div className="window-dots">
                    <span></span>
                    <span></span>
                    <span></span>
                  </div>

                  <div className="preview-title">
                    MindVault AI
                  </div>

                  <div className="preview-status">
                    ● Online
                  </div>
                </div>

                <div className="preview-body">
                  <aside className="preview-sidebar">
                    <div className="mini-logo">🧠</div>

                    <div className="mini-nav active">
                      <span>⌂</span>
                      Dashboard
                    </div>

                    <div className="mini-nav">
                      <span>▣</span>
                      Documents
                    </div>

                    <div className="mini-nav">
                      <span>✦</span>
                      AI Chat
                    </div>

                    <div className="mini-nav">
                      <span>⌕</span>
                      Search
                    </div>
                  </aside>

                  <div className="preview-main">
                    <div className="preview-welcome">
                      <div>
                        <small>WELCOME BACK</small>
                        <h3>Your Knowledge Vault</h3>
                      </div>

                      <div className="avatar">U</div>
                    </div>

                    <div className="preview-stats">
                      <div className="preview-card">
                        <span className="stat-icon">📄</span>
                        <small>Documents</small>
                        <strong>128</strong>
                      </div>

                      <div className="preview-card">
                        <span className="stat-icon">🧠</span>
                        <small>AI Queries</small>
                        <strong>342</strong>
                      </div>

                      <div className="preview-card">
                        <span className="stat-icon">🔎</span>
                        <small>Searches</small>
                        <strong>89</strong>
                      </div>
                    </div>

                    <div className="preview-chat">
                      <div className="chat-label">
                        <span>✦</span>
                        MindVault Assistant
                      </div>

                      <div className="chat-message">
                        What would you like to know about your documents?
                      </div>

                      <div className="chat-input">
                        <span>Ask anything about your knowledge...</span>
                        <button>↑</button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* =========================================
            RAG SECTION
        ========================================= */}
        <section className="rag-section" id="technology">
          <div className="section-container">
            <div className="section-label">HOW THE AI WORKS</div>

            <h2>
              Retrieval-Augmented
              <span className="gradient-text"> Generation</span>
            </h2>

            <p className="section-description">
              MindVault AI doesn't simply ask a language model to guess an
              answer. It first searches your own knowledge base, retrieves the
              most relevant information, and then provides that context to the
              AI.
            </p>

            <div className="rag-flow">
              <div className="rag-card">
                <div className="rag-icon">📚</div>
                <span>01</span>
                <h3>Your Documents</h3>
                <p>
                  Upload your personal and professional knowledge.
                </p>
              </div>

              <div className="flow-arrow">→</div>

              <div className="rag-card">
                <div className="rag-icon">🔢</div>
                <span>02</span>
                <h3>Embeddings</h3>
                <p>
                  Documents are converted into searchable vector
                  representations.
                </p>
              </div>

              <div className="flow-arrow">→</div>

              <div className="rag-card">
                <div className="rag-icon">🔎</div>
                <span>03</span>
                <h3>Vector Search</h3>
                <p>
                  Relevant information is retrieved based on meaning.
                </p>
              </div>

              <div className="flow-arrow">→</div>

              <div className="rag-card highlight">
                <div className="rag-icon">🤖</div>
                <span>04</span>
                <h3>AI Answer</h3>
                <p>
                  The AI generates an answer using retrieved context.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* =========================================
            FEATURES
        ========================================= */}
        <section className="features-section" id="features">
          <div className="section-container">
            <div className="section-heading-center">
              <div className="section-label">POWERFUL FEATURES</div>

              <h2>
                Everything you need for your
                <span className="gradient-text"> AI knowledge base</span>
              </h2>

              <p>
                A complete platform for storing, searching and interacting
                with your knowledge using AI.
              </p>
            </div>

            <div className="features-grid">
              {features.map((feature) => (
                <div className="feature-card" key={feature.title}>
                  <div className="feature-icon">{feature.icon}</div>

                  <h3>{feature.title}</h3>

                  <p>{feature.description}</p>

                  <div className="feature-arrow">→</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* =========================================
            HOW IT WORKS
        ========================================= */}
        <section className="how-section" id="how-it-works">
          <div className="section-container">
            <div className="section-heading-center">
              <div className="section-label">SIMPLE WORKFLOW</div>

              <h2>
                From documents to
                <span className="gradient-text"> intelligent answers</span>
              </h2>

              <p>
                Build your personal AI knowledge system in three simple steps.
              </p>
            </div>

            <div className="steps-container">
              {steps.map((step, index) => (
                <React.Fragment key={step.number}>
                  <div className="step-card">
                    <div className="step-number">
                      {step.number}
                    </div>

                    <h3>{step.title}</h3>

                    <p>{step.description}</p>
                  </div>

                  {index < steps.length - 1 && (
                    <div className="step-line"></div>
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        </section>

        {/* =========================================
            CTA
        ========================================= */}
        <section className="cta-section">
          <div className="cta-glow"></div>

          <div className="cta-container">
            <div className="cta-icon">🧠</div>

            <h2>
              Build your personal
              <span className="gradient-text"> AI brain.</span>
            </h2>

            <p>
              Stop searching through folders and documents. Put your knowledge
              in one intelligent vault.
            </p>

            <Link to="/register" className="primary-button cta-button">
              Create Your Vault
              <span>→</span>
            </Link>
          </div>
        </section>
      </main>

      {/* =========================================
          FOOTER
      ========================================= */}
      <footer className="footer">
        <div className="footer-container">
          <div className="footer-brand">
            <Link to="/" className="brand">
              <div className="brand-icon">🧠</div>

              <div className="brand-text">
                <span className="brand-name">MindVault</span>
                <span className="brand-ai">AI</span>
              </div>
            </Link>

            <p>
              Your personal AI-powered knowledge management platform.
            </p>
          </div>

          <div className="footer-links">
            <div>
              <h4>Product</h4>
              <a href="#features">Features</a>
              <a href="#how-it-works">How It Works</a>
              <Link to="/login">Login</Link>
            </div>

            <div>
              <h4>Account</h4>
              <Link to="/register">Register</Link>
              <Link to="/forgot-password">Reset Password</Link>
            </div>
          </div>
        </div>

        <div className="footer-bottom">
          <span>
            © 2026 MindVault AI. All rights reserved.
          </span>

          <span>
            Built with React + AI + RAG
          </span>
        </div>
      </footer>
    </div>
  );
}