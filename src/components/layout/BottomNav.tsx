import { useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Package, ScanSearch, History, Settings } from 'lucide-react';

const navItems = [
  { path: '/', icon: LayoutDashboard, label: 'Home' },
  { path: '/items', icon: Package, label: 'Items' },
  { path: '/verify', icon: ScanSearch, label: 'Verify' },
  { path: '/history', icon: History, label: 'History' },
  { path: '/settings', icon: Settings, label: 'Settings' },
];

export function BottomNav() {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 lg:hidden glass border-t border-dark-700/70 safe-bottom">
      <div className="max-w-[1240px] mx-auto grid grid-cols-5 items-end px-2 pt-1.5 pb-1">
        {navItems.map((item) => {
          const isActive = item.path === '/'
            ? location.pathname === '/'
            : location.pathname.startsWith(item.path) || (item.path === '/verify' && location.pathname.startsWith('/count'));
          const isVerify = item.path === '/verify';

          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className="relative flex flex-col items-center justify-end gap-1 pt-1 pb-1 min-h-[48px] cursor-pointer active:scale-95 transition-transform duration-150"
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
            >
              {isVerify ? (
                <div
                  className={`w-[46px] h-[46px] -mt-5 rounded-2xl grid place-items-center transition-all duration-200 ${
                    isActive
                      ? 'bg-gradient-to-b from-primary-400 to-primary-600 shadow-glow'
                      : 'bg-dark-800 border border-dark-600 text-dark-300'
                  }`}
                >
                  <item.icon size={22} strokeWidth={2.3} className={isActive ? 'text-white' : ''} />
                </div>
              ) : (
                <div className="relative flex flex-col items-center gap-1">
                  <item.icon
                    size={20}
                    strokeWidth={isActive ? 2.4 : 2}
                    className={isActive ? 'text-primary-400' : 'text-dark-400'}
                  />
                  <span
                    className={`text-[10px] leading-none tracking-tight ${
                      isActive ? 'font-bold text-primary-400' : 'font-medium text-dark-500'
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
