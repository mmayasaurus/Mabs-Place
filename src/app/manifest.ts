import type { MetadataRoute } from 'next';

type ManifestWithShareTarget = MetadataRoute.Manifest & {
  share_target?: {
    action: string;
    method: 'GET' | 'POST';
    params: {
      title?: string;
      text?: string;
      url?: string;
    };
  };
};

export default function manifest(): ManifestWithShareTarget {
  return {
    name: "Mab's Place",
    short_name: "Mab's Place",
    description:
      'Shared lists, calendar, chat, and tools for Maya and Sheridan.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F3F1FA',
    theme_color: '#6374B8',
    share_target: {
      action: '/share',
      method: 'GET',
      params: {
        title: 'title',
        text: 'text',
        url: 'url',
      },
    },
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
