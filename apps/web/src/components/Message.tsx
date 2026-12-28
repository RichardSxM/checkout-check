import { useEffect, useState } from 'react';
import { focusHeading } from '../focus-heading.ts';
import { closeMessage, type MessageKind, type ShownMessage, useMessage } from '../messages.ts';
import { Button } from './Button.tsx';
import { Icon } from './Icon.tsx';

const KINDS: Record<MessageKind, { word: string; look: string }> = {
  success: { word: 'Gelukt', look: 'border-success bg-success-soft text-success' },
  info: { word: 'Ter info', look: 'border-info bg-info-soft text-info' },
  warning: { word: 'Let op', look: 'border-review bg-review-soft text-review' },
  problem: { word: 'Probleem', look: 'border-problem bg-problem-soft text-problem' },
};

/** The part with the `role` is always on the page, because a screen reader only reads changes in a part it knows. */
function Message({ role, message }: { role: 'status' | 'alert'; message: ShownMessage | null }) {
  const kind = message && KINDS[message.kind];
  return (
    <div className={kind ? `flex flex-wrap items-center gap-4 rounded-md border p-4 ${kind.look}` : undefined}>
      <div role={role} className={kind ? 'flex min-w-0 flex-1 basis-60 gap-3' : undefined}>
        {message && kind && (
          <>
            <Icon shape={message.kind} />
            <p className="min-w-0">
              <strong>{kind.word}:</strong> <span className="text-text">{message.text}</span>
            </p>
          </>
        )}
      </div>
      {message && (
        <Button
          look="secondary"
          onPress={() => {
            closeMessage();
            focusHeading();
          }}
        >
          Sluiten
        </Button>
      )}
    </div>
  );
}

/** Shows what `showMessage` was given. It empties first and fills a moment later, so the same text is read again. */
export function MessageArea() {
  const message = useMessage();
  const [shown, setShown] = useState<ShownMessage | null>(null);
  useEffect(() => {
    setShown(null);
    if (!message) return;
    const timer = setTimeout(() => setShown(message), 100);
    return () => clearTimeout(timer);
  }, [message]);
  // A closed message goes at once, before focus moves.
  const now = message && shown?.id === message.id ? shown : null;
  return (
    // Not sticky: it would cover the control that has focus.
    <div className={now ? 'pt-4' : undefined} data-messages>
      <Message role="status" message={now?.kind === 'problem' ? null : now} />
      <Message role="alert" message={now?.kind === 'problem' ? now : null} />
    </div>
  );
}
