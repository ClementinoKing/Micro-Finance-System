import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TablePagination } from './TablePagination';

describe('TablePagination', () => {
  it('renders even when there are no items', () => {
    render(
      <TablePagination
        currentPage={1}
        totalPages={0}
        totalItems={0}
        itemsPerPage={10}
        onPageChange={vi.fn()}
      />
    );

    expect(screen.getByText('Showing 0 to 0 of 0')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
  });

  it('renders current range and page info', () => {
    render(
      <TablePagination
        currentPage={2}
        totalPages={3}
        totalItems={25}
        itemsPerPage={10}
        onPageChange={vi.fn()}
      />
    );

    expect(screen.getByText('Showing 11 to 20 of 25')).toBeInTheDocument();
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
  });
});
