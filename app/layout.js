import "./globals.css";

export const metadata = {
  title: "InstaRWA — Instant society management for RWAs",
  description: "Dues, receipts, flats, complaints, notices, parking & roster for Resident Welfare Associations. Free to start.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
