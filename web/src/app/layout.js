import "./globals.css";

export const metadata = {
  title: "Scan2Print AI",
  description: "Generate, preview, and slice 3D models for printing",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
