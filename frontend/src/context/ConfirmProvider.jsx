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
            <div className="min-w-0 flex-1">
            {opts.message && <p className="pt-2 text-sm leading-relaxed text-fg">{opts.message}</p>}
            {/* details: [[label, value]] — a summary to check before saving */}
            {opts.details?.length > 0 && (
              <dl className="mt-3 divide-y divide-border rounded-xl border border-border text-sm">
                {opts.details.filter(([, v]) => v !== '' && v != null).map(([k, v], i) => (
                  <div key={i} className="flex justify-between gap-4 px-3 py-2"><dt className="shrink-0 text-muted">{k}</dt><dd className="text-right font-semibold text-fg">{v}</dd></div>
                ))}
              </dl>
            )}
            </div>
          </div>
        </Modal>
      )}
    </ConfirmContext.Provider>
  );
}
