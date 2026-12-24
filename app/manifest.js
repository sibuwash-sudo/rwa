export default function manifest() {
  return {
    name: "InstaRWA — Instant society management for RWAs",
    short_name: "InstaRWA",
    description:
      "Dues, receipts, flats, complaints, notices, parking & roster for Resident Welfare Associations.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0b3d2e",
    theme_color: "#0b6e4f",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
