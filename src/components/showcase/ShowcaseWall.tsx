import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Image as ImageIcon,
  Instagram,
  Play,
  Plus,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { isAdmin } from '../../lib/rbac';
import {
  instagramEmbedUrl,
  instagramTypeLabel,
  parseInstagramUrl,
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
import type { ShowcaseItem, ShowcaseKind } from '../../types/database';

const KIND_FILTERS: { key: 'all' | ShowcaseKind; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'youtube', label: 'YouTube 视频' },
  { key: 'short', label: '小视频' },
  { key: 'image', label: '图片' },
];

function formatDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

/** 卡片/预览通用的作品信息：视频 ID（长视频或 Shorts）与 Instagram 引用。 */
function resolveMedia(item: ShowcaseItem) {
  const ytId =
    item.kind === 'youtube' || (item.kind === 'short' && item.platform === 'youtube')
      ? item.youtube_id
      : null;
  const igRef =
    item.kind === 'short' && item.platform === 'instagram'
      ? parseInstagramUrl(item.instagram_url)
      : null;
  return { ytId, igRef };
}

/** 大字下方的第二行：备注 · 日期（不显示上传者）。 */
function subtitleOf(item: ShowcaseItem): string {
  return `${item.description ? `${item.description} · ` : ''}${formatDate(item.created_at)}`;
}

/** 完整分类徽标文案（大图使用）。 */
function kindBadgeLabel(item: ShowcaseItem, igRef: ReturnType<typeof parseInstagramUrl>): string {
  if (item.kind === 'youtube') return 'YouTube';
  if (item.kind === 'image') return '图片';
  if (item.platform === 'instagram') {
    return igRef ? `小视频 · Instagram ${instagramTypeLabel(igRef.type)}` : '小视频 · Instagram';
  }
  return '小视频 · Shorts';
}

/** 紧凑分类徽标文案（小卡片使用）。 */
function kindShortLabel(item: ShowcaseItem, igRef: ReturnType<typeof parseInstagramUrl>): string {
  if (item.kind === 'youtube') return 'YouTube';
  if (item.kind === 'image') return '图片';
  if (item.platform === 'instagram') return igRef ? instagramTypeLabel(igRef.type) : 'Instagram';
  return 'Shorts';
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

/** 作品封面：YouTube 缩略图 / Instagram 渐变封面 / 图片；均不可用时给出占位。 */
function CoverMedia({
  item,
  igRef,
  ytId,
  compact,
}: {
  item: ShowcaseItem;
  igRef: ReturnType<typeof parseInstagramUrl>;
  ytId: string | null;
  compact?: boolean;
}) {
  const imageUrl = showcaseImageUrl(item.image_path);
  const coverClass = cn(
    'h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]',
  );
  if (ytId) return <YouTubeThumb id={ytId} alt={item.title} className={coverClass} />;
  if (igRef) {
    return (
      <div
        className={cn(
          'flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#f9ce34] via-[#ee2a7b] to-[#6228d7] transition-transform duration-300 group-hover:scale-[1.03]',
        )}
      >
        <span
          className={cn(
            'flex items-center justify-center bg-white/20 ring-1 ring-white/30 backdrop-blur-sm',
            compact ? 'h-7 w-7 rounded-lg' : 'h-12 w-12 rounded-2xl',
          )}
        >
          <Instagram className={compact ? 'h-4 w-4 text-white' : 'h-6 w-6 text-white'} />
        </span>
        {!compact && (
          <span className="mt-1.5 text-xs font-semibold text-white/95">
            Instagram {instagramTypeLabel(igRef.type)}
          </span>
        )}
      </div>
    );
  }
  if (imageUrl) return <img src={imageUrl} alt={item.title} loading="lazy" className={coverClass} />;
  return (
    <div className="flex h-full w-full items-center justify-center text-xs text-white/50">
      图片不可用
    </div>
  );
}

/**
 * 任务墙顶部的团队作品墙（占整行约 2/3）：全员可见、不分组。
 * 排版：左侧一张大的「最新」作品，右侧一列可上下滚动的小作品卡片；组长与管理员可添加，仅管理员可删除。
 */
export function ShowcaseWall() {
  const { profile } = useAuth();
  const toast = useToast();
  const { data: items = [], isLoading, isError, error } = useShowcaseItems();
  const remove = useDeleteShowcaseItem();
  const [addOpen, setAddOpen] = useState(false);
  const [lightboxId, setLightboxId] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<'all' | ShowcaseKind>('all');

  const canAdd = !!profile && (isAdmin(profile) || profile.role === 'L2_leader');
  const canDelete = isAdmin(profile);

  const counts = useMemo(() => {
    const base: Record<'all' | ShowcaseKind, number> = {
      all: items.length,
      youtube: 0,
      short: 0,
      image: 0,
    };
    for (const it of items) base[it.kind] += 1;
    return base;
  }, [items]);

  const filtered = useMemo(
    () => (kindFilter === 'all' ? items : items.filter((i) => i.kind === kindFilter)),
    [items, kindFilter],
  );
  const hero = filtered[0] ?? null;
  const rest = filtered.slice(1);
  const activeIndex = lightboxId ? filtered.findIndex((i) => i.id === lightboxId) : -1;
  const active = activeIndex >= 0 ? filtered[activeIndex] : null;

  // 当前分类被删空时自动回到「全部」；预览对象失效时关闭预览
  useEffect(() => {
    if (kindFilter !== 'all' && counts[kindFilter] === 0) setKindFilter('all');
  }, [kindFilter, counts]);

  useEffect(() => {
    if (lightboxId && !items.some((i) => i.id === lightboxId)) setLightboxId(null);
  }, [items, lightboxId]);

  // 预览键盘操作：Esc 关闭，左右切换（在当前分类内）
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxId(null);
      if (e.key === 'ArrowLeft' && filtered.length > 1) {
        setLightboxId(filtered[(activeIndex - 1 + filtered.length) % filtered.length].id);
      }
      if (e.key === 'ArrowRight' && filtered.length > 1) {
        setLightboxId(filtered[(activeIndex + 1) % filtered.length].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, activeIndex, filtered]);

  function stepLightbox(step: -1 | 1) {
    if (filtered.length < 2 || activeIndex < 0) return;
    setLightboxId(filtered[(activeIndex + step + filtered.length) % filtered.length].id);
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
        className="rounded-2xl border border-dashed border-black/10 px-4 py-3 text-xs text-gray-400 dark:border-white/10"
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
        className="h-full overflow-hidden rounded-3xl bg-gradient-to-br from-stone-900 via-stone-900 to-[#5b1f1b] p-4 sm:p-5"
      >
        <div className="mb-3 h-6 w-40 animate-pulse rounded-full bg-white/10" />
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,38%)]">
          <div className="aspect-video animate-pulse rounded-2xl bg-white/10" />
          <div className="hidden flex-col gap-2 lg:flex">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-white/10" />
            ))}
          </div>
        </div>
      </section>
    );
  }

  const activeMedia = active ? resolveMedia(active) : { ytId: null, igRef: null };
  const heroMedia = hero ? resolveMedia(hero) : { ytId: null, igRef: null };

  return (
    <section
      aria-label="团队作品墙"
      data-testid="showcase-wall"
      className="relative flex h-full min-w-0 flex-col overflow-hidden rounded-3xl bg-gradient-to-br from-stone-900 via-stone-900 to-[#5b1f1b] p-4 text-white shadow-lift sm:p-5"
    >
      <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand/25 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full bg-amber-500/10 blur-3xl" />

      <div className="relative flex min-h-0 flex-1 flex-col">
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

        {items.length > 0 && (
          <div
            className="mb-3 flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="作品分类"
          >
            {KIND_FILTERS.map((f) => {
              const isActive = kindFilter === f.key;
              const n = counts[f.key];
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setKindFilter(f.key)}
                  aria-pressed={isActive}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors',
                    isActive
                      ? 'bg-white text-stone-900 shadow-sm'
                      : 'bg-white/10 text-white/75 hover:bg-white/20',
                  )}
                >
                  {f.key === 'youtube' && <Youtube className="h-3 w-3" />}
                  {f.key === 'short' && <Clapperboard className="h-3 w-3" />}
                  {f.key === 'image' && <ImageIcon className="h-3 w-3" />}
                  {f.label}
                  <span
                    className={cn(
                      'rounded-full px-1 text-[10px] font-semibold leading-4',
                      isActive ? 'bg-black/10 text-stone-700' : 'bg-white/10 text-white/70',
                    )}
                  >
                    {n}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-white/20 bg-white/[0.04] px-4 py-10 text-center">
            <Clapperboard className="mb-2 h-8 w-8 text-white/40" />
            <p className="text-sm font-medium text-white/85">还没有作品</p>
            <p className="mt-1 text-xs text-white/55">
              {canAdd
                ? '把团队做过的 YouTube 视频、小视频（Shorts / Instagram）或图片放上来，整个团队都能看到'
                : '组长或管理员添加后，这里会展示团队的 YouTube 视频、小视频和图片'}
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
        ) : hero ? (
          <div className="grid min-h-0 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,38%)]">
            {/* 左侧：最新作品大图 */}
            <article
              data-showcase-id={hero.id}
              data-showcase-hero="true"
              data-showcase-kind={hero.kind}
              data-showcase-platform={hero.platform ?? undefined}
              className="group relative min-w-0 self-start overflow-hidden rounded-2xl bg-black/40 ring-1 ring-white/10 transition-all hover:shadow-lift hover:ring-brand/60"
            >
              <button
                type="button"
                onClick={() => setLightboxId(hero.id)}
                aria-label={`播放或查看作品：${hero.title}`}
                className="block w-full text-left"
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-black/50">
                  <CoverMedia item={hero} igRef={heroMedia.igRef} ytId={heroMedia.ytId} />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-transparent" />
                  <span className="absolute left-3 top-3 flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                      最新
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
                      {hero.kind === 'youtube' ? (
                        <Youtube className="h-3 w-3 text-red-400" />
                      ) : hero.kind === 'short' ? (
                        hero.platform === 'instagram' ? (
                          <Instagram className="h-3 w-3 text-pink-300" />
                        ) : (
                          <Clapperboard className="h-3 w-3 text-amber-300" />
                        )
                      ) : (
                        <ImageIcon className="h-3 w-3 text-sky-300" />
                      )}
                      {kindBadgeLabel(hero, heroMedia.igRef)}
                    </span>
                  </span>
                  {heroMedia.ytId && (
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                      <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/90 text-stone-900 shadow-lg transition-transform duration-200 group-hover:scale-110">
                        <Play className="ml-0.5 h-6 w-6 fill-current" />
                      </span>
                    </span>
                  )}
                  <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4">
                    <h3 className="line-clamp-2 text-base font-bold text-white drop-shadow sm:text-lg">
                      {hero.title}
                    </h3>
                    <p className="mt-0.5 line-clamp-1 text-xs text-white/75">
                      {subtitleOf(hero)}
                    </p>
                  </div>
                </div>
              </button>
              {canDelete && (
                <button
                  type="button"
                  onClick={() => handleDelete(hero)}
                  disabled={remove.isPending}
                  aria-label={`删除作品：${hero.title}`}
                  title="删除作品（仅管理员）"
                  className="absolute right-2 top-2 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white/80 backdrop-blur-sm transition-colors hover:bg-red-500 hover:text-white disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </article>

            {/* 右侧：其余作品小卡片，可上下滚动 */}
            <div className="relative min-w-0">
              {rest.length > 0 ? (
                <div
                  data-testid="showcase-more"
                  className="tp-dark-scroll flex max-h-[280px] flex-col gap-2 overflow-y-auto pr-1 lg:absolute lg:inset-0 lg:h-full lg:max-h-none"
                >
                  {rest.map((item) => {
                    const { ytId, igRef } = resolveMedia(item);
                    return (
                      <article
                        key={item.id}
                        data-showcase-id={item.id}
                        data-showcase-kind={item.kind}
                        data-showcase-platform={item.platform ?? undefined}
                        className="group relative flex shrink-0 items-center rounded-xl bg-white/[0.06] ring-1 ring-white/10 transition-colors hover:bg-white/[0.12] hover:ring-brand/50"
                      >
                        <button
                          type="button"
                          onClick={() => setLightboxId(item.id)}
                          aria-label={`播放或查看作品：${item.title}`}
                          className="flex min-w-0 flex-1 items-center gap-2.5 p-2 text-left"
                        >
                          <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-black/50">
                            <CoverMedia item={item} igRef={igRef} ytId={ytId} compact />
                            <span className="absolute left-1 top-1 inline-flex items-center gap-0.5 rounded bg-black/60 px-1 py-px text-[9px] font-semibold leading-tight text-white backdrop-blur-sm">
                              {kindShortLabel(item, igRef)}
                            </span>
                            {ytId && (
                              <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-stone-900 shadow">
                                  <Play className="ml-px h-3 w-3 fill-current" />
                                </span>
                              </span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <h3 className="line-clamp-2 text-xs font-semibold leading-snug text-white">
                              {item.title}
                            </h3>
                            <p className="mt-0.5 line-clamp-1 text-[11px] text-white/60">
                              {subtitleOf(item)}
                            </p>
                          </div>
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            disabled={remove.isPending}
                            aria-label={`删除作品：${item.title}`}
                            title="删除作品（仅管理员）"
                            className="mr-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-black/40 text-white/70 transition-colors hover:bg-red-500 hover:text-white disabled:opacity-50"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="flex h-full min-h-[84px] items-center justify-center rounded-2xl border border-dashed border-white/15 bg-white/[0.03] px-3 text-center text-xs text-white/50">
                  暂无更多作品
                </div>
              )}
            </div>
          </div>
        ) : null}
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
          {filtered.length > 1 && (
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
            {active.kind === 'youtube' && activeMedia.ytId ? (
              <div className="aspect-video w-full overflow-hidden rounded-2xl bg-black shadow-2xl">
                <iframe
                  key={active.id}
                  src={youtubeEmbed(activeMedia.ytId)}
                  title={active.title}
                  className="h-full w-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              </div>
            ) : active.kind === 'short' && activeMedia.ytId ? (
              <div className="mx-auto aspect-[9/16] h-[min(78vh,160vw)] max-w-full overflow-hidden rounded-2xl bg-black shadow-2xl">
                <iframe
                  key={active.id}
                  src={youtubeEmbed(activeMedia.ytId)}
                  title={active.title}
                  className="h-full w-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              </div>
            ) : active.kind === 'short' && activeMedia.igRef ? (
              <div className="mx-auto h-[78vh] max-h-[760px] w-full max-w-[400px] overflow-hidden rounded-2xl bg-white shadow-2xl">
                <iframe
                  key={active.id}
                  src={instagramEmbedUrl(activeMedia.igRef)}
                  title={active.title}
                  className="h-full w-full"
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
              <span className="text-xs text-white/60">{formatDate(active.created_at)}</span>
              {activeMedia.ytId && (
                <a
                  href={youtubeWatchUrl(activeMedia.ytId)}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-auto text-xs font-medium text-white/80 underline hover:text-white"
                >
                  {active.kind === 'short' ? '在 YouTube Shorts 打开 ↗' : '在 YouTube 打开 ↗'}
                </a>
              )}
              {activeMedia.igRef && (
                <a
                  href={activeMedia.igRef.url}
                  target="_blank"
                  rel="noreferrer"
                  className="ml-auto text-xs font-medium text-white/80 underline hover:text-white"
                >
                  在 Instagram 打开 ↗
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
