import { useRef } from 'react';
import { NavLink } from 'react-router-dom';
import { LayoutGrid, CalendarDays, Lightbulb, MessagesSquare, Bell, Shield, Settings, Trophy, Users } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useImportantUnreadCount, useUnreadNotificationCount } from '../../hooks/queries/useNotifications';
import { useUnreadMentions } from '../../hooks/queries/useMentions';
import { Logo } from '../common/Logo';
import { isAdmin } from '../../lib/rbac';
import { emitEasterEgg } from '../../lib/easterEggBus';
import { cn } from '../ui/cn';

const NAV_ITEMS = [
  { to: '/', label: '任务墙', icon: LayoutGrid, end: true },
  { to: '/calendar', label: '日历', icon: CalendarDays },
  { to: '/points', label: '积分榜', icon: Trophy },
  { to: '/ideas', label: '想法箱', icon: Lightbulb },
  { to: '/chat', label: '聊天', icon: MessagesSquare },
  { to: '/notifications', label: '通知', icon: Bell },
  { to: '/people', label: '成员', icon: Users },
  { to: '/settings', label: '个人设置', icon: Settings },
] as const;

export function Sidebar() {
  const { profile } = useAuth();
  const showAdminLink = isAdmin(profile);
  const unreadCount = useUnreadNotificationCount();
  const importantUnread = useImportantUnreadCount();
  const { unread: unreadMentions } = useUnreadMentions();
  const mentionCount = unreadMentions.length;
  const logoTapsRef = useRef<number[]>([]);

  /** 隐藏彩蛋：1.5 秒内连点 5 下 Logo，掉一场彩纸雨。 */
  function handleLogoClick() {
    const now = Date.now();
    const taps = logoTapsRef.current.filter((t) => now - t < 1500);
    taps.push(now);
    logoTapsRef.current = taps;
    if (taps.length >= 5) {
      logoTapsRef.current = [];
      emitEasterEgg({ kind: 'logo-confetti' });
    }
  }

  const items = showAdminLink
    ? [...NAV_ITEMS.slice(0, 6), { to: '/admin', label: '管理面板', icon: Shield }, ...NAV_ITEMS.slice(6)]
    : NAV_ITEMS;

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-black/5 bg-[var(--tp-surface)] p-4">
      <button
        type="button"
        data-testid="sidebar-logo"
        onClick={handleLogoClick}
        title="YFC 任务台"
        className="mb-6 flex items-center gap-2 rounded-xl px-2 py-1 text-left select-none focus:outline-none"
      >
        <Logo className="h-9 w-9" />
        <span className="text-base font-bold tracking-tight">YFC 任务台</span>
      </button>
      <nav className="flex flex-col gap-1">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={'end' in item ? item.end : false}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-brand text-white shadow-sm'
                  : 'text-gray-600 hover:bg-black/5 hover:text-brand',
              )
            }
          >
            {({ isActive }) => (
              <>
                <item.icon className="h-5 w-5" />
                {item.label}
                {item.to === '/notifications' && unreadCount > 0 && (
                  <span
                    className={cn(
                      'ml-auto flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-semibold leading-none',
                      isActive
                        ? importantUnread > 0
                          ? 'bg-white text-rose-600'
                          : 'bg-white/25 text-white'
                        : importantUnread > 0
                          ? 'bg-rose-500 text-white'
                          : 'bg-brand text-white',
                    )}
                    title={
                      importantUnread > 0
                        ? `${unreadCount} 条未读通知（含 ${importantUnread} 个重要任务）`
                        : `${unreadCount} 条未读通知`
                    }
                  >
                    {importantUnread > 0 ? '! ' : ''}
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
                {item.to === '/chat' && mentionCount > 0 && (
                  <span
                    className="ml-auto flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-bold leading-none text-amber-950"
                    title={`${mentionCount} 条消息 @ 了你`}
                  >
                    @{mentionCount > 99 ? '99+' : mentionCount}
                  </span>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto px-2 text-xs text-gray-400">v0.1 · YFC Headquarters</div>
    </aside>
  );
}
