import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  Plus,
  X,
  FileText,
  Users,
  Receipt,
  FileBarChart,
  RefreshCw,
} from 'lucide-react';

interface QuickAction {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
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
      onClick: () => {
        navigate('/applications');
        setIsOpen(false);
      },
    },
    {
      label: 'Add New Client',
      icon: Users,
      onClick: () => {
        navigate('/clients');
        setIsOpen(false);
      },
    },
    {
      label: 'Record Payment',
      icon: Receipt,
      onClick: () => {
        navigate('/repayments');
        setIsOpen(false);
      },
    },
    {
      label: 'Generate Report',
      icon: FileBarChart,
      onClick: () => {
        navigate('/reports');
        setIsOpen(false);
      },
    },
    {
      label: 'Run Reconciliation',
      icon: RefreshCw,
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
    <div ref={fabRef} className="fixed bottom-4 right-4 md:bottom-6 md:right-6 z-50 flex flex-col items-end">
      {/* Quick Action Buttons */}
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
                'flex items-center justify-end transition-all duration-200',
                isOpen ? 'translate-x-0' : 'translate-x-4'
              )}
              style={{ transitionDelay: isOpen ? `${index * 50}ms` : '0ms' }}
            >
              <Button
                variant="default"
                onClick={action.onClick}
                className="shadow-lg h-auto py-3 px-4 gap-3"
              >
                <Icon className="h-4 w-4" />
                <span className="whitespace-nowrap">{action.label}</span>
              </Button>
            </div>
          );
        })}
      </div>

      {/* Main FAB Button */}
      <Button
        onClick={toggleOpen}
        size="icon"
        className={cn(
          'h-14 w-14 rounded-full shadow-lg transition-transform duration-300',
          isOpen && 'rotate-45'
        )}
        aria-label={isOpen ? 'Close quick actions' : 'Open quick actions'}
      >
        {isOpen ? (
          <X className="h-6 w-6" />
        ) : (
          <Plus className="h-6 w-6" />
        )}
      </Button>
    </div>
  );
}

