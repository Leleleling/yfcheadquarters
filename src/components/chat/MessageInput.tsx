import { useRef, useState, type ChangeEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Send, Smile, Mic, Paperclip, Link2, AtSign } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { sendMessage } from '../../hooks/queries/useChat';
import { uploadChatMedia } from '../../lib/storage';
import { useToast } from '../ui/Toast';
import type { Profile } from '../../types/database';
import { Button } from '../ui/Button';
import { Textarea } from '../ui/Textarea';
import { cn } from '../ui/cn';

const QUICK_EMOJIS = ['😀', '😂', '😍', '👍', '🎉', '🔥', '😢', '🙏'];
const MAX_FILE_BYTES = 1024 * 1024; // 1MB
const MAX_VOICE_MS = 30_000; // 30s

type PendingFile = { path: string; name: string; kind: 'file' | 'voice' };
type PendingRef = { kind: 'task' | 'idea'; id: string; title: string };

export function MessageInput({
  conversationKey,
  me,
  members = [],
}: {
  conversationKey: string;
  me: Profile;
  members?: Profile[];
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [text, setText] = useState('');
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [pendingFile, setPendingFile] = useState<PendingFile | null>(null);
  const [pendingRef, setPendingRef] = useState<PendingRef | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerTab, setPickerTab] = useState<'task' | 'idea'>('task');
  const [pickerQuery, setPickerQuery] = useState('');
  const [mentionOpen, setMentionOpen] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');

  // 与聊天页共用缓存：只取标题，引用卡片不复制正文
  const { data: refTasks = [] } = useQuery({
    queryKey: ['ref-tasks'],
    queryFn: async () => {
      const { data } = await supabase.from('tasks').select('id,title').order('due_at');
      return (data ?? []) as { id: string; title: string }[];
    },
  });
  const { data: refIdeas = [] } = useQuery({
    queryKey: ['ref-ideas'],
    queryFn: async () => {
      const { data } = await supabase.from('ideas').select('id,title');
      return (data ?? []) as { id: string; title: string }[];
    },
  });
  const pickerList = (pickerTab === 'task' ? refTasks : refIdeas)
    .filter((x) => x.title.toLowerCase().includes(pickerQuery.trim().toLowerCase()))
    .slice(0, 8);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  const mentionMatches = mentionOpen
    ? members.filter((m) => m.display_name.toLowerCase().includes(mentionQuery.toLowerCase())).slice(0, 6)
    : [];

  // 输入框末尾正在输入的 @片段（含「请@张三」这种紧贴前文的写法）
  const MENTION_TAIL = /@([^\s@]*)$/;

  function applyMention(name: string) {
    setText((t) => t.replace(MENTION_TAIL, `@${name} `));
    setMentionOpen(false);
    setMentionQuery('');
  }

  function onChange(value: string) {
    setText(value);
    const m = value.match(MENTION_TAIL);
    if (m) {
      setMentionOpen(true);
      setMentionQuery(m[1]);
    } else {
      setMentionOpen(false);
    }
  }

  function startMention() {
    setText((t) => (t && !/\s$/.test(t) ? `${t} @` : `${t}@`));
    setMentionOpen(true);
    setMentionQuery('');
  }

  async function send() {
    const txt = text.trim();
    if (!txt && !pendingFile && !pendingRef) return;
    const refPayload = pendingRef
      ? pendingRef.kind === 'task'
        ? { referenced_task_id: pendingRef.id }
        : { referenced_idea_id: pendingRef.id }
      : {};
    setBusy(true);
    try {
      if (pendingFile) {
        await sendMessage({
          conversationKey,
          senderId: me.id,
          content: pendingFile.path,
          content_type: pendingFile.kind,
          queryClient: qc,
        });
      }
      // 有引用时把引用附加到文本消息；没有正文也要发一条可读的提示
      if (txt || pendingRef) {
        await sendMessage({
          conversationKey,
          senderId: me.id,
          content: txt || `${pendingRef!.kind === 'idea' ? '💡 想法：' : '📋 任务：'}${pendingRef!.title}`,
          content_type: 'text',
          ...refPayload,
          queryClient: qc,
        });
      }
      setText('');
      setPendingFile(null);
      setPendingRef(null);
      setPickerOpen(false);
      setPickerQuery('');
      setMentionOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '发送失败');
    } finally {
      setBusy(false);
    }
  }

  function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error('当前环境不支持录音');
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        const rec = new MediaRecorder(stream);
        recorderRef.current = rec;
        chunksRef.current = [];
        rec.ondataavailable = (e) => chunksRef.current.push(e.data);
        rec.onstop = () => {
          const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
          stream.getTracks().forEach((t) => t.stop());
          if (blob.size === 0) return;
          setBusy(true);
          uploadChatMedia(new File([blob], 'voice.webm', { type: 'audio/webm' }), conversationKey)
            .then((path) => setPendingFile({ path, name: '语音消息', kind: 'voice' }))
            .catch((e) => toast.error(e instanceof Error ? e.message : '语音上传失败'))
            .finally(() => setBusy(false));
        };
        rec.start();
        setRecording(true);
        setTimeout(() => {
          if (rec.state === 'recording') rec.stop();
        }, MAX_VOICE_MS);
      })
      .catch(() => toast.error('无法访问麦克风，请检查浏览器权限'));
  }

  function stopRecording() {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    setRecording(false);
  }

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      toast.error('文件不能超过 1MB');
      return;
    }
    setBusy(true);
    uploadChatMedia(file, conversationKey)
      .then((path) => setPendingFile({ path, name: file.name, kind: 'file' }))
      .catch((err) => toast.error(err instanceof Error ? err.message : '文件上传失败'))
      .finally(() => setBusy(false));
  }

  return (
    <div className="relative border-t border-black/5 bg-[var(--tp-surface)] p-3">
      {pendingFile && (
        <div className="mb-2 flex items-center gap-2 rounded-xl bg-black/5 px-3 py-2">
          <span className="text-sm text-gray-700">
            {pendingFile.kind === 'voice' ? '🎤' : '📎'} {pendingFile.name}
          </span>
          <button
            type="button"
            onClick={() => setPendingFile(null)}
            className="ml-auto text-gray-400 hover:text-gray-600"
            aria-label="移除附件"
          >
            ✕
          </button>
        </div>
      )}
      {pendingRef && (
        <div className="mb-2 flex items-center gap-2 rounded-xl border border-brand/20 bg-brand-soft/50 px-3 py-2 text-xs">
          <span className="font-medium text-brand-deep">
            {pendingRef.kind === 'idea' ? '💡 引用想法' : '📋 引用任务'}
          </span>
          <span className="min-w-0 flex-1 truncate text-gray-600" title={pendingRef.title}>
            {pendingRef.title}
          </span>
          <button
            type="button"
            onClick={() => setPendingRef(null)}
            aria-label="移除引用"
            className="text-gray-400 hover:text-gray-600"
          >
            ✕
          </button>
        </div>
      )}
      {pickerOpen && (
        <div className="absolute bottom-full left-3 z-10 mb-1 w-72 overflow-hidden rounded-xl bg-[var(--tp-surface)] shadow-lift ring-1 ring-black/5">
          <div className="flex items-center gap-1 p-2">
            {(['task', 'idea'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setPickerTab(tab);
                  setPickerQuery('');
                }}
                className={cn(
                  'rounded-md px-2 py-1 text-xs font-medium',
                  pickerTab === tab ? 'bg-brand-soft text-brand-deep' : 'text-gray-500 hover:bg-black/5',
                )}
              >
                {tab === 'task' ? '任务' : '想法'}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              className="ml-auto rounded-md px-2 py-1 text-xs text-gray-400 hover:bg-black/5"
            >
              关闭
            </button>
          </div>
          <input
            autoFocus
            value={pickerQuery}
            onChange={(e) => setPickerQuery(e.target.value)}
            placeholder={pickerTab === 'task' ? '搜索任务标题' : '搜索想法标题'}
            aria-label="搜索可引用内容"
            className="tp-surface tp-border mx-2 mb-2 h-8 w-[calc(100%-1rem)] rounded-lg border px-2 text-xs outline-none focus:border-brand"
          />
          <div className="max-h-52 overflow-y-auto border-t border-black/5">
            {pickerList.length === 0 ? (
              <p className="p-3 text-xs text-gray-400">没有可引用的内容</p>
            ) : (
              pickerList.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPendingRef({ kind: pickerTab, id: item.id, title: item.title });
                    setPickerOpen(false);
                    setPickerQuery('');
                  }}
                  className="flex w-full items-center gap-2 border-b border-black/5 px-3 py-2 text-left text-xs last:border-0 hover:bg-black/5"
                >
                  <span>{pickerTab === 'task' ? '📋' : '💡'}</span>
                  <span className="min-w-0 truncate">{item.title}</span>
                </button>
              ))
            )}
          </div>
        </div>
      )}
      {mentionOpen && mentionMatches.length > 0 && (
        <div className="absolute bottom-full left-3 mb-1 w-56 overflow-hidden rounded-xl bg-[var(--tp-surface)] shadow-lift ring-1 ring-black/5">
          {mentionMatches.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => applyMention(m.display_name)}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-black/5"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-xs text-white">
                {m.display_name.slice(0, 1)}
              </span>
              {m.display_name}
            </button>
          ))}
        </div>
      )}
      {showEmoji && (
        <div className="absolute bottom-full left-3 mb-1 flex gap-1 rounded-xl bg-[var(--tp-surface)] p-1 shadow-lift ring-1 ring-black/5">
          {QUICK_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => {
                setText((t) => t + em);
                setShowEmoji(false);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-lg hover:bg-black/5"
            >
              {em}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2">
        <button
          type="button"
          onClick={() => setShowEmoji((s) => !s)}
          className="flex h-10 w-10 items-center justify-center rounded-lg text-gray-500 hover:bg-black/5"
          aria-label="表情"
        >
          <Smile className="h-5 w-5" />
        </button>
        <button
          type="button"
          onMouseDown={startRecording}
          onMouseUp={stopRecording}
          onMouseLeave={() => recording && stopRecording()}
          className={cn(
            'flex h-10 w-10 items-center justify-center rounded-lg hover:bg-black/5',
            recording ? 'text-brand' : 'text-gray-500',
          )}
          aria-label="按住录音（≤30秒）"
        >
          <Mic className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex h-10 w-10 items-center justify-center rounded-lg text-gray-500 hover:bg-black/5"
          aria-label="上传文件（≤1MB）"
        >
          <Paperclip className="h-5 w-5" />
        </button>
        <input ref={fileRef} type="file" className="hidden" onChange={onFile} />
        <button
          type="button"
          onClick={startMention}
          aria-label="@ 提及成员"
          title="@ 提及成员（被提及的人会在聊天、任务卡片与通知里看到提示）"
          className={cn(
            'flex h-10 w-10 items-center justify-center rounded-lg hover:bg-black/5',
            mentionOpen ? 'text-brand' : 'text-gray-500',
          )}
        >
          <AtSign className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => setPickerOpen((s) => !s)}
          aria-label="引用任务或想法"
          title="引用任务或想法"
          className={cn(
            'flex h-10 w-10 items-center justify-center rounded-lg hover:bg-black/5',
            pickerOpen || pendingRef ? 'text-brand' : 'text-gray-500',
          )}
        >
          <Link2 className="h-5 w-5" />
        </button>
        <Textarea
          value={text}
          onChange={(e) => onChange(e.target.value)}
          placeholder="输入消息，回车发送，Shift+回车换行，输入 @ 提及…"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          rows={1}
          className="max-h-32 min-h-[2.5rem] flex-1 resize-none break-words"
        />
        <Button
          disabled={busy || (!text.trim() && !pendingFile && !pendingRef)}
          onClick={() => void send()}
        >
          <Send className="h-5 w-5" />
        </Button>
      </div>
    </div>
  );
}
