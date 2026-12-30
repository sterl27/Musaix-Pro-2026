import type { MetadataRoute } from 'next';

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ['/', '/home', '/investors', '/sign-in', '/sign-up', '/forgot-password', '/privacy', '/terms', '/audio', '/studio', '/canvas', '/research', '/visualizer', '/features', '/workflow', '/get-started'];
  return paths.map(path => ({
    url: `https://sterlai.com${path === '/' ? '' : path}`,
    changeFrequency: path === '/' ? 'weekly' : 'monthly',
    priority: path === '/' ? 1 : 0.6
  }));
}
