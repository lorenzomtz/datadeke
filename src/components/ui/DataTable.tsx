import type { ReactNode } from 'react';
import { cx } from './cx';

export type DataTableColumnPriority = 'primary' | 'secondary';

export interface DataTableColumn<Row> {
  key: string;
  header: ReactNode;
  render: (row: Row) => ReactNode;
  align?: 'left' | 'center' | 'right';
  priority?: DataTableColumnPriority;
}

export interface DataTableProps<Row> {
  caption: string;
  columns: readonly DataTableColumn<Row>[];
  rows: readonly Row[];
  getRowKey: (row: Row, index: number) => string | number;
  emptyState?: ReactNode;
  hideCaption?: boolean;
  className?: string;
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

  return (
    <div className={cx('dd-table-wrap', className)} role="region" aria-label={caption} tabIndex={0}>
      <table className="dd-table">
        <caption className={hideCaption ? 'sr-only' : 'dd-table__caption'}>{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                data-priority={column.priority ?? 'primary'}
                className={cellClasses(column)}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={getRowKey(row, rowIndex)}>
              {columns.map((column) => (
                <td
                  key={column.key}
                  data-priority={column.priority ?? 'primary'}
                  className={cellClasses(column)}
                >
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
