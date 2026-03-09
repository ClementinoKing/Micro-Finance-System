import { useState, useEffect } from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { cn } from '@/lib/utils';
import { FloatingActionButton } from '@/components/FloatingActionButton';

interface DashboardLayoutProps {
  children: React.ReactNode;
}

export function DashboardLayout({ children }: DashboardLayoutProps) {
  const [isCollapsed, setIsCollapsed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('sidebar:collapsed') === 'true';
  });
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 768) {
        setIsMobileMenuOpen(false);
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const toggleMobileMenu = () => {
    setIsMobileMenuOpen(!isMobileMenuOpen);
  };

  const closeMobileMenu = () => {
    setIsMobileMenuOpen(false);
  };

  useEffect(() => {
    localStorage.setItem('sidebar:collapsed', String(isCollapsed));
  }, [isCollapsed]);

  return (
    <div className="flex min-h-[100dvh] md:h-screen">
      {/* Mobile Overlay */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={closeMobileMenu}
        />
      )}

      {/* Sidebar */}
      <div
        className={cn(
          'fixed md:static inset-y-0 left-0 z-40 transition-transform duration-300',
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        )}
      >
        <Sidebar
          isCollapsed={isCollapsed}
          onToggle={() => setIsCollapsed((prev) => !prev)}
          onClose={closeMobileMenu}
          isMobile={isMobileMenuOpen}
        />
      </div>

      {/* Main Content */}
      <div className="flex-1 flex min-h-0 flex-col overflow-hidden">
        <Header 
          onMobileMenuToggle={toggleMobileMenu}
          isMobileMenuOpen={isMobileMenuOpen}
        />
        <main className="flex-1 min-h-0 overflow-y-auto overscroll-y-auto bg-background w-full [-webkit-overflow-scrolling:touch]">
          <div className="mx-auto w-full max-w-[1600px] px-3 py-4 sm:px-4 md:px-6">
            {children}
          </div>
        </main>
      </div>

      {/* Floating Action Button - Available on all pages */}
      <FloatingActionButton />
    </div>
  );
}
