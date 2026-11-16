// Ask the user to confirm an action in the app's own dialog (ConfirmProvider) instead of the
// browser's grey pop-up:  if (await confirm({ title, message, confirmLabel, danger })) doIt()
import { createContext, useContext } from 'react';

export const ConfirmContext = createContext(null);

// Outside the provider (tests, isolated renders) it falls back to the browser dialog
export const useConfirm = () => useContext(ConfirmContext)
  || ((o = {}) => Promise.resolve(window.confirm([o.title, o.message].filter(Boolean).join('\n\n'))));
