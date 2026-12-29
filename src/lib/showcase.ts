/** 团队作品墙辅助：解析 YouTube 链接 / 生成缩略图与嵌入地址、图片公共地址。 */
import { supabase } from './supabase';

export const SHOWCASE_BUCKET = 'showcase';
export const SHOWCASE_MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** 与后端存储桶 allowed_mime_types 保持一致 */
export const SHOWCASE_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
] as const;
export const SHOWCASE_IMAGE_ACCEPT = SHOWCASE_IMAGE_TYPES.join(',');

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/**
 * 从 YouTube 链接或裸视频 ID 中解析 11 位视频 ID。
 * 支持 watch?v=、youtu.be/、shorts/、embed/、live/、带不带 www / m 等常见形式。
 */
export function parseYouTubeId(input: string | null | undefined): string | null {
  const raw = (input ?? '').trim();
  if (!raw) return null;
  if (YT_ID_RE.test(raw)) return raw;
  try {
    const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    const host = url.hostname.replace(/^www\.|^m\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0] ?? '';
      return YT_ID_RE.test(id) ? id : null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const v = url.searchParams.get('v');
      if (v && YT_ID_RE.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['shorts', 'embed', 'live', 'v'].includes(parts[0])) {
        const id = parts[1];
        if (YT_ID_RE.test(id)) return id;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function youtubeThumb(id: string, quality: 'max' | 'hq' = 'max'): string {
  return `https://i.ytimg.com/vi/${id}/${quality === 'max' ? 'maxresdefault' : 'hqdefault'}.jpg`;
}

export function youtubeEmbed(id: string): string {
  return `https://www.youtube.com/embed/${id}?autoplay=1&rel=0`;
}

export function youtubeWatchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

export interface InstagramRef {
  /** p=帖子，reel=Reels，tv=IGTV */
  type: 'p' | 'reel' | 'tv';
  code: string;
  /** 规范化后的帖子链接 */
  url: string;
}

const IG_CODE_RE = /^[A-Za-z0-9_-]{5,24}$/;

/**
 * 解析 Instagram 链接：支持 /reel/<code>/、/p/<code>/、/tv/<code>/、
 * /reels/<code>/（含 /<username>/reel/<code>/ 形式、instagr.am 短域名、带查询参数）。
 */
export function parseInstagramUrl(input: string | null | undefined): InstagramRef | null {
  const raw = (input ?? '').trim();
  if (!raw) return null;
  try {
    const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
    const host = url.hostname.replace(/^www\.|^m\./, '').toLowerCase();
    if (host !== 'instagram.com' && host !== 'instagr.am') return null;
    const parts = url.pathname.split('/').filter(Boolean);
    const idx = parts.findIndex((p) => ['p', 'reel', 'reels', 'tv'].includes(p.toLowerCase()));
    if (idx < 0) return null;
    const typeRaw = parts[idx].toLowerCase();
    const type = (typeRaw === 'reels' ? 'reel' : typeRaw) as InstagramRef['type'];
    const code = parts[idx + 1] ?? '';
    if (!IG_CODE_RE.test(code)) return null;
    return { type, code, url: `https://www.instagram.com/${type}/${code}/` };
  } catch {
    return null;
  }
}

export function instagramEmbedUrl(ref: InstagramRef): string {
  return `https://www.instagram.com/${ref.type}/${ref.code}/embed/`;
}

export function instagramTypeLabel(type: InstagramRef['type']): string {
  return type === 'reel' ? 'Reels' : type === 'tv' ? '视频' : '帖子';
}

/** 图片作品地址：存储路径转公共 URL；已是 http(s) 链接则原样使用。 */export function showcaseImageUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  const { data } = supabase.storage.from(SHOWCASE_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

export async function uploadShowcaseImage(file: File): Promise<string> {
  if (!(SHOWCASE_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    throw new Error('仅支持 JPG / PNG / WebP / GIF / AVIF 图片');
  }
  if (file.size > SHOWCASE_MAX_IMAGE_BYTES) throw new Error('图片不能超过 5MB');
  const safeName = file.name.replace(/[^\w.\-]/g, '_');
  const path = `${Date.now()}-${Math.random().toString(36).slice(2)}_${safeName}`;
  const { data, error } = await supabase.storage
    .from(SHOWCASE_BUCKET)
    .upload(path, file, { cacheControl: '3600', upsert: false });
  if (error) {
    if (/bucket not found/i.test(error.message)) {
      throw new Error('图片存储桶 showcase 尚未部署，请联系管理员或后端');
    }
    throw error;
  }
  return data.path;
}
