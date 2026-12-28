import { Label } from 'react-aria-components/Label';
import { ProgressBar } from 'react-aria-components/ProgressBar';

/** `value` goes from 0 to 100. Leave it out when nobody knows how far it is. */
export function Progress({ label, value }: { label: string; value?: number }) {
  return (
    <ProgressBar value={value} isIndeterminate={value === undefined} className="grid w-full max-w-text gap-2">
      {({ percentage, valueText }) => (
        <>
          <span className="flex flex-wrap justify-between gap-x-4">
            <Label className="font-bold">{label}</Label>
            <span>{percentage === undefined ? 'Bezig' : valueText}</span>
          </span>
          {percentage !== undefined && (
            <span className="block h-4 overflow-hidden rounded-md border border-border bg-surface">
              {/* High contrast mode removes backgrounds, so there it gets a colour of that mode. */}
              <span
                className="block h-full bg-action forced-color-adjust-none forced-colors:bg-[Highlight]"
                style={{ width: `${percentage}%` }}
              />
            </span>
          )}
        </>
      )}
    </ProgressBar>
  );
}
