import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { BottomNav } from './BottomNav';
import { Sidebar } from './Sidebar';
import { Header } from './Header';

interface LayoutProps {
  children: ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const location = useLocation();

  return (
    <div className="min-h-screen min-h-[100dvh] flex flex-col">
      <div className="w-full max-w-[1240px] mx-auto flex flex-col flex-1 lg:border-x lg:border-dark-700/60">
        <Header />
        <div className="flex flex-1 min-h-0">
          <Sidebar />
          <main className="flex-1 min-w-0 px-4 lg:px-8 pt-4 pb-28 lg:pb-10">
            <div key={location.pathname} className="animate-fadeIn">
              {children}
            </div>
          </main>
        </div>
      </div>
      <BottomNav />
    </div>
  );
}
