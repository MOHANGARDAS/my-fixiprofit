import { useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Package, ScanSearch, History, Settings, PackageCheck, FileSpreadsheet,
} from 'lucide-react';

const navItems = [
  { path: '/', icon: LayoutDashboard, label: 'Overview' },
  { path: '/verify', icon: ScanSearch, label: 'Verification' },
  { path: '/jv', icon: FileSpreadsheet, label: 'JV Register' },
  { path: '/items', icon: Package, label: 'Stock Items' },
  { path: '/history', icon: History, label: 'History' },
  { path: '/settings', icon: Settings, label: 'Settings' },
];

export function Sidebar() {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <aside className="hidden lg:flex flex-col w-[248px] shrink-0 border-r border-dark-700/60 py-5 sticky top-14 h-[calc(100dvh-3.5rem)]">
      {/* Brand */}
      <div className="px-4 mb-6">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl grid place-items-center bg-gradient-to-b from-primary-400 to-primary-600 shadow-glow">
            <PackageCheck size={18} className="text-white" strokeWidth={2.4} />
          </div>
          <div className="min-w-0">
            <span className="block text-sm font-bold text-white leading-tight">Stock Verify</span>
            <p className="text-2xs text-dark-500">Inventory &amp; Stock Audit</p>
          </div>
        </div>
      </div>

      <div className="px-4 mb-2">
        <span className="label-xs">Workspace</span>
      </div>

      <nav className="flex-1 px-2.5 space-y-0.5">
        {navItems.map((item) => {
          const isActive = item.path === '/'
            ? location.pathname === '/'
            : location.pathname.startsWith(item.path) ||
              (item.path === '/verify' && (location.pathname.startsWith('/count') || location.pathname.startsWith('/verify')));

          return (
            <button
              key={item.path}
              onClick={() => navigate(item.path)}
              className={`relative w-full flex items-center gap-2.5 px-3 h-10 rounded-xl text-[13.5px] font-semibold transition-colors duration-200 cursor-pointer ${
                isActive
                  ? 'bg-primary-500/10 text-primary-300'
                  : 'text-dark-400 hover:text-white hover:bg-dark-800'
              }`}
            >
              {isActive && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[2.5px] rounded-full bg-primary-400" />
              )}
              <item.icon size={17} strokeWidth={isActive ? 2.4 : 2} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="px-4 pt-4 mt-4 border-t border-dark-700/60">
        <div className="rounded-xl border border-dark-700 bg-dark-800/60 px-3 py-2.5">
          <p className="text-2xs font-semibold text-dark-300">Stock Verify v2.0</p>
          <p className="text-2xs text-dark-500 mt-0.5">Tally + Physical Verification</p>
        </div>
      </div>
    </aside>
  );
}
