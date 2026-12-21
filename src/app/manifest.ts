import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Mab's Place",
    short_name: "Mab's Place",
    description:
      "Maya and Sheridan's cozy shared home base for lists, calendar, and chat starring Mabel.",
    start_url: '/',
    display: 'standalone',
    background_color: '#F3F1FA',
    theme_color: '#6374B8',
    icons: [
      {
        src: '/icons/app-icon-pwa-192.png',
        sizes: '192x192',
        type: 'image/png',
      },
      {
        src: '/icons/app-icon-pwa-512.png',
        sizes: '512x512',
        type: 'image/png',
      },
      {
        src: '/icons/app-icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
