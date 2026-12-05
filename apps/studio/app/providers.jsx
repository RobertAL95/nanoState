'use client';
import { ThemeProvider, createTheme, CssBaseline } from '@mui/material';
const theme = createTheme({ palette: { mode: 'dark', primary: { main: '#a5b4fc' }, background: { default: '#10151e', paper: '#172131' } }, shape: { borderRadius: 8 } });
export default function Providers({children}) {
  return <ThemeProvider theme={theme}><CssBaseline/>{children}</ThemeProvider>;
}
