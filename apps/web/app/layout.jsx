import { AppRouterCacheProvider } from '@mui/material-nextjs/v15-appRouter';
import './globals.css';

export const metadata = {
  title: 'nanoState — State and effect orchestration',
  description: 'An experimental TypeScript engine for explicit state, signals and effect orchestration.'
};

export default function RootLayout({ children }) {
  return <html lang="en"><body><AppRouterCacheProvider>{children}</AppRouterCacheProvider></body></html>;
}
