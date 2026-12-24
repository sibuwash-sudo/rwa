// RWA Sewa — local/production server entrypoint (listens on PORT).
// On Vercel, api/index.js exports server/app.js as a serverless function instead.
const app = require("./app");
const PORT = process.env.PORT || 4000;
app.listen(PORT, "0.0.0.0", () => console.log(`RWA Sewa server listening on http://0.0.0.0:${PORT}`));
