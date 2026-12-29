import { useLocation, useNavigate } from 'react-router-dom';
import { PackageCheck, Settings2 } from 'lucide-react';

export function pageTitle(pathname: string): string {
  if (pathname === '/') return 'Overview';
  if (pathname === '/items') return 'Stock Items';
  if (pathname === '/items/new') return 'Add Item';
  if (pathname.startsWith('/items/')) return 'Edit Item';
  if (pathname === '/import') return 'Tally Import';
  if (pathname === '/count') return 'Count Sessions';
  if (pathname.match(/^\/count\/\d+\/review$/)) return 'Review & Adjust';
  if (pathname.startsWith('/count/')) return 'Physical Count';
  if (pathname === '/verify') return 'Physical Verification';
  if (pathname.startsWith('/verify/item/')) return 'Batch Verification';
  if (pathname === '/jv') return 'JV Register';
  if (pathname === '/history') return 'History';
  if (pathname === '/settings') return 'Settings';
  return 'Stock Verify';
}

function pageSubtitle(pathname: string): string {
  if (pathname === '/') return 'Aaj ka stock snapshot';
  if (pathname === '/import') return 'Excel / CSV · batch + godown wise';
  if (pathname === '/verify') return 'Code search → item tap → batch-wise verification';
  if (pathname.startsWith('/verify/item/')) return 'Har batch: batch + godown + qty';
  if (pathname === '/items') return 'Master list aur stock qty';
  if (pathname === '/history') return 'Import aur count activity';
  if (pathname === '/jv') return 'Date · Code · Batch · Qty · Godown';
  return '';
}

export function Header() {
  const location = useLocation();
  const navigate = useNavigate();
  const title = pageTitle(location.pathname);
  const subtitle = pageSubtitle(location.pathname);

  return (
    <header className="sticky top-0 z-40 glass border-b border-dark-700/70">
      <div className="flex items-center justify-between gap-3 px-4 lg:px-8 h-14">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Brand mark only on mobile header (sidebar carries it on desktop) */}
          <div className="lg:hidden w-8 h-8 rounded-lg grid place-items-center bg-gradient-to-b from-primary-400 to-primary-600 shadow-glow shrink-0">
            <PackageCheck size={17} className="text-white" strokeWidth={2.4} />
          </div>
          <div className="min-w-0">
            <h1 className="text-[15px] lg:text-lg font-bold text-white leading-tight truncate tracking-[-0.01em]">
              {title}
            </h1>
            {subtitle && (
              <p className="hidden sm:block text-2xs text-dark-500 truncate">{subtitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden lg:inline-flex chip chip-accent">v2.0</span>
          <button
            onClick={() => navigate('/settings')}
            aria-label="Settings"
            className="btn-icon"
          >
            <Settings2 size={17} />
          </button>
        </div>
      </div>
    </header>
  );
}
