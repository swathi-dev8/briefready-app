import "./globals.css";
import type { Metadata } from "next";
import Snow from "@/components/Snow";

export const metadata: Metadata = {
  title: "BriefReady: turn vague client messages into reviewed briefs",
  description: "Paste a client request. See what is confirmed, unclear and missing, then copy a draft brief and the questions to ask.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@600;700&display=swap" rel="stylesheet" />
        <link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&display=swap" rel="stylesheet" />
        <link href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet" />
        <link href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block" rel="stylesheet" />
      </head>
      <body className="bg-gradient-to-br from-dark-surface via-dark-on-primary to-light-primary text-dark-on-surface font-body antialiased relative overflow-x-hidden min-h-screen">
        <Snow />
        <div className="relative z-10 min-h-screen flex flex-col">{children}</div>
      </body>
    </html>
  );
}
