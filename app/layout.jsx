import "./globals.css";

export const metadata = {
  title: "English Speaking Coach",
  description: "Chat your way to better spoken English.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
