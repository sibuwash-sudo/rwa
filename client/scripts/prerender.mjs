// Build-time prerender of the landing page (/) into dist/index.html, so search engines
// and link previews see the real content without running JavaScript.
// Runs after `vite build` and `vite build --ssr src/entry-server.jsx --outDir dist-ssr`.
import { readFileSync, writeFileSync } from "node:fs";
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
