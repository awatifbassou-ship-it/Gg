import { useUnread } from '@/lib/useUnread';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Home, PlaySquare, PlusSquare, Bell, User, Search, MessageCircle } from 'lucide-react';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';

export default function BottomNav() {
  const { t } = useI18n();
  const { profile } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const unread = useUnread();

  const items = [
    { to: '/', icon: Home, label: t('home') },
    { to: '/reels', icon: PlaySquare, label: t('reels') },
    { to: '/create', icon: PlusSquare, label: t('create') },
    { to: '/activity', icon: Bell, label: t('activity') },
    { to: profile ? `/u/${profile.username}` : '/signin', icon: User, label: t('profile') },
  ];

  const isActive = (to: string) =>
    to === '/' ? location.pathname === '/' : location.pathname.startsWith(to.split('?')[0]);

  return (
    <>
      {/* Mobile top-right message + search shortcuts live in TopBar; this is the 5-tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-neutral-200 bg-white">
        {items.map(({ to, icon: Icon, label }) => (
          <Link
            key={to}
            to={to}
            aria-label={label}
            className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] ${
              isActive(to) ? 'text-neutral-900' : 'text-neutral-400'
            }`}
          >
            <span className="relative">
              <Icon size={22} strokeWidth={isActive(to) ? 2.4 : 1.8} />
              {to === '/activity' && unread > 0 && (
                <span className="absolute -end-2 -top-1 rounded-full bg-red-600 px-1 text-[9px] text-white">{unread > 99 ? '99+' : unread}</span>
              )}
            </span>
            {label}
          </Link>
        ))}
      </nav>
      {/* Desktop: message + search buttons fixed */}
      <div className="fixed bottom-20 end-4 z-40 hidden flex-col gap-2 md:flex">
        <button
          onClick={() => navigate('/search')}
          aria-label={t('search')}
          className="rounded-full border border-neutral-200 bg-white p-3 shadow hover:bg-neutral-50"
        >
          <Search size={20} />
        </button>
        <Link
          to="/messages"
          aria-label={t('messages')}
          className="rounded-full border border-neutral-200 bg-white p-3 shadow hover:bg-neutral-50"
        >
          <MessageCircle size={20} />
        </Link>
      </div>
    </>
  );
}
