import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export function EmptyState({
  icon: Icon,
  title,
  note,
  children,
  tight,
}: {
  icon: LucideIcon;
  title: ReactNode;
  note?: string;
  children?: ReactNode;
  tight?: boolean;
}) {
  return (
    <div className={`empty-state ${tight ? '!py-8' : ''}`}>
      <div className="empty-icon">
        <Icon size={22} />
      </div>
      <div>
        <p className="text-sm font-semibold text-white">{title}</p>
        {note && <p className="text-2xs text-dark-500 mt-1.5 max-w-xs mx-auto leading-relaxed">{note}</p>}
      </div>
      {children}
    </div>
  );
}

export function Loading() {
  return (
    <div className="flex items-center justify-center py-20">
      <div className="w-8 h-8 border-2 border-primary-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}
