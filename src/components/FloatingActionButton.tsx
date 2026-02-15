import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { cn } from '@/lib/utils';
import {
  Plus,
  FileText,
  Users,
  Receipt,
  FileBarChart,
  RefreshCw,
} from 'lucide-react';

interface QuickAction {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  iconBgColor: string;
  iconColor: string;
  iconShape: 'circle' | 'square';
  onClick: () => void;
}

export function FloatingActionButton() {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const fabRef = useRef<HTMLDivElement>(null);

  const quickActions: QuickAction[] = [
    {
      label: 'Create New Application',
      icon: FileText,
      iconBgColor: 'bg-purple-100',
      iconColor: 'text-purple-600',
      iconShape: 'circle',
      onClick: () => {
        navigate('/applications');
        setIsOpen(false);
      },
    },
    {
      label: 'Add New Client',
      icon: Users,
      iconBgColor: 'bg-blue-100',
      iconColor: 'text-blue-600',
      iconShape: 'circle',
      onClick: () => {
        navigate('/clients');
        setIsOpen(false);
      },
    },
    {
      label: 'Record Payment',
      icon: Receipt,
      iconBgColor: 'bg-yellow-100',
      iconColor: 'text-orange-600',
      iconShape: 'square',
      onClick: () => {
        navigate('/repayments');
        setIsOpen(false);
      },
    },
    {
      label: 'Generate Report',
      icon: FileBarChart,
      iconBgColor: 'bg-green-100',
      iconColor: 'text-green-600',
      iconShape: 'circle',
      onClick: () => {
        navigate('/reports');
        setIsOpen(false);
      },
    },
    {
      label: 'Run Reconciliation',
      icon: RefreshCw,
      iconBgColor: 'bg-indigo-100',
      iconColor: 'text-indigo-700',
      iconShape: 'circle',
      onClick: () => {
        navigate('/reconciliation');
        setIsOpen(false);
      },
    },
  ];

  const toggleOpen = () => {
    setIsOpen(!isOpen);
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (fabRef.current && !fabRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  return (
    <>
      {/* Overlay */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-40 transition-opacity duration-300"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}
      
      <div ref={fabRef} className="fixed bottom-4 right-4 md:bottom-6 md:right-6 z-50 flex flex-col items-end md:hidden">
        {/* Quick Action Menu Items */}
        <div
          className={cn(
            'flex flex-col-reverse gap-3 mb-3 transition-all duration-300 items-end',
            isOpen ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'
          )}
        >
        {quickActions.map((action, index) => {
          const Icon = action.icon;
          return (
            <div
              key={action.label}
              className={cn(
                'transition-all duration-200',
                isOpen ? 'translate-x-0 opacity-100' : 'translate-x-4 opacity-0'
              )}
              style={{ transitionDelay: isOpen ? `${index * 50}ms` : '0ms' }}
            >
              <button
                onClick={action.onClick}
                className="flex items-center justify-between gap-3 bg-white dark:bg-slate-900 rounded-xl px-4 py-3 shadow-lg hover:shadow-xl transition-all min-w-[180px] hover:scale-105 border border-slate-200 dark:border-slate-700"
              >
                <span className="font-bold text-sm text-gray-900 dark:text-gray-100 flex-1 text-left">
                  {action.label}
                </span>
                <div
                  className={cn(
                    'flex items-center justify-center flex-shrink-0',
                    action.iconShape === 'circle' ? 'rounded-full' : 'rounded-lg',
                    action.iconBgColor,
                    'w-10 h-10'
                  )}
                >
                  <Icon className={cn('h-5 w-5', action.iconColor)} />
                </div>
              </button>
            </div>
          );
        })}
      </div>

      {/* Main FAB Button */}
      <button
        onClick={toggleOpen}
        className={cn(
          'h-14 w-14 rounded-full shadow-lg transition-all duration-300 flex items-center justify-center',
          'ring-2 ring-white/30',
          isOpen 
            ? 'bg-secondary text-secondary-foreground hover:bg-secondary/90 ring-secondary/30' 
            : 'bg-primary text-primary-foreground hover:bg-primary/90 ring-primary/30'
        )}
        aria-label={isOpen ? 'Close quick actions' : 'Open quick actions'}
      >
        <Plus className="h-6 w-6" />
      </button>
      </div>
    </>
  );
}
