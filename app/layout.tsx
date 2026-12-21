import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "BriefReady: turn a vague client request into a reviewed brief",
  description: "Paste a client request. Get confirmed requirements, unclear wording, missing decisions and questions to ask.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
