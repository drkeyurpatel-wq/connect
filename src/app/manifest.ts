import type { MetadataRoute } from 'next';

/** Lets staff add Health1 Connect to the home screen of a phone, where it opens like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Health1 Connect', short_name: 'Health1', description: 'Health1 Hospitals: patients, beds, rounds and work lists.',
    start_url: '/', scope: '/', display: 'standalone', background_color: '#f8fafc', theme_color: '#0f766e', lang: 'en',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [{ name: 'Bedside rounds', url: '/rounds' }, { name: 'My work', url: '/' }],
  };
}
