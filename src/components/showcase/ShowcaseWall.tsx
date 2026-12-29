import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clapperboard,
  Image as ImageIcon,
  Play,
  Plus,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import { isAdmin } from '../../lib/rbac';
import {
  showcaseImageUrl,
  youtubeEmbed,
  youtubeThumb,
  youtubeWatchUrl,
} from '../../lib/showcase';
import {
  useDeleteShowcaseItem,
  useShowcaseItems,
} from '../../hooks/queries/useShowcase';
import { useToast } from '../ui/Toast';
import { ShowcaseFormModal } from './ShowcaseFormModal';
import { cn } from '../ui/cn';
import type { Profile, ShowcaseItem } from '../../types/database';

const COLLAPSED_COUNT = 6;

function formatDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

/** YouTube 缩略图：优先 maxresdefault，缺失时回退 hqdefault。 */
function YouTubeThumb({ id, alt, className }: { id: string; alt: string; className?: string }) {
  const [src, setSrc] = useState(() => youtubeThumb(id, 'max'));
  useEffect(() => setSrc(youtubeThumb(id, 'max')), [id]);
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      className={className}
      onError={() => {
        const hq = youtubeThumb(id, 'hq');
        if (src !== hq) setSrc(hq);
      }}
    />
  );
}

/**
 * 任务墙最上方的团队作品墙：全员可见、不分组的大图展示区。
 * 作品以 YouTube 视频为主，也支持图片；组长与管理员可添加，仅管理员可删除。
 */
export function ShowcaseWall() {
  const { profile } = useAuth();
  const toast = useToast();
  const { data: items = [], isLoading, isError, error } = useShowcaseItems();
  const remove = useDeleteShowcaseItem();
  const { data: profiles = [] } = useQuery({
    queryKey: ['profiles'],
    queryFn: async () => {
      const { data, error: err } = await supabase.from('profiles').select('*').order('display_name');
      if (err) throw err;
      return data as Profile[];
    },
  });
  const [addOpen, setAddOpen] = useState(false);
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  const canAdd = !!profile && (isAdmin(profile) || profile.role === 'L2_leader');
  const canDelete = isAdmin(profile);
  const profilesById = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const visible = expanded ? items : items.slice(0, COLLAPSED_COUNT);
  const activeIndex = lightboxId ? items.findIndex((i) => i.id === lightboxId) : -1;
  const active = activeIndex >= 0 ? items[activeIndex] : null;

  // 预览关闭 / 作品被删时清理 lightboxId
  useEffect(() => {
    if (lightboxId && !items.some((i) => i.id === lightboxId)) setLightboxId(null);
  }, [items, lightboxId]);

  // 预览键盘操作：Esc 关闭，左右切换
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxId(null);
      if (e.key === 'ArrowLeft' && items.length > 1) {
        setLightboxId(items[(activeIndex - 1 + items.length) % items.length].id);
      }
      if (e.key === 'ArrowRight' && items.length > 1) {
        setLightboxId(items[(activeIndex + 1) % items.length].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, activeIndex, items]);

  function stepLightbox(step: -1 | 1) {
    if (items.length < 2 || activeIndex < 0) return;
    setLightboxId(items[(activeIndex + step + items.length) % items.length].id);
  }

  function handleDelete(item: ShowcaseItem) {
    if (!window.confirm(`确定删除作品「${item.title}」吗？此操作不可撤销。`)) return;
    remove.mutate(item, {
      onSuccess: () => {
        toast.success('作品已删除');
        if (lightboxId === item.id) setLightboxId(null);
      },
      onError: (e) => toast.error(e instanceof Error ? e.message : '删除失败'),
    });
  }

  // 数据表尚未部署：仅对可添加的人给出提示，普通成员不显示占位
  if (isError) {
    if (!canAdd) return null;
    return (
      <section
        aria-label="团队作品墙"
        className="mb-3 rounded-2xl border border-dashed border-black/10 px-4 py-3 text-xs text-gray-400 dark:border-white/10"
        title={error instanceof Error ? error.message : undefined}
      >
        团队作品墙待后端部署：数据表 showcase_items 与存储桶 showcase 尚未就绪，部署后这里会展示团队作品。
      </section>
    );
  }

  if (isLoading) {
    return (
      <section
        aria-label="团队作品墙"
        className="mb-3 overflow-hidden rounded-3xl bg-gradient-to-br from-stone-900 via-stone-900 to-[#5b1f1b] p-4 sm:p-5"
      >
        <div className="mb-3 h-6 w-40 animate-pulse rounded-full bg-white/10" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="aspect-video animate-pulse rounded-2xl bg-white/10" />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="团队作品墙"
      data-testid="showcase-wall"
      className="relative mb-3 overflow-hidden rounded-3xl bg-gradient-to-br from-stone-900 via-stone-900 to-[#5b1f1b] p-4 text-white shadow-lift sm:p-5"
    >
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-amber-500/10 blur-3xl" />

      <div className="relative">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-white/90 ring-1 ring-white/15">
            <Clapperboard className="h-3.5 w-3.5 text-brand" />
            团队作品墙
          </span>
          <h2 className="text-base font-bold sm:text-lg">我们的作品</h2>
          <span className="text-xs text-white/60">
            {items.length > 0
              ? `${items.length} 个作品 · 点击播放 / 查看大图`
              : '整个团队的作品展示'}
          </span>
          {canAdd && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="ml-auto inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-stone-900 shadow-sm transition-colors hover:bg-brand hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              添加作品
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-white/[0.04] px-4 py-10 text-center">
            <Clapperboard className="mb-2 h-8 w-8 text-white/40" />
            <p className="text-sm font-medium text-white/85">还没有作品</p>
            <p className="mt-1 text-xs text-white/55">
              {canAdd
                ? '把团队做过的 YouTube 视频或图片放上来，整个团队都能看到'
                : '组长或管理员添加后，这里会展示团队的 YouTube 视频和图片'}
            </p>
            {canAdd && (
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                className="mt-3 inline-flex items-center gap-1 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-900 transition-colors hover:bg-brand hover:text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                添加第一个作品
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((item) => {
                const author = profilesById.get(item.created_by)?.display_name ?? '未知';
                const imageUrl = showcaseImageUrl(item.image_path);
                return (
                  <article
                    key={item.id}
                    data-showcase-id={item.id}
                    data-showcase-kind={item.kind}
                    className="group relative overflow-hidden rounded-2xl bg-black/40 ring-1 ring-white/10 transition-all hover:shadow-lift hover:ring-brand/60"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxId(item.id)}
                      aria-label={`播放或查看作品：${item.title}`}
                      className="block w-full text-left"
                    >
                      <div className="relative aspect-video w-full overflow-hidden bg-black/50">
                        {item.kind === 'youtube' && item.youtube_id ? (
                          <YouTubeThumb
                            id={item.youtube_id}
                            alt={item.title}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        ) : imageUrl ? (
                          <img
                            src={imageUrl}
                            alt={item.title}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-xs text-white/50">
                            图片不可用
                          </div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
                        <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                          {item.kind === 'youtube' ? (
                            <>
                              <Youtube className="h-3 w-3 text-red-400" />
                              YouTube
                            </>
                          ) : (
                            <>
                              <ImageIcon className="h-3 w-3 text-sky-300" />
                              图片
                            </>
                          )}
                        </span>
                        {item.kind === 'youtube' && (
                          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90 text-stone-900 shadow-lg transition-transform duration-200 group-hover:scale-110">
                              <Play className="ml-0.5 h-5 w-5 fill-current" />
                            </span>
                          </span>
                        )}
                        <div className="absolute inset-x-0 bottom-0 p-3">
                          <h3 className="line-clamp-1 text-sm font-semibold text-white drop-shadow">
                            {item.title}
                          </h3>
                          <p className="mt-0.5 text-[11px] text-white/70">
                            {author} · {formatDate(item.created_at)}
                          </p>
                        </div>
                      </div>
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDelete(item)}
                        disabled={remove.isPending}
                        aria-label={`删除作品：${item.title}`}
                        title="删除作品（仅管理员）"
                        className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white/80 backdrop-blur-sm transition-colors hover:bg-red-500 hover:text-white disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
            {items.length > COLLAPSED_COUNT && (
              <div className="mt-3 flex justify-center">
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium text-white/85 transition-colors hover:bg-white/20"
                >
                  {expanded ? (
                    <>
                      收起
                      <ChevronUp className="h-3.5 w-3.5" />
                    </>
                  ) : (
                    <>
                      展开全部 {items.length} 个作品
                      <ChevronDown className="h-3.5 w-3.5" />
                    </>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {canAdd && <ShowcaseFormModal open={addOpen} onClose={() => setAddOpen(false)} />}

      {active && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`作品预览：${active.title}`}
          data-testid="showcase-lightbox"
          onClick={() => setLightboxId(null)}
        >
          <button
            type="button"
            aria-label="关闭作品预览"
            onClick={() => setLightboxId(null)}
            className="absolute right-4 top-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          {items.length > 1 && (
            <>
              <button
                type="button"
                aria-label="上一个作品"
                onClick={(e) => {
                  e.stopPropagation();
                  stepLightbox(-1);
                }}
                className="absolute left-2 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/25 sm:left-5"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label="下一个作品"
                onClick={(e) => {
                  e.stopPropagation();
                  stepLightbox(1);
                }}
                className="absolute right-2 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/25 sm:right-5"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}
          <div
            className="relative w-full max-w-5xl px-8 sm:px-12"
            onClick={(e) => e.stopPropagation()}
          >
            {active.kind === 'youtube' && active.youtube_id ? (
              <div className="aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-2xl">
                <iframe
                  key={active.id}
                  src={youtubeEmbed(active.youtube_id)}
                  title={active.title}
                  className="h-full w-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              </div>
            ) : (
              <div className="flex max-h-[76vh] items-center justify-center overflow-hidden rounded-2xl bg-black/40">
                {showcaseImageUrl(active.image_path) ? (
                  <img
                    src={showcaseImageUrl(active.image_path) ?? ''}
                    alt={active.title}
                    className="max-h-[76vh] w-auto max-w-full object-contain"
                  />
                ) : (
                  <div className="px-8 py-16 text-sm text-white/60">图片不可用</div>
                )}
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-white">
              <h3 className="text-base font-semibold">{active.title}</h3>
              <span className="text-xs text-white/60">
                {profilesById.get(active.created_by)?.display_name ?? '未知'} ·{' '}
                {formatDate(active.created_at)}
              </span>
              {active.kind === 'youtube' && active.youtube_id && (
                <a
                  href={youtubeWatchUrl(active.youtube_id)}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-auto text-xs font-medium text-white/80 underline hover:text-white"
                >
                  在 YouTube 打开 ↗
                </a>
              )}
            </div>
            {active.description && (
              <p className="mt-1 text-sm text-white/75">{active.description}</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
