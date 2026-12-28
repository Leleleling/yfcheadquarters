import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';
import type { Profile } from '../types/database';
import { UserAvatar } from '../components/common/UserAvatar';
import { Logo } from '../components/common/Logo';
import { Modal } from '../components/ui/Modal';
import { Input } from '../components/ui/Input';
import { Button } from '../components/ui/Button';
import { useToast } from '../components/ui/Toast';
import { ROLE_LABEL } from '../types/database';

const FORGOT_PASSWORD_URL =
  'https://teams.cloud.microsoft/l/message/19:065897b3ab874f9398ec5ea8c52ab397@thread.tacv2/1794883025910?tenantId=c02857c0-4c7f-497a-a5dd-07cf333725e2&groupId=45332733-c7b9-4f57-b40b-926cc2168bd7&parentMessageId=1794883025910&teamName=BLSO&channelName=0%20Youth%20for%20Christ%20%E7%A4%BE%E5%AA%92%E9%A1%B9%E7%9B%AE&createdTime=1794883025910&ngc=true';

export default function Login() {
  const navigate = useNavigate();
  const { signIn } = useAuth();
  const toast = useToast();
  const [selected, setSelected] = useState<Profile | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  const { data: profiles = [], isLoading } = useQuery({
    queryKey: ['profiles'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('display_name');
      if (error) throw error;
      return data as Profile[];
    },
  });

  async function handleSubmit() {
    if (!selected) return;
    if (!/^[A-Za-z0-9]{6}$/.test(pin)) {
      setError('请输入 6 位字母或数字 PIN 码');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await signIn(selected.email, pin);
      navigate('/');
    } catch {
      setError('PIN 错误，请重试');
    } finally {
      setSubmitting(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(FORGOT_PASSWORD_URL);
      toast.success('链接已复制');
    } catch {
      toast.error('复制失败，请手动选中链接复制');
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--tp-bg)] px-4">
      <div className="mb-8 text-center">
        <Logo className="mx-auto mb-3 h-14 w-14" />
        <h1 className="text-2xl font-bold tracking-tight text-gray-900">YFC 任务台</h1>
        <p className="mt-1 text-sm text-gray-500">选择你的名字，输入 PIN 登录</p>
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-400">加载人员名单…</p>
      ) : (
        <div className="grid w-full max-w-2xl grid-cols-2 gap-3 sm:grid-cols-3">
          {profiles.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                setSelected(p);
                setPin('');
                setError('');
              }}
              className="tp-surface flex items-center gap-3 rounded-2xl border p-3 text-left transition-all hover:border-brand/40 hover:bg-brand/5"
            >
              <UserAvatar user={p} size={40} />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-gray-900">{p.display_name}</div>
                <div className="text-xs text-gray-500">{ROLE_LABEL[p.role]}</div>
              </div>
            </button>
          ))}
        </div>
      )}

      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={`登录为 ${selected?.display_name ?? ''}`}
        subtitle="请输入 6 位 PIN 码"
      >
        <Input
          autoFocus
          maxLength={6}
          placeholder="••••••"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          className="text-center text-2xl tracking-[0.5em]"
        />
        {error && <p className="mt-2 text-sm text-brand">{error}</p>}
        <div className="mt-5 flex justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={() => setForgotOpen(true)}>
            忘记密码？
          </Button>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setSelected(null)}>
              取消
            </Button>
            <Button onClick={handleSubmit} disabled={submitting}>
              {submitting ? '登录中…' : '登录'}
            </Button>
          </div>
        </div>
      </Modal>

      <button
        type="button"
        onClick={() => setForgotOpen(true)}
        className="mt-6 text-xs font-medium text-gray-400 underline-offset-4 transition-colors hover:text-brand hover:underline"
      >
        忘记密码？
      </button>

      <Modal
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="忘记密码"
        subtitle="PIN 重置请联系管理员，或打开下方团队消息链接"
      >
        <p className="text-sm text-gray-600 dark:text-gray-300">
          忘记登录 PIN 或需要重置账号？请通过以下链接查看管理员发布的重置指引：
        </p>
        <a
          href={FORGOT_PASSWORD_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 flex items-center gap-2 rounded-xl border border-brand/20 bg-brand-soft/60 px-3 py-2.5 text-sm font-semibold text-brand-deep transition-colors hover:bg-brand/15 dark:text-[#F09A91]"
        >
          <ExternalLink className="h-4 w-4 shrink-0" />
          打开重置指引（Teams 消息）
        </a>
        <div className="mt-3 flex items-center gap-2">
          <input
            readOnly
            value={FORGOT_PASSWORD_URL}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="密码重置链接"
            className="tp-surface tp-border h-9 min-w-0 flex-1 rounded-lg border px-2.5 text-[11px] text-gray-500 outline-none"
          />
          <Button variant="outline" size="sm" onClick={() => void copyLink()}>
            复制链接
          </Button>
        </div>
      </Modal>
    </div>
  );
}
