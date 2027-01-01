import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { supabase } from '../../lib/supabase';
import { SHOWCASE_BUCKET, uploadShowcaseImage } from '../../lib/showcase';
import type { ShowcaseItem, ShowcaseKind, ShowcasePlatform } from '../../types/database';

/** 团队作品墙列表：全员可见、不分组，按添加时间倒序。 */
export function useShowcaseItems() {
  return useQuery({
    queryKey: ['showcase-items'],
    staleTime: 30_000,
    retry: false,
    queryFn: async (): Promise<ShowcaseItem[]> => {
      const { data, error } = await supabase
        .from('showcase_items')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as ShowcaseItem[];
    },
  });
}

/**
 * 有视频作品发布的日子：'yyyy-MM-dd'（本地日期）→ 当天发布的视频列表。
 * 视频 = kind 为 youtube（长视频）或 short（YouTube Shorts / Instagram 小视频）；图片不计。
 * 复用作品墙查询缓存；作品表缺失时为空 Map（日历不显示星星、不报错）。
 */
export function useShowcaseVideoDays(): Map<string, ShowcaseItem[]> {
  const { data } = useShowcaseItems();
  return useMemo(() => {
    const m = new Map<string, ShowcaseItem[]>();
    (data ?? []).forEach((it) => {
      if (it.kind !== 'youtube' && it.kind !== 'short') return;
      const key = format(new Date(it.created_at), 'yyyy-MM-dd');
      const arr = m.get(key) ?? [];
      arr.push(it);
      m.set(key, arr);
    });
    return m;
  }, [data]);
}

export interface ShowcaseDraft {
  title: string;
  description: string | null;
  kind: ShowcaseKind;
  /** 仅 kind='short' 使用 */
  platform?: ShowcasePlatform | null;
  youtubeId?: string | null;
  instagramUrl?: string | null;
  imageFile?: File | null;
}

function friendlyInsertError(message: string): string | null {
  if (/relation .*showcase_items.* does not exist|Could not find the table|PGRST205/i.test(message)) {
    return '作品墙数据表尚未部署，请联系管理员或后端';
  }
  if (/row-level security/i.test(message)) {
    return '只有组长和管理员可以添加作品';
  }
  return null;
}

/** 添加作品：图片先上传 showcase 公开桶，再写入 showcase_items；失败时清理刚上传的图片。 */
export function useAddShowcaseItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (draft: ShowcaseDraft): Promise<ShowcaseItem> => {
      const { data: auth } = await supabase.auth.getUser();
      const myId = auth.user?.id;
      if (!myId) throw new Error('未登录');

      let imagePath: string | null = null;
      if (draft.kind === 'image') {
        if (!draft.imageFile) throw new Error('请选择图片');
        imagePath = await uploadShowcaseImage(draft.imageFile);
      }

      const platform = draft.kind === 'short' ? (draft.platform ?? null) : null;
      const useYouTube = draft.kind === 'youtube' || (draft.kind === 'short' && platform === 'youtube');
      const useInstagram = draft.kind === 'short' && platform === 'instagram';

      const { data, error } = await supabase
        .from('showcase_items')
        .insert({
          title: draft.title.trim(),
          description: draft.description?.trim() || null,
          kind: draft.kind,
          platform,
          youtube_id: useYouTube ? (draft.youtubeId ?? null) : null,
          instagram_url: useInstagram ? (draft.instagramUrl ?? null) : null,
          image_path: imagePath,
          created_by: myId,
        })
        .select('*')
        .single();

      if (error) {
        if (imagePath) {
          void supabase.storage
            .from(SHOWCASE_BUCKET)
            .remove([imagePath])
            .then(
              () => undefined,
              () => undefined,
            );
        }
        throw new Error(friendlyInsertError(error.message) ?? error.message);
      }
      return data as ShowcaseItem;
    },
    onSuccess: (item) => {
      qc.setQueryData<ShowcaseItem[]>(['showcase-items'], (old = []) => [
        item,
        ...old.filter((x) => x.id !== item.id),
      ]);
      void qc.invalidateQueries({ queryKey: ['showcase-items'] });
    },
  });
}

/** 删除作品：RLS 只允许管理员；图片作品同时清理存储对象（清理失败不影响记录删除）。 */
export function useDeleteShowcaseItem() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (item: ShowcaseItem): Promise<string> => {
      const { error } = await supabase.from('showcase_items').delete().eq('id', item.id);
      if (error) {
        if (/row-level security/i.test(error.message)) {
          throw new Error('只有管理员可以删除作品');
        }
        throw error;
      }
      if (item.kind === 'image' && item.image_path && !/^https?:\/\//i.test(item.image_path)) {
        void supabase.storage
          .from(SHOWCASE_BUCKET)
          .remove([item.image_path])
          .then(
            () => undefined,
            () => undefined,
          );
      }
      return item.id;
    },
    onSuccess: (id) => {
      qc.setQueryData<ShowcaseItem[]>(['showcase-items'], (old = []) => old.filter((x) => x.id !== id));
      void qc.invalidateQueries({ queryKey: ['showcase-items'] });
    },
  });
}
