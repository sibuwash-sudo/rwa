// Used only at build time (scripts/prerender.mjs) to write static HTML for the landing page.
import { renderToString } from "react-dom/server";
import Landing from "./Landing.jsx";
export { FAQS, SITE_URL } from "./siteContent.js";
export const render = () => renderToString(<Landing />);
