import { useState, useEffect, useMemo, useRef } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useDebounce } from '@/hooks/useDebounce';
import type { Client } from '@/lib/clients';

export interface ClientSearchComboboxProps {
  clients: Client[];
  selectedClient: Client | null;
  onSelect: (client: Client | null) => void;
  excludeIds?: string[]; // For group loans - exclude already added clients
  placeholder?: string;
  searchPlaceholder?: string;
  className?: string;
  disabled?: boolean;
  error?: boolean;
  label?: string;
}


export function ClientSearchCombobox({
  clients,
  selectedClient,
  onSelect,
  excludeIds = [],
  placeholder = 'Select a client',
  searchPlaceholder = 'Search by name, email, or phone...',
  className,
  disabled = false,
  error = false,
  label,
}: ClientSearchComboboxProps) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Debounce search query
  const debouncedSearchQuery = useDebounce(searchQuery, 300);

  // Filter clients based on search and exclusions
  const filteredClients = useMemo(() => {
    let filtered = clients.filter((client) => {
      // Exclude clients in excludeIds array
      if (excludeIds.includes(client.id)) {
        return false;
      }

      // If no search query, show all (up to 50 for performance)
      if (!debouncedSearchQuery.trim()) {
        return true;
      }

      const query = debouncedSearchQuery.toLowerCase();
      const fullName = `${client.first_name} ${client.last_name}`.toLowerCase();
      
      return (
        fullName.includes(query) ||
        client.email.toLowerCase().includes(query) ||
        client.main_phone.includes(query) ||
        (client.id_number && client.id_number.toLowerCase().includes(query)) ||
        (client.address && client.address.toLowerCase().includes(query))
      );
    });

    // Limit results for performance
    return filtered.slice(0, 50);
  }, [clients, debouncedSearchQuery, excludeIds]);

  // Reset highlighted index when filtered clients change
  useEffect(() => {
    setHighlightedIndex(-1);
  }, [filteredClients]);

  // Handle keyboard navigation
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) => {
          const next = prev < filteredClients.length - 1 ? prev + 1 : prev;
          // Scroll into view
          setTimeout(() => {
            const element = listRef.current?.children[next] as HTMLElement;
            if (element) {
              element.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            }
          }, 0);
          return next;
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex((prev) => {
          const next = prev > 0 ? prev - 1 : -1;
          // Scroll into view
          setTimeout(() => {
            if (next >= 0) {
              const element = listRef.current?.children[next] as HTMLElement;
              if (element) {
                element.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
              }
            }
          }, 0);
          return next;
        });
      } else if (e.key === 'Enter' && highlightedIndex >= 0) {
        e.preventDefault();
        const client = filteredClients[highlightedIndex];
        if (client) {
          handleSelect(client);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        setSearchQuery('');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, filteredClients, highlightedIndex]);

  // Focus search input when popover opens
  useEffect(() => {
    if (open && searchInputRef.current) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 100);
    }
  }, [open]);

  const handleSelect = (client: Client) => {
    onSelect(client);
    setOpen(false);
    setSearchQuery('');
    setHighlightedIndex(-1);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onSelect(null);
    setSearchQuery('');
  };

  const displayValue = selectedClient
    ? `${selectedClient.first_name} ${selectedClient.last_name}`
    : '';

  return (
    <div className={cn('w-full', className)}>
      {label && (
        <label className="text-sm font-medium mb-2 block">{label}</label>
      )}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className={cn(
              'w-full justify-between h-10',
              !selectedClient && 'text-muted-foreground',
              error && 'border-destructive',
              className
            )}
            disabled={disabled}
          >
            <span className="truncate flex-1 text-left">
              {displayValue || placeholder}
            </span>
            <div className="flex items-center gap-1 ml-2 shrink-0">
              {selectedClient && (
                <X
                  className="h-4 w-4 opacity-50 hover:opacity-100"
                  onClick={handleClear}
                />
              )}
              <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
            </div>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="w-[var(--radix-popover-trigger-width)] p-0 z-[10000]"
          align="start"
        >
          <div className="p-2 border-b">
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                ref={searchInputRef}
                placeholder={searchPlaceholder}
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setHighlightedIndex(-1);
                }}
                className="pl-8"
                autoFocus
              />
            </div>
          </div>
          <div
            ref={listRef}
            className="max-h-[300px] overflow-y-auto p-1"
          >
            {filteredClients.length === 0 ? (
              <div className="py-6 text-center text-sm text-muted-foreground">
                {debouncedSearchQuery.trim() ? 'No clients found' : 'Start typing to search...'}
              </div>
            ) : (
              filteredClients.map((client, index) => {
                const isSelected = selectedClient?.id === client.id;
                const isHighlighted = highlightedIndex === index;

                return (
                  <button
                    key={client.id}
                    type="button"
                    onClick={() => handleSelect(client)}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    className={cn(
                      'relative flex w-full cursor-default select-none items-center rounded-md p-3 text-sm outline-none transition-colors',
                      'hover:bg-accent hover:text-accent-foreground',
                      'focus:bg-accent focus:text-accent-foreground',
                      isSelected && 'bg-primary/10 border border-primary/20',
                      isHighlighted && !isSelected && 'bg-accent'
                    )}
                  >
                    <div className="flex items-center justify-between w-full gap-2 min-w-0">
                      <div className="flex items-center gap-2 flex-1 min-w-0">
                        <span className="font-medium truncate">
                          {client.first_name} {client.last_name}
                        </span>
                        <span className="text-muted-foreground truncate">
                          {client.email}
                        </span>
                      </div>
                      {isSelected && (
                        <Check className="h-4 w-4 shrink-0 text-primary" />
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
