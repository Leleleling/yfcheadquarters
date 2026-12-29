import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Image as ImageIcon, Loader2, Play, Upload, X, Youtube } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { Textarea } from '../ui/Textarea';
import { Button } from '../ui/Button';
import { useToast } from '../ui/Toast';
import { useAddShowcaseItem } from '../../hooks/queries/useShowcase';
import {
  parseYouTubeId,
  SHOWCASE_MAX_IMAGE_BYTES,
  youtubeThumb,
  youtubeWatchUrl,
} from '../../lib/showcase';
import { cn } from '../ui/cn';
import type { ShowcaseKind } from '../../types/database';

/** 添加作品弹窗：支持 YouTube 链接（自动识别视频 ID 并读取标题）或上传图片。 */
export function ShowcaseFormModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const add = useAddShowcaseItem();
  const [kind, setKind] = useState<ShowcaseKind>('youtube');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fetchingTitle, setFetchingTitle] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const ytId = useMemo(() => parseYouTubeId(url), [url]);

  // 每次打开重置表单
  useEffect(() => {
    if (!open) return;
    setKind('youtube');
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

  // 识别到 YouTube 视频后尝试读取官方 oEmbed 标题，标题为空时自动填入
  useEffect(() => {
    if (!open || kind !== 'youtube' || !ytId) {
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
  }, [open, kind, ytId]);

  function onPickFile(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    if (!picked.type.startsWith('image/')) {
      toast.error('请选择图片文件');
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

  const canSubmit =
    !add.isPending &&
    title.trim().length > 0 &&
    (kind === 'youtube' ? !!ytId : !!file);

  async function submit() {
    if (!canSubmit) return;
    try {
      await add.mutateAsync({
        title: title.trim(),
        description: description.trim() || null,
        kind,
        youtubeId: kind === 'youtube' ? ytId : null,
        imageFile: kind === 'image' ? file : null,
      });
      toast.success('作品已添加到作品墙');
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '添加失败');
    }
  }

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
          <div className="mb-1 text-sm font-medium text-gray-700">作品类型</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setKind('youtube')}
              aria-pressed={kind === 'youtube'}
              className={cn(
                'inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
                kind === 'youtube'
                  ? 'border-brand bg-brand-soft text-brand-deep'
                  : 'border-black/10 text-gray-600 hover:bg-black/5 dark:border-white/10 dark:text-gray-300',
              )}
            >
              <Youtube className="h-4 w-4" />
              YouTube 视频
            </button>
            <button
              type="button"
              onClick={() => setKind('image')}
              aria-pressed={kind === 'image'}
              className={cn(
                'inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
                kind === 'image'
                  ? 'border-brand bg-brand-soft text-brand-deep'
                  : 'border-black/10 text-gray-600 hover:bg-black/5 dark:border-white/10 dark:text-gray-300',
              )}
            >
              <ImageIcon className="h-4 w-4" />
              图片
            </button>
          </div>
        </div>

        {kind === 'youtube' ? (
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700" htmlFor="showcase-url">
              YouTube 链接
            </label>
            <Input
              id="showcase-url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="粘贴视频链接，如 https://www.youtube.com/watch?v=… 或 https://youtu.be/…"
            />
            {url.trim() && !ytId && (
              <p className="mt-1 text-xs text-amber-600">
                没识别到视频 ID，请粘贴完整的 YouTube 视频链接（或 11 位视频 ID）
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
                  已识别视频 ID：<span className="font-mono">{ytId}</span>
                </p>
              </div>
            )}
          </div>
        ) : (
          <div>
            <div className="mb-1 text-sm font-medium text-gray-700">作品图片</div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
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
                点击选择图片（JPG / PNG / WebP / GIF，≤ 5MB）
              </button>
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
              placeholder={kind === 'youtube' ? '视频标题（识别到链接后会自动填入，可修改）' : '给作品起个标题'}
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
            一句话说明（选填）
          </label>
          <Textarea
            id="showcase-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            maxLength={200}
            placeholder="例如：2026 春季宣传片 / 某项目成片"
          />
        </div>
      </div>
    </Modal>
  );
}
