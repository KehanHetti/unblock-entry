import '@fontsource-variable/figtree';
import './globals.css';

export const metadata = { title: 'Unblock', description: 'Stay ahead of overdue work.' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
