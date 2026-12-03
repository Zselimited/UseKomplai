// "Meet Rio" banner. The assistant isn't built yet, so the button is a
// non-interactive "Coming soon" badge rather than a dead link.
export default function RioBanner() {
  return (
    <section className="rio-banner" id="rio" aria-label="Rio, your AI compliance assistant">
      <svg className="rio-robot" viewBox="0 0 120 120" aria-hidden="true">
        <defs>
          <linearGradient id="rioFace" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#e9ddf3" />
          </linearGradient>
        </defs>
        <line x1="60" y1="14" x2="60" y2="28" stroke="#e9ddf3" strokeWidth="4" strokeLinecap="round" />
        <circle className="rio-antenna" cx="60" cy="12" r="6" fill="#c084fc" />
        <rect x="22" y="28" width="76" height="60" rx="26" fill="url(#rioFace)" />
        <rect x="32" y="42" width="56" height="32" rx="16" fill="#2a0a48" />
        <circle className="rio-eye" cx="49" cy="58" r="6" fill="#7dd3fc" />
        <circle className="rio-eye" cx="71" cy="58" r="6" fill="#7dd3fc" />
        <rect x="14" y="50" width="10" height="20" rx="5" fill="#e9ddf3" />
        <rect x="96" y="50" width="10" height="20" rx="5" fill="#e9ddf3" />
        <rect x="40" y="92" width="40" height="18" rx="9" fill="#e9ddf3" />
      </svg>

      <div className="rio-text">
        <h2>Meet Rio</h2>
        <p className="rio-sub">Your AI Compliance Assistant</p>
        <p className="rio-desc">Ask me anything about your tax, CAC or business compliance. I&apos;ll give clear answers and next steps.</p>
      </div>

      <span className="rio-soon">Coming soon</span>
    </section>
  );
}
