import { type Key, type ReactNode, useId } from 'react';

export interface Column<Row> {
  head: string;
  cell: (row: Row) => ReactNode;
}

export interface DataTableProps<Row> {
  caption: string;
  /** The first column names the row, so a screen reader says it with each cell. */
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => Key;
}

export function DataTable<Row>({ caption, columns, rows, rowKey }: DataTableProps<Row>) {
  const name = useId();
  return (
    // On a narrow screen only this part scrolls sideways. Tab must reach it, or the arrow keys can't scroll it.
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a part that scrolls must be reachable by keyboard
    <section aria-labelledby={name} tabIndex={0} className="overflow-x-auto rounded-md border border-divider">
      <table className="w-full border-collapse bg-surface text-left">
        <caption id={name} className="bg-surface p-3 text-left font-bold">
          {caption}
        </caption>
        <thead className="bg-subtle">
          <tr>
            {columns.map(({ head }) => (
              <th key={head} scope="col" className="p-3 whitespace-nowrap">
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className="border-divider border-t">
              {columns.map(({ head, cell }, i) =>
                i === 0 ? (
                  <th key={head} scope="row" className="p-3 font-normal">
                    {cell(row)}
                  </th>
                ) : (
                  <td key={head} className="p-3">
                    {cell(row)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
