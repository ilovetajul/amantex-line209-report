import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Amantex | Production Dashboard",
  description: "Live production performance monitoring for Amantex.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
