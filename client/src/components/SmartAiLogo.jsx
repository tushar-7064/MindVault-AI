import React from "react";

export default function SmartAiLogo({ size = 32, className = "" }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`smart-ai-logo ${className}`}
      style={{ display: "inline-block", verticalAlign: "middle", flexShrink: 0 }}
      aria-label="MindVault AI Logo"
    >
      <defs>
        <linearGradient id="logo-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0a101f" />
          <stop offset="50%" stopColor="#141a36" />
          <stop offset="100%" stopColor="#070c18" />
        </linearGradient>

        <linearGradient id="logo-border" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="35%" stopColor="#818cf8" />
          <stop offset="70%" stopColor="#c084fc" />
          <stop offset="100%" stopColor="#06b6d4" />
        </linearGradient>

        <linearGradient id="logo-glow" x1="16" y1="16" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22d3ee" />
          <stop offset="50%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#a855f7" />
        </linearGradient>

        <linearGradient id="logo-core" x1="22" y1="22" x2="42" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="45%" stopColor="#67e8f9" />
          <stop offset="100%" stopColor="#818cf8" />
        </linearGradient>

        <radialGradient id="logo-radial" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#6366f1" stopOpacity="0.55" />
          <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0" />
        </radialGradient>

        <filter id="logo-glow-filter" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="0" stdDeviation="2.5" floodColor="#38bdf8" floodOpacity="0.6" />
        </filter>
      </defs>

      {/* Rounded Squircle / Shield Plate */}
      <rect x="4" y="4" width="56" height="56" rx="16" fill="url(#logo-bg)" />
      <rect x="4" y="4" width="56" height="56" rx="16" fill="url(#logo-radial)" />
      <rect x="4" y="4" width="56" height="56" rx="16" stroke="url(#logo-border)" strokeWidth="2" strokeOpacity="0.9" />

      {/* Neural AI Synaptic Pathways */}
      <g stroke="url(#logo-glow)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" opacity="0.95">
        <path d="M 21 23 C 17 28 17 36 21 41" />
        <path d="M 21 23 C 25 19 30 20 32 23" />
        <path d="M 21 41 C 25 45 30 44 32 41" />
        <path d="M 21 32 H 26" />

        <path d="M 43 23 C 47 28 47 36 43 41" />
        <path d="M 43 23 C 39 19 34 20 32 23" />
        <path d="M 43 41 C 39 45 34 44 32 41" />
        <path d="M 38 32 H 43" />
      </g>

      {/* Glowing Neural Synaptic Nodes */}
      <circle cx="21" cy="23" r="2.2" fill="#38bdf8" />
      <circle cx="43" cy="23" r="2.2" fill="#38bdf8" />
      <circle cx="21" cy="41" r="2.2" fill="#c084fc" />
      <circle cx="43" cy="41" r="2.2" fill="#c084fc" />
      <circle cx="21" cy="32" r="1.8" fill="#818cf8" />
      <circle cx="43" cy="32" r="1.8" fill="#818cf8" />

      {/* Central Smart AI Vault Core (4-Point Radiance Spark) */}
      <path
        d="M 32 21 Q 32 32 21 32 Q 32 32 32 43 Q 32 32 43 32 Q 32 32 32 21 Z"
        fill="url(#logo-core)"
        filter="url(#logo-glow-filter)"
      />

      {/* Core Focal Sparkle */}
      <circle cx="32" cy="32" r="2" fill="#ffffff" />
      <circle cx="32" cy="32" r="4.5" stroke="#38bdf8" strokeWidth="1" strokeOpacity="0.8" />
    </svg>
  );
}
