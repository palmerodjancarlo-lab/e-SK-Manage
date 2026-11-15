// Camera QR scanner (html5-qrcode). Calls onDecode once with the scanned text.
// Used by kabataan and SK officials to check in to an event with its QR.
import { useEffect, useId, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import toast from 'react-hot-toast';

export default function QRScanner({ onDecode }) {
  const cbRef = useRef(onDecode);
  useEffect(() => { cbRef.current = onDecode; }, [onDecode]);
  const elId = `qr-reader-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

  useEffect(() => {
    let cancelled = false;
    let scanner;
    try {
      scanner = new Html5Qrcode(elId);
    } catch {
      toast.error('Scanner failed to load.');
      return undefined;
    }

    const stop = () => {
      try {
        if (scanner.getState && scanner.getState() === 2) { // 2 = SCANNING
          return scanner.stop().then(() => { try { scanner.clear(); } catch { /* ignore */ } }).catch(() => { });
        }
        try { scanner.clear(); } catch { /* ignore */ }
      } catch { /* ignore */ }
      return Promise.resolve();
    };

    scanner
      .start({ facingMode: 'environment' }, { fps: 10, qrbox: 240 },
        (text) => { if (!cancelled) { cancelled = true; cbRef.current(text); } }, () => { })
      .then(() => { if (cancelled) stop(); }) // cleaned up mid-start → kill the stale camera
      .catch(() => { if (!cancelled) toast.error('Cannot open the camera. Allow access, or try on your phone.'); });

    return () => { cancelled = true; stop(); };
  }, [elId]);

  return <div id={elId} className="mx-auto w-full max-w-xs overflow-hidden rounded-xl" />;
}
