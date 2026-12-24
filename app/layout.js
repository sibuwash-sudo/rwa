import "./globals.css";

export const metadata = {
  title: "RWA Connect — Society management for RWAs",
  description: "Dues, receipts, flats, complaints, notices, parking & roster for Resident Welfare Associations. Free to start.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
