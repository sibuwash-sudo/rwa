// Build-time prerender of the landing page (/) into dist/index.html, so search engines
// and link previews see the real content without running JavaScript.
// Runs after `vite build` and `vite build --ssr src/entry-server.jsx --outDir dist-ssr`.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const { render, FAQS, SITE_URL } = await import(pathToFileURL("dist-ssr/entry-server.js").href);

const html = render();
const file = "dist/index.html";
const tpl = readFileSync(file, "utf8");
const EMPTY_ROOT = '<div id="root"></div>';
if (!tpl.includes(EMPTY_ROOT)) throw new Error("prerender: #root placeholder not found in dist/index.html");

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQS.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
};
const headExtra = `<script type="application/ld+json">${JSON.stringify(faqJsonLd)}</script>`;

let out = tpl.replace(EMPTY_ROOT, `<div id="root">${html}</div>`);
out = out.replace("</head>", `${headExtra}\n  </head>`);
writeFileSync(file, out);
console.log(`prerender: wrote ${file} (${out.length} bytes, FAQ ${FAQS.length} items)`);

// Keep the original public website available separately from the resident app.
mkdirSync("dist/welcome", { recursive: true });
writeFileSync("dist/welcome/index.html", out);
console.log("prerender: wrote dist/welcome/index.html (original public website)");

// Client-only pages get their own HTML shells, so crawlers never receive landing markup or
// the landing title there, and each is marked noindex in the HTML itself.
const SHELLS = [
  { dir: "mobile", title: "RWA Sewa — Your society, connected" },
  { dir: "app", title: "RWA Sewa Dashboard — Live demo" },
  { dir: "login", title: "Sign in — RWA Sewa" },
  { dir: "signup", title: "Sign up — RWA Sewa" },
];
for (const { dir, title } of SHELLS) {
  const shell = tpl
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replace(/<meta name="robots"[^>]*\/>/, '<meta name="robots" content="noindex, nofollow" />');
  if (!shell.includes("noindex, nofollow")) throw new Error(`prerender: could not set noindex on /${dir} shell`);
  mkdirSync(`dist/${dir}`, { recursive: true });
  writeFileSync(`dist/${dir}/index.html`, shell);
  console.log(`prerender: wrote dist/${dir}/index.html (noindex shell)`);
}
