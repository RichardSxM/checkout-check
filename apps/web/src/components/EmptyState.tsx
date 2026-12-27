import type { ReactNode } from 'react';

/** Says what will appear here. `action` is the one button or link that gets it started. */
export function EmptyState({ children, action }: { children: ReactNode; action: ReactNode }) {
  return (
    <div className="grid justify-items-start gap-4 rounded-md border border-divider bg-surface p-6">
      <p>{children}</p>
      {action}
    </div>
  );
}
