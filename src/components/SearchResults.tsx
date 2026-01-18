import { useNavigate } from 'react-router-dom';
import { Users, CreditCard, FileText, UserCog, Package, Loader2, Receipt, File, MessageSquare, History } from 'lucide-react';
import type { SearchResult, SearchResults as SearchResultsType } from '@/lib/search';

interface SearchResultsProps {
  results: SearchResultsType;
  isLoading: boolean;
  query: string;
  onResultClick?: () => void;
}

const entityIcons = {
  client: Users,
  loan: CreditCard,
  application: FileText,
  user: UserCog,
  product: Package,
  repayment: Receipt,
  document: File,
  communication: MessageSquare,
  audit_log: History,
};

const entityLabels = {
  client: 'Clients',
  loan: 'Loans',
  application: 'Applications',
  user: 'Users',
  product: 'Products',
  repayment: 'Repayments',
  document: 'Documents',
  communication: 'Communications',
  audit_log: 'Audit Logs',
};

function highlightText(text: string, query: string): React.ReactNode {
  if (!query) return text;
  
  const parts = text.split(new RegExp(`(${query})`, 'gi'));
  return parts.map((part, index) =>
    part.toLowerCase() === query.toLowerCase() ? (
      <mark key={index} className="bg-yellow-200 dark:bg-yellow-900 rounded px-0.5">
        {part}
      </mark>
    ) : (
      part
    )
  );
}

function ResultGroup({
  title,
  icon: Icon,
  results,
  onResultClick,
  query,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  results: SearchResult[];
  onResultClick?: () => void;
  query: string;
}) {
  const navigate = useNavigate();

  if (results.length === 0) return null;

  const handleClick = (result: SearchResult) => {
    navigate(result.url);
    onResultClick?.();
  };

  return (
    <div className="border-b last:border-b-0">
      <div className="px-4 py-2 bg-muted/30">
        <div className="flex items-center gap-2">
          <Icon className="h-4 w-4 text-muted-foreground" />
          <span className="text-xs font-semibold text-muted-foreground uppercase">
            {title}
          </span>
          <span className="text-xs text-muted-foreground">({results.length})</span>
        </div>
      </div>
      <div className="divide-y">
        {results.map((result) => (
          <button
            key={`${result.type}-${result.id}`}
            onClick={() => handleClick(result)}
            className="w-full px-4 py-3 text-left hover:bg-muted/50 transition-colors"
          >
            <div className="flex items-start gap-3">
              <div className="mt-0.5">
                <Icon className="h-4 w-4 text-muted-foreground" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">
                  {highlightText(result.title, query)}
                </p>
                {result.subtitle && (
                  <p className="text-xs text-muted-foreground truncate mt-0.5">
                    {highlightText(result.subtitle, query)}
                  </p>
                )}
                {result.metadata && (
                  <p className="text-xs text-muted-foreground mt-1">
                    {result.metadata}
                  </p>
                )}
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

export function SearchResults({
  results,
  isLoading,
  query,
  onResultClick,
}: SearchResultsProps) {
  if (isLoading) {
    return (
      <div className="w-full max-w-4xl p-8 bg-popover border rounded-md shadow-lg">
        <div className="flex items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span className="text-sm">Searching...</span>
        </div>
      </div>
    );
  }

  if (results.total === 0 && query.length >= 2) {
    return (
      <div className="w-full max-w-4xl p-8 bg-popover border rounded-md shadow-lg">
        <div className="text-center text-sm text-muted-foreground">
          <p className="font-medium mb-1">No results found</p>
          <p>Try searching with different keywords</p>
        </div>
      </div>
    );
  }

  if (query.length < 2) {
    return null;
  }

  return (
    <div className="w-full max-w-4xl bg-popover border rounded-md shadow-lg max-h-[600px] overflow-y-auto">
      <div className="p-2">
        <ResultGroup
          title={entityLabels.client}
          icon={entityIcons.client}
          results={results.clients}
          onResultClick={onResultClick}
          query={query}
        />
        <ResultGroup
          title={entityLabels.loan}
          icon={entityIcons.loan}
          results={results.loans}
          onResultClick={onResultClick}
          query={query}
        />
        <ResultGroup
          title={entityLabels.application}
          icon={entityIcons.application}
          results={results.applications}
          onResultClick={onResultClick}
          query={query}
        />
        <ResultGroup
          title={entityLabels.user}
          icon={entityIcons.user}
          results={results.users}
          onResultClick={onResultClick}
          query={query}
        />
        <ResultGroup
          title={entityLabels.product}
          icon={entityIcons.product}
          results={results.products}
          onResultClick={onResultClick}
          query={query}
        />
        <ResultGroup
          title={entityLabels.repayment}
          icon={entityIcons.repayment}
          results={results.repayments}
          onResultClick={onResultClick}
          query={query}
        />
        <ResultGroup
          title={entityLabels.document}
          icon={entityIcons.document}
          results={results.documents}
          onResultClick={onResultClick}
          query={query}
        />
        <ResultGroup
          title={entityLabels.communication}
          icon={entityIcons.communication}
          results={results.communications}
          onResultClick={onResultClick}
          query={query}
        />
        <ResultGroup
          title={entityLabels.audit_log}
          icon={entityIcons.audit_log}
          results={results.audit_logs}
          onResultClick={onResultClick}
          query={query}
        />
      </div>
    </div>
  );
}
