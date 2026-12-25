// Shared navigation for the React pages (sign in, sign up). Keeps every page reachable and gives a way back.

export function SiteHeader({ actions = null }) {
  return (
    <header className="lp-top">
      <div className="lp-wrap lp-top-in">
        <a className="logo" href="/" aria-label="RWA Sewa home">
          <span className="logo-mark" aria-hidden="true">🏠</span>
          <span>RWA Sewa<small>Apki society, hamari seva</small></span>
        </a>
        <nav className="lp-nav" aria-label="Main">
          <a href="/#features">Features</a>
          <a href="/#faq">FAQ</a>
          <a href="/contact.html">Contact</a>
          <a href="/sitemap.html">Sitemap</a>
        </nav>
        <div className="site-actions">{actions}</div>
      </div>
    </header>
  );
}

export function BackButton() {
  const back = () => {
    if (window.history.length > 1) window.history.back();
    else window.location.assign("/");
  };
  return <button type="button" className="back-btn" onClick={back}>← Back</button>;
}

// items: [{ label, href? }]. The last item is the current page and has no link.
export function NavRow({ items }) {
  return (
    <div className="lp-wrap nav-row">
      <BackButton />
      <nav className="crumbs" aria-label="Breadcrumb">
        {items.map((it, i) => (
          <span key={it.label}>
            {i === items.length - 1
              ? <span aria-current="page">{it.label}</span>
              : <a href={it.href || "/"}>{it.label}</a>}
            {i < items.length - 1 && " / "}
          </span>
        ))}
      </nav>
    </div>
  );
}
