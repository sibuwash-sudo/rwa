// Verified = checked by the RWA office. Not verified = signed up, not checked yet.
export function VerifyBadge({ verified }) {
  return verified
    ? <span className="verify-badge yes" title="Checked by the RWA office">✓ Verified</span>
    : <span className="verify-badge no" title="The RWA office has not verified this account yet">Not verified</span>;
}
