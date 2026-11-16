// One confirmation dialog for the whole app, styled like the rest of it. Escape or Cancel = no.
import { useCallback, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal, Button } from '../components/ui';
import { ConfirmContext } from './confirm-store';

export function ConfirmProvider({ children }) {
  const [opts, setOpts] = useState(null);
  const resolver = useRef(null);

  const confirm = useCallback((o = {}) => new Promise((resolve) => {
    resolver.current = resolve;
    setOpts(o);
  }), []);

  const finish = (answer) => {
    resolver.current?.(answer);
    resolver.current = null;
    setOpts(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {opts && (
        <Modal open onClose={() => finish(false)} size="sm" title={opts.title || 'Are you sure?'}
          footer={(
            <>
              <Button variant="ghost" onClick={() => finish(false)}>{opts.cancelLabel || 'Cancel'}</Button>
              <Button variant={opts.danger ? 'danger' : 'primary'} onClick={() => finish(true)} autoFocus>{opts.confirmLabel || 'Confirm'}</Button>
            </>
          )}>
          <div className="flex items-start gap-3">
            {opts.danger && (
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-danger/10 text-danger">
                <AlertTriangle aria-hidden="true" className="h-5 w-5" />
              </span>
            )}
            <p className="pt-2 text-sm leading-relaxed text-fg">{opts.message}</p>
          </div>
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
}
