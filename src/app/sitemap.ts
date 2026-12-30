import type { MetadataRoute } from 'next';

/** Public pages. Leaves out /brief (sign-in required), /cockpit and /reset-password (noindex), and the auth pages. */
const paths = ['/', '/home', '/features', '/workflow', '/get-started', '/studio', '/audio', '/canvas', '/research', '/visualizer', '/architecture', '/investors', '/privacy', '/terms'];

export default function sitemap(): MetadataRoute.Sitemap {
  return paths.map(path => ({
    url: `https://sterlai.com${path === '/' ? '' : path}`,
    changeFrequency: path === '/' ? 'weekly' : 'monthly',
    priority: path === '/' ? 1 : 0.6
  }));
}
