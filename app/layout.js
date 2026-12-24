import "./globals.css";

export const viewport = {
  themeColor: "#0b6e4f",
};

export const metadata = {
  title: "InstaRWA — Instant society management for RWAs",
  description:
    "Dues, receipts, flats, complaints, notices, parking & roster for Resident Welfare Associations. Free to start.",
  icons: { icon: "/icon.svg" },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "InstaRWA",
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
