// SK committees and their heads, opened from the program form for a quick change. The same list is
// kept in Administration → Maintenance (the pre-defense panel asked that it not be hard-coded).
import { Link } from 'react-router-dom';
import { Modal, Button } from '../ui';
import CommitteesManager from '../maintenance/CommitteesManager';

export default function CommitteesModal({ onClose }) {
  return (
    <Modal open onClose={onClose} size="lg" title="SK committees"
      description="Each PPA’s Person responsible is one of these committees or an officer position. Set who heads each committee."
      footer={<><Link to="/admin/maintenance?tab=committees" className="mr-auto text-sm font-semibold text-primary hover:underline">Open in Maintenance</Link><Button variant="ghost" onClick={onClose}>Done</Button></>}>
      <CommitteesManager showPositions={false} />
    </Modal>
  );
}
