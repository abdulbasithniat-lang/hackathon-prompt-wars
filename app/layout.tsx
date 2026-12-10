import type { ReactNode } from "react";

export const metadata = {
  title: "LostLink AI",
  description: "LostLink AI Full Stack Demo",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
