import type { ReactNode } from 'react';
import { cx } from './cx';

export type DataTableColumnPriority = 'primary' | 'secondary';
export type DataTableDensity = 'default' | 'compact';
export type DataTableSecondaryCollapse = 'phone' | 'below-760';

export interface DataTableColumn<Row> {
  key: string;
  header: ReactNode;
  render: (row: Row) => ReactNode;
  align?: 'left' | 'center' | 'right';
  priority?: DataTableColumnPriority;
  sortable?: boolean;
}

export interface DataTableSortState {
  key: string;
  direction: 'ascending' | 'descending';
  onSort: (columnKey: string) => void;
}

export interface DataTableRowSelection<Row> {
  selectedKey: string | number | null;
  onSelect: (row: Row, index: number) => void;
}

export interface DataTableProps<Row> {
  caption: string;
  columns: readonly DataTableColumn<Row>[];
  rows: readonly Row[];
  getRowKey: (row: Row, index: number) => string | number;
  emptyState?: ReactNode;
  hideCaption?: boolean;
  className?: string;
  sort?: DataTableSortState;
  rowSelection?: DataTableRowSelection<Row>;
  scrollable?: boolean;
  stickyHeader?: boolean;
  rowClassName?: (row: Row, index: number) => string | undefined;
  density?: DataTableDensity;
  secondaryCollapse?: DataTableSecondaryCollapse;
}

function cellClasses<Row>(column: DataTableColumn<Row>): string {
  return cx(
    column.align && column.align !== 'left' && `dd-table__cell--${column.align}`,
    column.priority === 'secondary' && 'dd-table__col--secondary',
  );
}

export function DataTable<Row>({
  caption,
  columns,
  rows,
  getRowKey,
  emptyState,
  hideCaption = false,
  className,
  sort,
  rowSelection,
  scrollable = false,
  stickyHeader = false,
  rowClassName,
  density = 'default',
  secondaryCollapse = 'phone',
}: DataTableProps<Row>) {
  if (rows.length === 0) {
    return (
      <div className={cx('dd-table-wrap', 'dd-table-wrap--empty', className)}>
        {emptyState ?? (
          <p className="dd-table__empty" role="status">
            No data available.
          </p>
        )}
      </div>
    );
  }

  const selectedRowIndex = rowSelection
    ? rows.findIndex(
        (row, index) => getRowKey(row, index) === rowSelection.selectedKey,
      )
    : -1;

  const renderedColumns = columns.map((column) => ({
    column,
    className: cellClasses(column),
    priority: column.priority ?? 'primary',
    sortable: Boolean(sort && column.sortable),
    activeSort:
      sort !== undefined && column.sortable && sort.key === column.key
        ? sort.direction
        : null,
  }));

  return (
    <div
      className={cx(
        'dd-table-wrap',
        scrollable && 'dd-table-wrap--scroll',
        stickyHeader && 'dd-table-wrap--sticky',
        secondaryCollapse === 'below-760' && 'dd-table-wrap--collapse-760',
        className,
      )}
      role="region"
      aria-label={caption}
      tabIndex={0}
    >
      <table className={cx('dd-table', density === 'compact' && 'dd-table--compact')}>
        <caption className={hideCaption ? 'sr-only' : 'dd-table__caption'}>{caption}</caption>
        <thead>
          <tr>
            {renderedColumns.map(
              ({ column, className: columnClassName, priority, sortable, activeSort }) => (
                <th
                  key={column.key}
                  scope="col"
                  data-priority={priority}
                  className={columnClassName}
                  aria-sort={activeSort ?? undefined}
                >
                  {sortable && sort ? (
                    <button
                      type="button"
                      className="dd-table__sort"
                      onClick={() => sort.onSort(column.key)}
                    >
                      <span>{column.header}</span>
                      <span
                        className={cx(
                          'dd-table__sort-indicator',
                          activeSort && 'is-active',
                        )}
                        aria-hidden="true"
                      >
                        {activeSort === 'ascending'
                          ? '▲'
                          : activeSort === 'descending'
                            ? '▼'
                            : '↕'}
                      </span>
                    </button>
                  ) : (
                    column.header
                  )}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => {
            const rowKey = getRowKey(row, rowIndex);
            const selected =
              rowSelection !== undefined && rowSelection.selectedKey === rowKey;
            const tabbable =
              rowSelection !== undefined &&
              (selected || (selectedRowIndex === -1 && rowIndex === 0));
            return (
              <tr
                key={rowKey}
                className={cx(
                  rowClassName?.(row, rowIndex),
                  rowSelection && 'dd-table__row--interactive',
                  selected && 'is-selected',
                )}
                tabIndex={rowSelection ? (tabbable ? 0 : -1) : undefined}
                aria-selected={rowSelection ? selected : undefined}
                onClick={
                  rowSelection ? () => rowSelection.onSelect(row, rowIndex) : undefined
                }
                onKeyDown={
                  rowSelection
                    ? (event) => {
                        if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
                          event.preventDefault();
                          rowSelection.onSelect(row, rowIndex);
                          return;
                        }
                        if (
                          event.key === 'ArrowDown' ||
                          event.key === 'ArrowUp' ||
                          event.key === 'Home' ||
                          event.key === 'End'
                        ) {
                          const body = event.currentTarget.parentElement;
                          const siblingRows = body
                            ? (Array.from(body.children) as HTMLElement[])
                            : [];
                          if (siblingRows.length === 0) {
                            return;
                          }
                          event.preventDefault();
                          let nextIndex = rowIndex;
                          if (event.key === 'ArrowDown') {
                            nextIndex = Math.min(siblingRows.length - 1, rowIndex + 1);
                          } else if (event.key === 'ArrowUp') {
                            nextIndex = Math.max(0, rowIndex - 1);
                          } else if (event.key === 'Home') {
                            nextIndex = 0;
                          } else {
                            nextIndex = siblingRows.length - 1;
                          }
                          siblingRows[nextIndex]?.focus();
                        }
                      }
                    : undefined
                }
              >
                {renderedColumns.map(({ column, className: columnClassName, priority }) => (
                  <td key={column.key} data-priority={priority} className={columnClassName}>
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
