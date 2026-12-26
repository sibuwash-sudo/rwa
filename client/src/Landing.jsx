import { useEffect, useState } from "react";
import { api } from "./api.js";
import { FAQS } from "./siteContent.js";
import { sitePath } from "./paths.js";

const FEATURES = [
  { icon: "🧾", title: "Dues ledger & numbered receipts", text: "Record each flat's monthly dues, mark them paid and issue a receipt (RS-2026-…) you can print or save as PDF.", badge: "live" },
  { icon: "✅", title: "Verified member badges", text: "Anyone can sign up with Google. The RWA office verifies members, and a ✓ Verified badge shows who has been checked.", badge: "live" },
  { icon: "🔐", title: "Sign-in with role-based access", text: "Committee, owners, tenants, service providers and guards each sign in and see only their part: owners see their own flat's dues, providers see their own bookings, guards see their own check-ins.", badge: "live" },
  { icon: "🔔", title: "Reminder list & ready message", text: "Pending and overdue flats appear as your reminder list, with a short message you can copy and send.", badge: "live" },
  { icon: "🏢", title: "Flat registry & vacancies", text: "Owners, tenants, parking passes, and all three vacancy states: handed over but empty, booked but not handed over, and lapsed or returned.", badge: "live" },
  { icon: "🛠️", title: "Complaints to vendors", text: "Electrical, plumbing, civil, lift and nuisance complaints with photo and GPS. Track each one until it is resolved.", badge: "live" },
  { icon: "📢", title: "Notice board", text: "Water shutdowns, meetings and security updates reach every member in one place.", badge: "live" },
  { icon: "🚪", title: "Gate & visitors", text: "Residents pre-register guests. The gate sees who is expected and who is inside.", badge: "live" },
  { icon: "👮", title: "Guard roster & GPS duty check-in", text: "Roster for guards and night staff, with GPS and photo check-ins as proof of duty.", badge: "live" },
  { icon: "💡", title: "Suggestion box", text: "Owners and tenants post ideas with their name or anonymously.", badge: "live" },
  { icon: "⚡", title: "Prepaid electricity meter wallet", text: "Pay before use: recharge a flat's meter wallet and get a low-balance flag below ₹300. Delhi pilot.", badge: "live" },
  { icon: "💳", title: "UPI payment links & reminders", text: "Pay dues from the reminder with a UPI link, and send automatic WhatsApp and SMS reminders.", badge: "next" },
  { icon: "🧑‍🔧", title: "Complaint assignment to vendors", text: "Assign a complaint to a verified electrician or plumber and track their work to closure.", badge: "next" },
  { icon: "📊", title: "Owner & tenant consoles", text: "Rent collection, utility bills, and monthly reports for non-resident owners.", badge: "next" },
];

const WHO = [
  { t: "RWA committee & office", d: "One dashboard for dues, receipts, complaints, notices and the flat registry. Less time chasing, more time on society work." },
  { t: "Flat owners, including NRI owners", d: "See your flat's status, tenant, dues and complaints from anywhere, and keep every record in one place." },
  { t: "Tenants", d: "Raise maintenance complaints, pre-register guests and read the notice board without calling the office." },
  { t: "Service providers", d: "Electricians, plumbers, maids and doctors get work from verified societies. Your contact details stay masked." },
  { t: "Guards & night staff", d: "A clear duty roster, with GPS and photo check-ins that prove when and where the shift was done." },
  { t: "Flat managers & property dealers", d: "Manage several flats in one console, with owner-visible activity. Coming next." },
];

const PAINS = [
  "Chasing maintenance dues door to door every month",
  "Handwritten receipts that nobody can find at audit time",
  "Complaints lost somewhere in a 300-message group chat",
  "No record of tenants, vacant flats or guards' duty",
];

const STEPS = [
  { n: "1", t: "Set up your society", d: "Add flats, owners and tenants to the registry. Start with one tower and add the rest later." },
  { n: "2", t: "Run the daily work", d: "Record dues, residents raise complaints and book services, and guests are pre-registered at the gate." },
  { n: "3", t: "Stay on top of it", d: "Pending dues and open complaints show on one dashboard. Notices reach every member." },
];

const inr = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");

export default function Landing() {
  const [stats, setStats] = useState(null);
  useEffect(() => {
    let alive = true;
    api.stats().then((s) => alive && setStats(s)).catch(() => {});
    return () => { alive = false; };
  }, []);

  const liveNums = [
    { n: stats?.totalFlats ?? "—", l: "flats in the demo registry" },
    { n: stats?.openComplaints ?? "—", l: "open complaints" },
    { n: stats ? inr(stats.pendingDuesAmount) : "—", l: `dues pending (${stats?.pendingDues ?? "—"} dues · ${stats?.pendingDuesFlats ?? "—"} flats)` },
    { n: stats?.availableProviders ?? "—", l: "service providers available" },
  ];

  return (
    <div className="lp">
      <header className="lp-top">
        <div className="lp-wrap lp-top-in">
          <a className="logo" href="/" aria-label="RWA Sewa home">
            <span className="logo-mark" aria-hidden="true">🏠</span>
            <span>RWA Sewa<small>Apki society, hamari seva</small></span>
          </a>
          <nav className="lp-nav" aria-label="Main">
            <a href="#features">Features</a>
            <a href="#who">Who it's for</a>
            <a href="#how">How it works</a>
            <a href="#faq">FAQ</a>
            <a href="/contact.html">Contact</a>
          </nav>
          <a className="btn ghost" href="/login">Sign in</a>
          <a className="btn" href="/signup">Sign up</a>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-wrap lp-hero-grid">
            <div>
              <p className="eyebrow">RWA management software · Built for Delhi societies</p>
              <h1>RWA management software for Delhi societies: dues, receipts, complaints and notices in one app</h1>
              <p className="lead">
                RWA Sewa replaces registers and WhatsApp chaos with a simple digital office for your Resident Welfare Association.
                Collect maintenance dues and issue receipts, keep the flat registry up to date, route complaints to the right
                vendor and publish notices, for residents, the committee and service providers alike.
              </p>
              <div className="cta-row">
                <a className="btn big" href="#features">See all features →</a>
                <a className="btn ghost big" href="#how">How it works</a>
              </div>
              <ul className="trust-line">
                <li>✓ No app to install</li>
                <li>✓ Works on any phone browser</li>
                <li>✓ Masked phone numbers</li>
              </ul>
            </div>
            <aside className="hero-panel" aria-label="Live numbers from the demo society">
              <figure className="hero-media">
                <img src={sitePath("images/society-life.gif")} width="560" height="392" alt="Committee members, a flat owner, a security guard and residents of an Indian housing society, shown in turn (illustrative photos)" />
              </figure>
              <div className="hp-head">Live from the demo society</div>
              <div className="hp-sub">{stats?.society?.name || "Green Valley Heights"}, {stats?.society?.area || "Dwarka, Delhi"}</div>
              <div className="hp-grid">
                {liveNums.map((x) => (
                  <div className="hp-cell" key={x.l}><b>{x.n}</b><span>{x.l}</span></div>
                ))}
              </div>
            </aside>
          </div>
        </section>

        <section className="lp-band" aria-labelledby="pain-h">
          <div className="lp-wrap">
            <h2 id="pain-h">Still running your RWA on registers and group chats?</h2>
            <div className="pain-grid">
              {PAINS.map((p) => <div className="pain" key={p}>✗ {p}</div>)}
            </div>
            <p className="band-foot">RWA Sewa turns each of these into a simple, searchable record.</p>
          </div>
        </section>

        <section className="lp-sec" id="features" aria-labelledby="feat-h">
          <div className="lp-wrap">
            <p className="eyebrow">Features</p>
            <h2 id="feat-h">Everything the RWA office needs, in one place</h2>
            <p className="sec-sub">Built from the day-to-day work of a Delhi RWA: dues, flats, vendors, guards and notices.</p>
            <div className="feat-grid">
              {FEATURES.map((f) => (
                <article className="feat" key={f.title}>
                  <div className="feat-top">
                    <span className="feat-icon" aria-hidden="true">{f.icon}</span>
                    <span className={`badge ${f.badge}`}>{f.badge === "live" ? "Live" : "Next"}</span>
                  </div>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-sec" id="people" aria-labelledby="people-h">
          <div className="lp-wrap">
            <p className="eyebrow">Built for people, not paperwork</p>
            <h2 id="people-h">Less chasing, more time for neighbours</h2>
            <div className="people-grid">
              <figure className="person">
                <img src={sitePath("images/flat-owner.jpg")} width="1248" height="832" loading="lazy" alt="A flat owner paying society maintenance dues on her phone at home (illustrative photo)" />
                <figcaption><b>Flat owners</b> pay dues and get a receipt from their phone, without a trip to the office.</figcaption>
              </figure>
              <figure className="person">
                <img src={sitePath("images/security-guard.jpg")} width="1248" height="832" loading="lazy" alt="A security guard greeting a resident at the gate of a Delhi housing society (illustrative photo)" />
                <figcaption><b>Guards</b> see who is expected at the gate and record their duty check-in.</figcaption>
              </figure>
              <figure className="person">
                <img src={sitePath("images/residents-meeting.jpg")} width="1248" height="832" loading="lazy" alt="Residents attending a general body meeting in a society clubhouse (illustrative photo)" />
                <figcaption><b>Residents</b> get notices, raise complaints and vote on decisions at the meeting, with the record kept.</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section className="lp-sec alt" id="who" aria-labelledby="who-h">
          <div className="lp-wrap">
            <p className="eyebrow">Who it's for</p>
            <h2 id="who-h">One platform for everyone in the society</h2>
            <div className="who-grid">
              {WHO.map((w) => (
                <div className="who" key={w.t}><h3>{w.t}</h3><p>{w.d}</p></div>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-sec" id="how" aria-labelledby="how-h">
          <div className="lp-wrap">
            <p className="eyebrow">How it works</p>
            <h2 id="how-h">Live in three steps</h2>
            <ol className="steps">
              {STEPS.map((s) => (
                <li className="step" key={s.n}><span className="step-n">{s.n}</span><h3>{s.t}</h3><p>{s.d}</p></li>
              ))}
            </ol>
          </div>
        </section>

        <section className="lp-sec alt" id="privacy" aria-labelledby="privacy-h">
          <div className="lp-wrap privacy">
            <div>
              <p className="eyebrow">Privacy by design</p>
              <h2 id="privacy-h">Residents' details stay protected</h2>
            </div>
            <ul>
              <li>Phone numbers are masked: only the last two digits are ever shown, in the app and the API.</li>
              <li>Suggestions can be posted anonymously.</li>
              <li>The live demo uses sample data for a fictional society. No real resident data is shown.</li>
            </ul>
          </div>
        </section>

        <section className="lp-sec" id="faq" aria-labelledby="faq-h">
          <div className="lp-wrap narrow">
            <p className="eyebrow">FAQ</p>
            <h2 id="faq-h">Questions RWA office-bearers ask</h2>
            {FAQS.map((f) => (
              <details className="faq" key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="lp-final">
          <div className="lp-wrap">
            <h2>Give your RWA a digital office this month</h2>
            <p>Open the live demo, try the dues ledger and the complaint flow, and see what your society could run on.</p>
            <a className="btn big light" href="#features">See what it does →</a>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap lp-foot-in">
          <span><b>RWA Sewa</b> · RWA management software · Delhi</span>
          <nav aria-label="Footer">
            <a href="/login">Sign in</a>
            <a href="/signup">Sign up</a>
            <a href="#features">Features</a>
            <a href="#faq">FAQ</a>
            <a href="/contact.html">Contact</a>
            <a href="/privacy.html">Privacy policy</a>
            <a href="/sitemap.html">Sitemap</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
