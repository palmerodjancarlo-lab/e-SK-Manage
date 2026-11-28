// src/pages/admin/LandingEditor.jsx — Head Console → Landing Page.
// The SK Chairperson edits what the public website says: a background photo for the first
// section, every heading, quote and paragraph, the history timeline, the join list, and which
// sections are shown. Edits show in a live preview of the real page; Save publishes them,
// "Reset to default" brings back the original wording. Every save is audit-logged on the server.
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { ExternalLink, ImagePlus, Trash2, Plus, X, RotateCcw, Save, ChevronDown, Eye, EyeOff, Monitor, Smartphone } from 'lucide-react';
import api from '../../lib/api';
import { PageHeader, Button, Input, Textarea, Spinner } from '../../components/ui';
import Landing from '../Landing';
import { cn } from '../../lib/utils';
import { useConfirm } from '../../context/confirm-store';
import { FILE_RULES, fileRuleText, fileProblem } from '../../lib/fileRules';

const clone = (o) => JSON.parse(JSON.stringify(o));

function Section({ title, hint, open, onToggle, show, onShow, children }) {
  return (
    <section className="rounded-2xl border border-border bg-surface">
      <div className="flex items-center gap-2 px-4 py-3">
        <button type="button" onClick={onToggle} aria-expanded={open}
          className="flex min-h-[40px] min-w-0 flex-1 items-center gap-2 text-left">
          <ChevronDown aria-hidden="true" className={cn('h-4 w-4 shrink-0 text-subtle transition-transform', !open && '-rotate-90')} />
          <span className="min-w-0">
            <span className="block text-sm font-bold text-fg">{title}</span>
            {hint && <span className="block truncate text-xs text-muted">{hint}</span>}
          </span>
        </button>
        {onShow && (
          <button type="button" onClick={() => onShow(!show)} aria-pressed={show}
            className={cn('inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors',
              show ? 'bg-success/12 text-success hover:bg-success/20' : 'bg-surface2 text-muted hover:text-fg')}>
            {show ? <Eye aria-hidden="true" className="h-3.5 w-3.5" /> : <EyeOff aria-hidden="true" className="h-3.5 w-3.5" />}
            {show ? 'Shown' : 'Hidden'}
          </button>
        )}
      </div>
      {open && <div className={cn('space-y-4 border-t border-border px-4 pb-5 pt-4', onShow && !show && 'opacity-60')}>{children}</div>}
    </section>
  );
}

// Editable list of text lines (paragraphs, perks)
function ListField({ label, items, onChange, max, rows = 3, addLabel, placeholder }) {
  return (
    <div>
      <p className="label">{label}</p>
      <ul className="space-y-2">
        {items.map((t, i) => (
          <li key={i} className="flex items-start gap-2">
            <Textarea aria-label={`${label} ${i + 1}`} rows={rows} value={t} placeholder={placeholder}
              onChange={(e) => onChange(items.map((x, j) => (j === i ? e.target.value : x)))} />
            <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} aria-label={`Remove ${label.toLowerCase()} ${i + 1}`}
              className="mt-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-subtle hover:bg-danger/10 hover:text-danger">
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
      {items.length < max && (
        <button type="button" onClick={() => onChange([...items, ''])} className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-primary/10">
          <Plus aria-hidden="true" className="h-4 w-4" /> {addLabel}
        </button>
      )}
    </div>
  );
}

// The real landing page, drawn at a fraction of its width so the whole layout fits beside the form
function Preview({ content, device }) {
  const boxRef = useRef(null);
  const [zoom, setZoom] = useState(0.5);
  const pageWidth = device === 'phone' ? 390 : 1280;
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([entry]) => setZoom(Math.min(1, entry.contentRect.width / pageWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [pageWidth]);
  return (
    <div ref={boxRef} tabIndex={0} role="region" aria-label="Live preview of the landing page (scroll to see more)" className={cn('mx-auto h-[calc(100dvh-12rem)] min-h-[28rem] overflow-y-auto overflow-x-hidden rounded-2xl border border-border bg-bg shadow-card', device === 'phone' && 'max-w-[420px]')}>
      <div style={{ width: pageWidth, zoom }} className="pointer-events-none select-none" inert>
        <Landing content={content} preview />
      </div>
    </div>
  );
}

export default function LandingEditor() {
  const confirm = useConfirm();
  const qc = useQueryClient();
  const savedQ = useQuery({ queryKey: ['landing'], queryFn: async () => (await api.get('/settings/landing')).data });
  const [draft, setDraft] = useState(null);
  const [base, setBase] = useState(null);
  const [open, setOpen] = useState('hero');
  const [device, setDevice] = useState('desktop');
  const fileRef = useRef(null);

  // Start editing from what is saved (state adjusted during render, once the content arrives)
  if (savedQ.data && base === null) {
    setBase(clone(savedQ.data.landing));
    setDraft(clone(savedQ.data.landing));
  }
  const dirty = draft && base && JSON.stringify(draft) !== JSON.stringify(base);

  // Warn before leaving with unsaved edits
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const set = (section, key) => (e) => {
    const v = e?.target ? e.target.value : e;
    setDraft((d) => ({ ...d, [section]: { ...d[section], [key]: v } }));
  };
  const setShow = (section) => (v) => setDraft((d) => ({ ...d, [section]: { ...d[section], show: v } }));

  const saveM = useMutation({
    mutationFn: async () => (await api.put('/settings/landing', { landing: draft })).data,
    onSuccess: (data) => {
      toast.success('Landing page saved. Visitors see the new version now.');
      setBase(clone(data.landing));
      setDraft(clone(data.landing));
      qc.setQueryData(['landing'], data);
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save the landing page. Try again.'),
  });
  const resetM = useMutation({
    mutationFn: async () => (await api.delete('/settings/landing')).data,
    onSuccess: (data) => {
      toast.success('The landing page is back to the original content.');
      setBase(clone(data.landing));
      setDraft(clone(data.landing));
      qc.setQueryData(['landing'], data);
    },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not reset the landing page.'),
  });
  const photoM = useMutation({
    mutationFn: async (file) => {
      const fd = new FormData();
      fd.append('file', file);
      return (await api.post('/upload/landing-hero', fd, { timeout: 90000 })).data.url;
    },
    onSuccess: (url) => { setDraft((d) => ({ ...d, hero: { ...d.hero, image: url } })); toast.success('Photo added. Save to publish it.'); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not upload the photo. Use a JPG or PNG under 10 MB.'),
  });

  const choosePhoto = (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const bad = fileProblem(f, FILE_RULES.landingPhoto);
    if (bad) { toast.error(bad); return; }
    photoM.mutate(f);
  };

  if (savedQ.isLoading || !draft) return <div className="flex justify-center py-20" role="status"><Spinner className="h-8 w-8 text-primary" /><span className="sr-only">Loading…</span></div>;

  const d = draft;
  const toggle = (k) => setOpen((o) => (o === k ? '' : k));
  const highlightMissing = d.hero.highlight && !d.hero.headline.toLowerCase().includes(d.hero.highlight.trim().toLowerCase());
  const quoteMissing = d.history.quoteHighlight && !d.history.quote.toLowerCase().includes(d.history.quoteHighlight.trim().toLowerCase());

  return (
    <>
      <PageHeader title="Landing Page"
        description="Change what visitors see on the public website. The preview updates as you type; Save publishes it."
        actions={(
          <>
            <a href="/" target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-2 rounded-full border border-border bg-surface px-4 text-sm font-semibold text-fg hover:bg-surface2">
              <ExternalLink aria-hidden="true" className="h-4 w-4" /> View site
            </a>
            <Button variant="outline" disabled={resetM.isPending || saveM.isPending}
              onClick={async () => { if (await confirm({ title: 'Reset the landing page?', message: 'The original wording comes back and the background photo is removed. Your edits will be replaced.', confirmLabel: 'Reset to default', danger: true })) resetM.mutate(); }}>
              <RotateCcw className="h-4 w-4" /> Reset to default
            </Button>
            <Button disabled={!dirty} loading={saveM.isPending} onClick={() => saveM.mutate()}>
              <Save className="h-4 w-4" /> {dirty ? 'Save changes' : 'Saved'}
            </Button>
          </>
        )} />

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="space-y-3">
          {dirty && <p role="status" className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-2.5 text-sm text-fg">You have unsaved changes. Visitors still see the last saved version.</p>}

          <Section title="First section (hero)" hint="Background photo, headline and buttons" open={open === 'hero'} onToggle={() => toggle('hero')}>
            <div>
              <p className="label">Background photo</p>
              {d.hero.image ? (
                <div className="relative overflow-hidden rounded-xl border border-border">
                  <img src={d.hero.image} alt="Current background photo" className="h-36 w-full object-cover" />
                  <div className="absolute inset-0 bg-[#070D22]" style={{ opacity: d.hero.overlay / 100 }} aria-hidden="true" />
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted">No photo: the section uses the night-blue background.</p>
              )}
              <div className="mt-2 flex flex-wrap gap-2">
                <input ref={fileRef} type="file" accept={FILE_RULES.landingPhoto.accept} className="sr-only" aria-label="Upload a background photo" onChange={choosePhoto} tabIndex={-1} />
                <Button variant="outline" size="sm" className="h-10" loading={photoM.isPending} onClick={() => fileRef.current?.click()}>
                  <ImagePlus className="h-4 w-4" /> {d.hero.image ? 'Replace photo' : 'Upload photo'}
                </Button>
                <p className="basis-full text-xs text-subtle">{fileRuleText(FILE_RULES.landingPhoto)}</p>
                {d.hero.image && (
                  <Button variant="subtle" size="sm" className="h-10 text-danger hover:bg-danger/10 hover:text-danger" onClick={() => set('hero', 'image')('')}>
                    <Trash2 className="h-4 w-4" /> Remove
                  </Button>
                )}
              </div>
              <p className="mt-1.5 text-xs text-subtle">A wide photo of SK Tawiran works best (JPG or PNG, up to 10 MB).</p>
            </div>
            {d.hero.image && (
              <div>
                <label htmlFor="overlay" className="label">Darken the photo · {d.hero.overlay}%</label>
                <input id="overlay" type="range" min={0} max={90} step={5} value={d.hero.overlay}
                  onChange={(e) => set('hero', 'overlay')(Number(e.target.value))} className="w-full accent-[rgb(var(--primary))]" />
                <p className="text-xs text-subtle">Keep it at 50% or more so the white text stays easy to read.</p>
              </div>
            )}
            <Input label="Headline" value={d.hero.headline} onChange={set('hero', 'headline')} maxLength={160} />
            <Input label="Words shown in yellow" value={d.hero.highlight} onChange={set('hero', 'highlight')} maxLength={80}
              error={highlightMissing ? 'These words are not in the headline, so nothing is highlighted.' : undefined}
              hint="Copy a word or phrase from the headline. Leave empty for no highlight." />
            <Textarea label="Text under the headline" rows={3} value={d.hero.subtitle} onChange={set('hero', 'subtitle')} maxLength={600} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Main button" value={d.hero.ctaLabel} onChange={set('hero', 'ctaLabel')} maxLength={80} />
              <Input label="Second button" value={d.hero.secondaryLabel} onChange={set('hero', 'secondaryLabel')} maxLength={80} hint="Empty hides it" />
            </div>
          </Section>

          <Section title="History" hint="Quote, the SK's history and the timeline" open={open === 'history'} onToggle={() => toggle('history')} show={d.history.show} onShow={setShow('history')}>
            <Textarea label="Quote" rows={3} value={d.history.quote} onChange={set('history', 'quote')} maxLength={600} />
            <Input label="Words in the quote shown in blue italics" value={d.history.quoteHighlight} onChange={set('history', 'quoteHighlight')} maxLength={80}
              error={quoteMissing ? 'These words are not in the quote.' : undefined} />
            <Input label="Title" value={d.history.title} onChange={set('history', 'title')} maxLength={160} />
            <Input label="Line under the title" value={d.history.place} onChange={set('history', 'place')} maxLength={160} />
            <ListField label="Paragraph" items={d.history.paragraphs} onChange={set('history', 'paragraphs')} max={8} rows={4} addLabel="Add paragraph" />
            <div>
              <p className="label">Timeline</p>
              <ul className="space-y-2">
                {d.history.timeline.map((t, i) => (
                  <li key={i} className="grid grid-cols-[4.5rem_minmax(0,1fr)_2.25rem] items-start gap-2 rounded-xl bg-surface2/60 p-2">
                    <Input aria-label={`Timeline ${i + 1} year`} placeholder="Year" value={t.year} maxLength={12}
                      onChange={(e) => set('history', 'timeline')(d.history.timeline.map((x, j) => (j === i ? { ...x, year: e.target.value } : x)))} />
                    <div className="space-y-2">
                      <Input aria-label={`Timeline ${i + 1} title`} placeholder="What happened" value={t.name} maxLength={80}
                        onChange={(e) => set('history', 'timeline')(d.history.timeline.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                      <Input aria-label={`Timeline ${i + 1} detail`} placeholder="Detail (optional)" value={t.note} maxLength={80}
                        onChange={(e) => set('history', 'timeline')(d.history.timeline.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} />
                    </div>
                    <button type="button" aria-label={`Remove timeline entry ${i + 1}`} onClick={() => set('history', 'timeline')(d.history.timeline.filter((_, j) => j !== i))}
                      className="mt-1.5 flex h-9 w-9 items-center justify-center rounded-lg text-subtle hover:bg-danger/10 hover:text-danger">
                      <X aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
              {d.history.timeline.length < 8 && (
                <button type="button" onClick={() => set('history', 'timeline')([...d.history.timeline, { year: '', name: '', note: '' }])}
                  className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-primary hover:bg-primary/10">
                  <Plus aria-hidden="true" className="h-4 w-4" /> Add timeline entry
                </button>
              )}
            </div>
          </Section>

          <Section title="Programs" hint="The program tiles come from Programs & Projects" open={open === 'programs'} onToggle={() => toggle('programs')} show={d.programs.show} onShow={setShow('programs')}>
            <Input label="Title" value={d.programs.title} onChange={set('programs', 'title')} maxLength={160} />
            <Textarea label="Description" rows={3} value={d.programs.description} onChange={set('programs', 'description')} maxLength={600} />
          </Section>

          <Section title="Activities and notices" hint="Events and announcements come from the records" open={open === 'updates'} onToggle={() => toggle('updates')} show={d.updates.show} onShow={setShow('updates')}>
            <Input label="Activities title" value={d.updates.title} onChange={set('updates', 'title')} maxLength={160} />
            <Input label="Notices title" value={d.updates.noticesTitle} onChange={set('updates', 'noticesTitle')} maxLength={160} />
          </Section>

          <Section title="Council" hint="Names come from the SK officer accounts" open={open === 'council'} onToggle={() => toggle('council')} show={d.council.show} onShow={setShow('council')}>
            <Input label="Title" value={d.council.title} onChange={set('council', 'title')} maxLength={160} />
            <Textarea label="Description" rows={2} value={d.council.description} onChange={set('council', 'description')} maxLength={600} />
          </Section>

          <Section title="Join band" hint="The invitation to register" open={open === 'join'} onToggle={() => toggle('join')} show={d.join.show} onShow={setShow('join')}>
            <Input label="Title" value={d.join.title} onChange={set('join', 'title')} maxLength={160} />
            <Textarea label="Text" rows={3} value={d.join.text} onChange={set('join', 'text')} maxLength={600} />
            <ListField label="List item" items={d.join.perks} onChange={set('join', 'perks')} max={8} rows={1} addLabel="Add list item" />
          </Section>

          <Section title="Contact" hint="Address, email and phone are edited in Settings" open={open === 'contact'} onToggle={() => toggle('contact')} show={d.contact.show} onShow={setShow('contact')}>
            <Input label="Title" value={d.contact.title} onChange={set('contact', 'title')} maxLength={160} />
            <Textarea label="Description" rows={2} value={d.contact.description} onChange={set('contact', 'description')} maxLength={600} />
            <Textarea label="Note" rows={3} value={d.contact.note} onChange={set('contact', 'note')} maxLength={600} />
          </Section>

          <p className="px-1 text-xs text-subtle">Empty text boxes use the original wording. The defaults are kept in the system, so “Reset to default” always works.</p>
        </div>

        <div className="xl:sticky xl:top-20 xl:self-start">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-muted">Live preview</p>
            <div className="inline-flex rounded-lg bg-surface2 p-0.5" role="group" aria-label="Preview size">
              {[['desktop', Monitor, 'Computer'], ['phone', Smartphone, 'Phone']].map(([k, icon, label]) => {
                const Icon = icon;
                return (
                  <button key={k} type="button" onClick={() => setDevice(k)} aria-pressed={device === k}
                    className={cn('inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-semibold', device === k ? 'bg-surface text-fg shadow-card' : 'text-muted hover:text-fg')}>
                    <Icon aria-hidden="true" className="h-3.5 w-3.5" /> {label}
                  </button>
                );
              })}
            </div>
          </div>
          <Preview content={d} device={device} />
        </div>
      </div>
    </>
  );
}

