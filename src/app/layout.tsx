import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { ThemeProvider } from '@/components/theme-provider';
import { getNoFlashThemeScript } from '@/lib/theme';
import './globals.css';

export const metadata: Metadata = {
  title: "Mab's Place",
  description:
    "Maya and Sheridan's cozy shared home base for lists, calendar, and chat starring Mabel.",
  icons: {
    icon: [
      { url: '/icons/favicon.svg', type: 'image/svg+xml' },
      { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: [{ url: '/icons/app-icon-home-screen-180.png', sizes: '180x180' }],
  },
  appleWebApp: {
    capable: true,
    title: "Mab's Place",
    statusBarStyle: 'default',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#CBDCD7' },
    { media: '(prefers-color-scheme: dark)', color: '#1C1920' },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: getNoFlashThemeScript() }} />
      </head>
      <body className="bg-canvas text-ink font-sans antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
