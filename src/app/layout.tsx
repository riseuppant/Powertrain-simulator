import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EV Powertrain Mission Control",
  description: "Explore MATLAB EV simulation runs - energy autopsy, scenario comparison, and model setup.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
