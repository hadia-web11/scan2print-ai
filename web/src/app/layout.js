import "./globals.css";

export const metadata = {
  title: "Scan2Print AI",
  description: "Generate, preview, and slice 3D models for printing",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body><nav style={{maxWidth:1000,margin:'0 auto',padding:16,display:'flex',gap:24,fontWeight:600}}><a href='/'>Home</a><a href='/drawing'>Drawing to G-code</a></nav>{children}</body>
    </html>
  );
}
