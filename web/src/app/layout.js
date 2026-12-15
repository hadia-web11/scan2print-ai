import "./globals.css";
import ThreeBackground from "../components/ThreeBackground";

export const metadata = {
  title: "Scan2Print AI",
  description: "Generate, inspect, scan, and slice 3D models for printing",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <ThreeBackground />
        {children}
      </body>
    </html>
  );
}
