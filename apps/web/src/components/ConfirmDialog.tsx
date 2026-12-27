import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Dialog } from 'react-aria-components/Dialog';
import { Heading } from 'react-aria-components/Heading';
import { Modal, ModalOverlay } from 'react-aria-components/Modal';
import { rescueFocus } from '../focus-heading.ts';
import { Button } from './Button.tsx';
import { Icon } from './Icon.tsx';

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  /** Explains what will happen. */
  children: ReactNode;
  /** Names the action, such as "Winkel verwijderen". Never just "OK". */
  action: string;
  /**
   * Does it. The dialog closes when this is done, so also wait for the page to show the change. Give back a text to say
   * that it failed and what to do.
   */
  onConfirm: () => Promise<string | undefined>;
  /** For what can't be undone. Focus then starts on "Annuleren". */
  destructive?: boolean;
}

export function ConfirmDialog(props: ConfirmDialogProps) {
  const { isOpen, onClose, destructive = false } = props;
  const [busy, setBusy] = useState(false);
  const wasOpen = useRef(false);

  // React Aria gives focus back to the button that opened the dialog, unless that one is gone.
  useEffect(() => {
    if (isOpen) {
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    return rescueFocus();
  }, [isOpen]);

  return (
    <ModalOverlay
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      isKeyboardDismissDisabled={busy}
      className="fixed inset-0 z-30 grid place-items-center overflow-y-auto bg-text/60 p-4"
    >
      <Modal className="w-full max-w-text rounded-md border border-border bg-surface p-6">
        <Contents {...props} destructive={destructive} busy={busy} setBusy={setBusy} />
      </Modal>
    </ModalOverlay>
  );
}

/** Apart from the rest, so an old problem is gone when the dialog opens again. */
function Contents({
  onClose,
  title,
  children,
  action,
  onConfirm,
  destructive,
  busy,
  setBusy,
}: ConfirmDialogProps & { busy: boolean; setBusy: (busy: boolean) => void }) {
  const explanation = useId();
  const [problem, setProblem] = useState<string>();

  async function confirm() {
    setBusy(true);
    setProblem(undefined);
    let failed: string | undefined;
    try {
      failed = await onConfirm();
    } catch (error) {
      console.error(error);
      failed = 'Dat is niet gelukt. Probeer het opnieuw.';
    }
    setBusy(false);
    if (failed) setProblem(failed);
    else onClose();
  }

  return (
    <Dialog
      role={destructive ? 'alertdialog' : 'dialog'}
      aria-describedby={explanation}
      className="grid gap-4 outline-none"
    >
      <Heading slot="title" level={2}>
        {title}
      </Heading>
      <div id={explanation}>{children}</div>
      <div role="alert" className={problem && 'flex gap-3 text-problem'}>
        {problem && (
          <>
            <Icon shape="problem" />
            <p>{problem}</p>
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-4">
        <Button
          look={destructive ? 'danger' : 'main'}
          autoFocus={!destructive}
          isBusy={busy}
          onPress={() => void confirm()}
        >
          {action}
        </Button>
        <Button
          look="secondary"
          autoFocus={destructive}
          onPress={() => {
            if (!busy) onClose();
          }}
        >
          Annuleren
        </Button>
      </div>
    </Dialog>
  );
}
