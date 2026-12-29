import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Clapperboard,
  Image as ImageIcon,
  Instagram,
  Loader2,
  Play,
  Upload,
  X,
  Youtube,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { Textarea } from '../ui/Textarea';
import { Button } from '../ui/Button';
import { useToast } from '../ui/Toast';
import { useAddShowcaseItem } from '../../hooks/queries/useShowcase';
import {
  instagramTypeLabel,
  parseInstagramUrl,
  parseYouTubeId,
  SHOWCASE_IMAGE_ACCEPT,
  SHOWCASE_IMAGE_TYPES,
  SHOWCASE_MAX_IMAGE_BYTES,
  youtubeThumb,
  youtubeWatchUrl,
} from '../../lib/showcase';
import { cn } from '../ui/cn';
import type { ShowcaseKind, ShowcasePlatform } from '../../types/database';

/** 添加作品弹窗：支持 YouTube 视频、小视频（YouTube Shorts / Instagram）或上传图片。 */
export function ShowcaseFormModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const add = useAddShowcaseItem();
  const [kind, setKind] = useState<ShowcaseKind>('youtube');
  const [platform, setPlatform] = useState<ShowcasePlatform>('youtube');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fetchingTitle, setFetchingTitle] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const isYouTube = kind === 'youtube' || (kind === 'short' && platform === 'youtube');
  const isInstagram = kind === 'short' && platform === 'instagram';
  const ytId = useMemo(() => (isYouTube ? parseYouTubeId(url) : null), [isYouTube, url]);
  const igRef = useMemo(() => (isInstagram ? parseInstagramUrl(url) : null), [isInstagram, url]);

  // 每次打开重置表单
  useEffect(() => {
    if (!open) return;
    setKind('youtube');
    setPlatform('youtube');
    setTitle('');
    setUrl('');
    setDescription('');
    setFile(null);
    setPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
    setFetchingTitle(false);
    setThumbFailed(false);
  }, [open]);

  // 卸载时释放预览地址
  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  useEffect(() => setThumbFailed(false), [ytId]);

  // 识别到 YouTube 视频（含 Shorts）后尝试读取官方 oEmbed 标题，标题为空时自动填入
  useEffect(() => {
    if (!open || !isYouTube || !ytId) {
      setFetchingTitle(false);
      return;
    }
    let cancelled = false;
    setFetchingTitle(true);
    fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(youtubeWatchUrl(ytId))}&format=json`,
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { title?: string } | null) => {
        if (cancelled || !d?.title) return;
        setTitle((cur) => (cur.trim() ? cur : String(d.title).slice(0, 80)));
      })
      .catch(() => {
        /* 读取不到标题时由用户手动填写 */
      })
      .finally(() => {
        if (!cancelled) setFetchingTitle(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, isYouTube, ytId]);

  function switchKind(next: ShowcaseKind) {
    if (next === kind) return;
    setKind(next);
    setUrl('');
    setThumbFailed(false);
  }

  function switchPlatform(next: ShowcasePlatform) {
    if (next === platform) return;
    setPlatform(next);
    setUrl('');
    setThumbFailed(false);
  }

  function onPickFile(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    if (!(SHOWCASE_IMAGE_TYPES as readonly string[]).includes(picked.type)) {
      toast.error('仅支持 JPG / PNG / WebP / GIF / AVIF 图片');
      return;
    }
    if (picked.size > SHOWCASE_MAX_IMAGE_BYTES) {
      toast.error('图片不能超过 5MB');
      return;
    }
    setFile(picked);
    setPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(picked);
    });
  }

  function clearFile() {
    setFile(null);
    setPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
  }

  const linkOk = kind === 'image' ? !!file : isInstagram ? !!igRef : !!ytId;
  const canSubmit = !add.isPending && title.trim().length > 0 && linkOk;

  async function submit() {
    if (!canSubmit) return;
    try {
      await add.mutateAsync({
        title: title.trim(),
        description: description.trim() || null,
        kind,
        platform: kind === 'short' ? platform : null,
        youtubeId: isYouTube ? ytId : null,
        instagramUrl: isInstagram ? (igRef?.url ?? null) : null,
        imageFile: kind === 'image' ? file : null,
      });
      toast.success('作品已添加到作品墙');
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '添加失败');
    }
  }

  const urlLabel = isInstagram
    ? 'Instagram 链接'
    : kind === 'short'
      ? 'YouTube Shorts 链接'
      : 'YouTube 链接';
  const urlPlaceholder = isInstagram
    ? '粘贴 Reels / 帖子链接，如 https://www.instagram.com/reel/… 或 /p/…'
    : kind === 'short'
      ? '粘贴 Shorts 链接，如 https://www.youtube.com/shorts/… 或 https://youtu.be/…'
      : '粘贴视频链接，如 https://www.youtube.com/watch?v=… 或 https://youtu.be/…';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="添加作品"
      subtitle="展示给整个团队 · 组长和管理员可添加，仅管理员可删除"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            取消
          </Button>
          <Button disabled={!canSubmit} onClick={() => void submit()}>
            {add.isPending ? '添加中…' : '添加到作品墙'}
          </Button>
        </>
      }
    >
      <div className="space-y-4" data-testid="showcase-form">
        <div>
          <div className="mb-1 text-sm font-medium text-gray-700">作品分类</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { key: 'youtube', label: 'YouTube 视频', icon: Youtube },
                { key: 'short', label: '小视频', icon: Clapperboard },
                { key: 'image', label: '图片', icon: ImageIcon },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = kind === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => switchKind(opt.key)}
                  aria-pressed={active}
                  className={cn(
                    'inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-2 text-xs font-medium transition-colors sm:text-sm',
                    active
                      ? 'border-brand bg-brand-soft text-brand-deep'
                      : 'border-black/10 text-gray-600 hover:bg-black/5 dark:border-white/10 dark:text-gray-300',
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {opt.label}
                </button>
              );
            })}
          </div>
          {kind === 'short' && (
            <div className="mt-2">
              <div className="mb-1 text-xs font-medium text-gray-500">小视频平台</div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => switchPlatform('youtube')}
                  aria-pressed={platform === 'youtube'}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                    platform === 'youtube'
                      ? 'border-brand bg-brand-soft text-brand-deep'
                      : 'border-black/10 text-gray-600 hover:bg-black/5 dark:border-white/10 dark:text-gray-300',
                  )}
                >
                  <Youtube className="h-3.5 w-3.5" />
                  YouTube Shorts
                </button>
                <button
                  type="button"
                  onClick={() => switchPlatform('instagram')}
                  aria-pressed={platform === 'instagram'}
                  className={cn(
                    'inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                    platform === 'instagram'
                      ? 'border-brand bg-brand-soft text-brand-deep'
                      : 'border-black/10 text-gray-600 hover:bg-black/5 dark:border-white/10 dark:text-gray-300',
                  )}
                >
                  <Instagram className="h-3.5 w-3.5" />
                  Instagram
                </button>
              </div>
            </div>
          )}
        </div>

        {kind === 'image' ? (
          <div>
            <div className="mb-1 text-sm font-medium text-gray-700">作品图片</div>
            <input
              ref={fileRef}
              type="file"
              accept={SHOWCASE_IMAGE_ACCEPT}
              className="hidden"
              onChange={onPickFile}
              data-testid="showcase-file-input"
            />
            {previewUrl ? (
              <div className="relative overflow-hidden rounded-xl border border-black/10 dark:border-white/10">
                <img src={previewUrl} alt="图片预览" className="max-h-56 w-full bg-black/5 object-contain" />
                <div className="flex items-center gap-2 border-t border-black/5 px-2.5 py-1.5 text-xs text-gray-500 dark:border-white/10">
                  <span className="min-w-0 flex-1 truncate">{file?.name}</span>
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="shrink-0 font-medium text-brand hover:underline"
                  >
                    更换
                  </button>
                  <button
                    type="button"
                    onClick={clearFile}
                    aria-label="移除已选图片"
                    className="shrink-0 rounded p-0.5 text-gray-400 hover:text-gray-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="flex w-full flex-col items-center justify-center rounded-xl border border-dashed border-black/15 bg-black/[0.02] px-4 py-6 text-xs text-gray-500 transition-colors hover:border-brand/40 hover:bg-brand-soft/40 dark:border-white/15 dark:bg-white/[0.03]"
              >
                <Upload className="mb-1.5 h-5 w-5 text-gray-400" />
                点击选择图片（JPG / PNG / WebP / GIF / AVIF，≤ 5MB）
              </button>
            )}
          </div>
        ) : (
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700" htmlFor="showcase-url">
              {urlLabel}
            </label>
            <Input
              id="showcase-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={urlPlaceholder}
            />
            {url.trim() && !ytId && !igRef && (
              <p className="mt-1 text-xs text-amber-600">
                {isInstagram
                  ? '没识别到 Instagram 帖子，请粘贴完整链接（instagram.com/reel/… 或 /p/…）'
                  : '没识别到视频 ID，请粘贴完整的 YouTube 视频链接（或 11 位视频 ID）'}
              </p>
            )}
            {ytId && (
              <div className="mt-2">
                <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-black/80">
                  {thumbFailed ? (
                    <div className="flex h-full w-full items-center justify-center text-xs text-white/70">
                      缩略图加载失败，视频 ID：{ytId}
                    </div>
                  ) : (
                    <img
                      src={youtubeThumb(ytId, 'max')}
                      alt="视频预览"
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        const img = e.currentTarget;
                        const hq = youtubeThumb(ytId, 'hq');
                        if (!img.dataset.fallback) {
                          img.dataset.fallback = '1';
                          img.src = hq;
                        } else {
                          setThumbFailed(true);
                        }
                      }}
                    />
                  )}
                  <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/90 text-stone-900 shadow-lg">
                      <Play className="ml-0.5 h-5 w-5 fill-current" />
                    </span>
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-gray-400">
                  已识别{kind === 'short' ? ' Shorts ' : '视频 '}ID：
                  <span className="font-mono">{ytId}</span>
                </p>
              </div>
            )}
            {igRef && (
              <div className="mt-2">
                <div className="relative flex aspect-video w-full flex-col items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-[#f9ce34] via-[#ee2a7b] to-[#6228d7] text-white">
                  <div className="absolute inset-0 bg-black/20" />
                  <span className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-sm ring-1 ring-white/30">
                    <Instagram className="h-6 w-6" />
                  </span>
                  <span className="relative mt-2 text-sm font-semibold">
                    Instagram {instagramTypeLabel(igRef.type)}
                  </span>
                  <span className="relative mt-0.5 font-mono text-[11px] text-white/80">{igRef.code}</span>
                </div>
                <p className="mt-1 text-[11px] text-gray-400">
                  已识别 Instagram {instagramTypeLabel(igRef.type)}：
                  <span className="font-mono">{igRef.code}</span>
                  （保存后点击卡片可内嵌查看或跳转原链接）
                </p>
              </div>
            )}
          </div>
        )}

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700" htmlFor="showcase-title">
            作品标题
          </label>
          <div className="relative">
            <Input
              id="showcase-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              placeholder={
                isYouTube
                  ? '视频标题（识别到链接后会自动填入，可修改）'
                  : '给作品起个标题'
              }
            />
            {fetchingTitle && (
              <span className="absolute right-2.5 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 text-[11px] text-gray-400">
                <Loader2 className="h-3 w-3 animate-spin" />
                读取标题中
              </span>
            )}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-gray-700" htmlFor="showcase-desc">
            备注（选填）
          </label>
          <Textarea
            id="showcase-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            maxLength={300}
            placeholder="例如：2026 春季宣传片 / 某项目成片"
          />
        </div>
      </div>
    </Modal>
  );
}
