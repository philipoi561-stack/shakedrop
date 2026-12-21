import "./globals.css";
export const metadata = { title: "ShakeDrop", description: "Point. Shake. Drop." };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
