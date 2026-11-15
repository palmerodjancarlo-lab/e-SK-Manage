// SK officials check in to an event by scanning the same QR the kabataan scan.
// The system knows who scanned (the signed-in official); attendance is recorded without points.
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ScanLine } from 'lucide-react';
import api from '../../lib/api';
import { Button, Modal, Spinner } from '../ui';
import QRScanner from './QRScanner';

export default function OfficialCheckIn() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const m = useMutation({
    mutationFn: (qrToken) => api.post('/meetings/checkin', { qrToken }),
    onSuccess: (r) => { toast.success(r.data.message || 'Checked in.'); setOpen(false); qc.invalidateQueries(); },
    onError: (e) => { toast.error(e.response?.data?.message || 'Check-in failed.'); setOpen(false); },
  });
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}><ScanLine className="h-4 w-4" /> Scan to check in</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Check in to an event" size="md"
        footer={<Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>}>
        <div className="space-y-3">
          <p className="text-center text-sm text-muted">Scan the event’s QR, the same one the kabataan scan. You’re recorded as present under your SK position; officials don’t earn points.</p>
          {open && <QRScanner onDecode={(token) => m.mutate(token)} />}
          {m.isPending && <div className="flex justify-center" role="status"><Spinner className="h-6 w-6 text-primary" /><span className="sr-only">Checking in…</span></div>}
        </div>
      </Modal>
    </>
  );
}
