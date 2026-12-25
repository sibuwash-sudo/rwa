// Verified = checked by the RWA office. Not verified = signed up, not checked yet.
// compact: a small blue tick for tight spaces (header), like social networks use.
export function VerifyBadge({ verified, compact = false }) {
  if (compact) {
    return verified
      ? <svg className="verify-tick" viewBox="0 0 24 24" role="img" aria-label="Verified by the RWA office"><title>Verified by the RWA office</title><circle cx="12" cy="12" r="11" fill="#1d9bf0" /><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      : <span className="verify-badge no" title="The RWA office has not verified this account yet">Not verified</span>;
  }
  return verified
    ? <span className="verify-badge yes" title="Checked by the RWA office">✓ Verified</span>
    : <span className="verify-badge no" title="The RWA office has not verified this account yet">Not verified</span>;
}
