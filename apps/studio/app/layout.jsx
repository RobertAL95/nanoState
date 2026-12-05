import { AppRouterCacheProvider } from '@mui/material-nextjs/v15-appRouter';
import Providers from './providers';

export const metadata = { title: 'nanoState Studio', description: 'Inspector y Co-Creator' };

export default function Layout({ children }) {
  return <html lang="es"><body style={{margin:0}}>
    <AppRouterCacheProvider><Providers>{children}</Providers></AppRouterCacheProvider>
  </body></html>;
}
