import { describe, expect, it } from 'vitest';
import { mediaUrlFromClip, parseClip, parseProfilePayload } from '../parse';

const clip = {
  id: 'f5cd1011-f927-43e3-89b8-271d5d91d3e6',
  title: 'Night Drive',
  handle: 's73rl',
  audio_url: 'https://studio-api.prod.suno.com/api/forbidden',
  image_url: 'https://cdn2.suno.ai/image_f5cd1011-f927-43e3-89b8-271d5d91d3e6.jpeg',
  image_large_url: 'https://cdn2.suno.ai/image_large_f5cd1011-f927-43e3-89b8-271d5d91d3e6.jpeg',
  play_count: 12,
  upvote_count: 3,
  created_at: '2025-11-17T15:22:19.533Z',
  display_tags: 'southern trap, grime',
  is_public: true,
  status: 'complete',
  metadata: { duration: 194.08, tags: 'long prompt text that should not become chips because it is a paragraph' },
  media_urls: [{
    url: 'https://d2lwuy8qc234o3.cloudfront.net/1/clip/f5cd1011-f927-43e3-89b8-271d5d91d3e6.m4a',
    content_type: 'm4a-opus',
    delivery: 'progressive',
    encoding: '1.0.0'
  }]
};

describe('Suno parser', () => {
  it('normalizes a public clip onto the same-origin stream path', () => {
    expect(parseClip(clip)).toEqual({
      id: clip.id,
      title: 'Night Drive',
      handle: 's73rl',
      audioUrl: `/api/suno/stream?id=${clip.id}`,
      imageUrl: clip.image_large_url,
      duration: 194.08,
      tags: ['southern trap', 'grime'],
      playCount: 12,
      upvoteCount: 3,
      createdAt: clip.created_at,
      songUrl: `https://suno.com/song/${clip.id}`
    });
    expect(mediaUrlFromClip(clip)).toBe(clip.media_urls[0].url);
  });

  it('drops private or incomplete clips and reads profile metadata', () => {
    expect(parseClip({ ...clip, is_public: false })).toBeNull();
    expect(parseClip({ ...clip, status: 'queued' })).toBeNull();
    const profile = parseProfilePayload({
      display_name: 'S73RL',
      avatar_image_url: 'https://cdn1.suno.ai/avatar.webp',
      num_total_clips: 317,
      current_page: 1,
      clips: [clip, { ...clip, id: 'nope' }]
    }, 's73rl');
    expect(profile.account).toMatchObject({ handle: 's73rl', displayName: 'S73RL', clipCount: 317 });
    expect(profile.tracks).toHaveLength(1);
  });
});
