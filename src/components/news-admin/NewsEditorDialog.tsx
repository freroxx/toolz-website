import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { newsDefaults, newsFrequencies, newsItemSchema, describeTargeting, versionEligible, type NewsItem } from '@/lib/news-schema';
import { describeWhen, getVisibilityVerdict } from '@/lib/newsVerdict';
import { useUpdateManifest } from '@/hooks/use-update-manifest';
import { NewsPreviewCard } from './NewsPreviewCard';
import { NewsBody } from '@/components/news/NewsBody';
import { newsPriorityChipStyle } from '@/lib/newsStyle';

type Form = typeof newsDefaults & { id?: string };
type TabId = 'content' | 'targeting' | 'behavior';

function toLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function fromLocal(s: string): string | null {
  if (!s.trim()) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function atMidnightPlus(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(9, 0, 0, 0);
  return d.toISOString();
}

/**
 * Downscale an image in-browser (max 1600px side, JPEG q0.85) and return a
 * data URL, keeping uploads small before they reach the imgbb proxy.
 */
function downscaleImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const MAX = 1600;
        const scale = Math.min(1, MAX / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas unavailable');
        ctx.drawImage(img, 0, 0, w, h);
        const out = canvas.toDataURL('image/jpeg', 0.85);
        URL.revokeObjectURL(url);
        resolve(out);
      } catch (e) {
        URL.revokeObjectURL(url);
        reject(e instanceof Error ? e : new Error('Image processing failed'));
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image file'));
    };
    img.src = url;
  });
}

// Priority chip colors come from lib/newsStyle (shared with the /news page),
// so the editor speaks the same color language as the public feed.

const TEMPLATES: { name: string; title: string; body: string; priority: Form['priority']; frequency: Form['frequency'] }[] = [
  {
    name: 'Changelog',
    title: "What's new in ",
    body: '## Highlights\n\n- \n- \n\n[Full changelog](https://github.com/freroxx/toolz/releases)',
    priority: 'feature',
    frequency: 'once',
  },
  {
    name: 'Hotfix',
    title: 'Critical fix: ',
    body: 'Please update as soon as possible. **Important** fix inside.',
    priority: 'critical',
    frequency: 'once',
  },
  {
    name: 'Promo',
    title: '',
    body: '',
    priority: 'promo',
    frequency: 'weekly',
  },
  {
    name: 'Maintenance',
    title: 'Scheduled maintenance',
    body: '> Some features may be briefly unavailable.\n\nWe will keep this notice updated.',
    priority: 'info',
    frequency: 'daily',
  },
];

const FREQUENCY_PRESETS: { name: string; frequency: Form['frequency']; intervalHours: number | null; maxImpressions: number | null }[] = [
  { name: 'Once', frequency: 'once', intervalHours: null, maxImpressions: null },
  { name: 'Every launch', frequency: 'every_launch', intervalHours: null, maxImpressions: null },
  { name: 'Daily', frequency: 'daily', intervalHours: null, maxImpressions: null },
  { name: 'Weekly ×4', frequency: 'weekly', intervalHours: null, maxImpressions: 4 },
  { name: 'Custom', frequency: 'interval', intervalHours: 72, maxImpressions: null },
];

function tabForPath(path: (string | number)[]): TabId {
  const p = String(path[0] ?? '');
  if (['minAppVersion', 'maxAppVersion', 'onlyVersions', 'excludedVersions'].includes(p)) return 'targeting';
  if (['publishAt', 'expiresAt', 'frequency', 'intervalHours', 'maxImpressions'].includes(p)) return 'behavior';
  return 'content';
}

export function NewsEditorDialog({
  open,
  initial,
  saving,
  onClose,
  onSave,
  onUploadImage,
}: {
  open: boolean;
  initial: NewsItem | null;
  saving: boolean;
  onClose: () => void;
  onSave: (form: Form) => Promise<void>;
  onUploadImage: (imageBase64: string, name: string) => Promise<string>;
}) {
  const [form, setForm] = useState<Form>({ ...newsDefaults });
  const [err, setErr] = useState<string | null>(null);
  const [tabErrors, setTabErrors] = useState<Partial<Record<TabId, number>>>({});
  const [tab, setTab] = useState<TabId>('content');
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [simVersion, setSimVersion] = useState('');
  const [uploading, setUploading] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // This controlled dialog has no Radix trigger, so Radix cannot return
  // focus on close (the title autoFocus also leaves nothing outside to
  // restore to). Remember the last control used outside the dialog and
  // refocus it from onCloseAutoFocus below.
  const returnFocusRef = useRef<HTMLElement | null>(null);
  // Snapshot of the form exactly as opened. The dirty flag alone fires when
  // an already-active segmented control is tapped again (same value set),
  // so the discard prompt compares values against this snapshot instead.
  const openFormRef = useRef<Form>({ ...newsDefaults });
  const { versionName: latestVersion } = useUpdateManifest();

  useEffect(() => {
    if (open) {
      setErr(null);
      setTabErrors({});
      setDirty(false);
      setConfirmDiscard(false);
      setTab('content');
      const opening: Form = initial ? { ...newsDefaults, ...initial } : { ...newsDefaults };
      openFormRef.current = opening;
      setForm(opening);
    }
  }, [open, initial]);

  // Track the last outside control while closed. Pointerdown on the opening
  // button is captured too: some browsers never focus a clicked button, and
  // menu items are ignored so the menu trigger (not the item) is remembered.
  useEffect(() => {
    if (open) return;
    const onFocusIn = (e: FocusEvent) => {
      const t = e.target;
      if (t instanceof HTMLElement && t !== document.body && !t.closest('[role="dialog"],[role="menu"]')) returnFocusRef.current = t;
    };
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target;
      if (!(t instanceof Element) || t.closest('[role="dialog"],[role="menu"]')) return;
      const btn = t.closest('button');
      if (btn instanceof HTMLElement) returnFocusRef.current = btn;
    };
    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [open]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setDirty(true);
    setForm((f) => ({ ...f, [k]: v }));
  };

  // A custom action label is the text of the app popup's CTA button: it only
  // exists when there is an Action URL. The server would silently drop the
  // label otherwise; make that rule plain instead of losing the text.
  const actionProblem = (f: Form): string | null =>
    (f.actionLabel ?? '').trim() && !(f.actionUrl ?? '').trim()
      ? 'Action label needs an Action URL: the label is the text of the popup button. Without a URL the card shows "Got it" and the label is dropped. Add a URL or clear the label, then save again.'
      : null;

  const setPriority = (p: Form['priority']) => {
    setDirty(true);
    setForm((f) => ({ ...f, priority: p, requiresAction: p === 'critical' ? true : false }));
  };

  const verdict = useMemo(
    () => getVisibilityVerdict({ status: form.status, publishAt: form.publishAt ?? null, expiresAt: form.expiresAt ?? null }),
    [form.status, form.publishAt, form.expiresAt],
  );

  const simResult = useMemo(() => {
    const v = simVersion.trim();
    if (!v) return null;
    const ok = versionEligible(
      { minAppVersion: form.minAppVersion ?? null, maxAppVersion: form.maxAppVersion ?? null, onlyVersions: form.onlyVersions ?? [], excludedVersions: form.excludedVersions ?? [] },
      v,
    );
    return ok;
  }, [simVersion, form.minAppVersion, form.maxAppVersion, form.onlyVersions, form.excludedVersions]);

  const insertAtCursor = (before: string, after = '', linePrefix = '') => {
    const el = bodyRef.current;
    if (!el) {
      set('body', `${form.body}${before}text${after}`);
      return;
    }
    const { selectionStart: s, selectionEnd: e, value } = el;
    const selected = value.slice(s, e) || 'text';
    let insert: string;
    if (linePrefix) {
      insert = selected.split('\n').map((l) => `${linePrefix}${l}`).join('\n');
    } else {
      insert = `${before}${selected}${after}`;
    }
    const next = `${value.slice(0, s)}${insert}${value.slice(e)}`;
    set('body', next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = s + insert.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const applyTemplate = (t: (typeof TEMPLATES)[number]) => {
    setDirty(true);
    setForm((f) => ({
      ...f,
      title: f.title.trim() ? f.title : t.title,
      body: f.body.trim() ? f.body : t.body,
      priority: t.priority,
      frequency: t.frequency,
      requiresAction: t.priority === 'critical',
    }));
  };

  const saveWith = async (patch: Partial<Form>) => {
    setErr(null);
    const next = { ...form, ...patch };
    setForm(next);
    const linkProblem = actionProblem(next);
    if (linkProblem) {
      setTabErrors({});
      setErr(linkProblem);
      setTab('content');
      return;
    }
    const parsed = newsItemSchema.safeParse({ ...next, onlyVersions: next.onlyVersions ?? [], excludedVersions: next.excludedVersions ?? [] });
    if (!parsed.success) {
      const counts: Partial<Record<TabId, number>> = {};
      for (const issue of parsed.error.issues) {
        const t = tabForPath(issue.path);
        counts[t] = (counts[t] ?? 0) + 1;
      }
      setTabErrors(counts);
      setErr(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
      const first = parsed.error.issues[0];
      if (first) setTab(tabForPath(first.path));
      return;
    }
    try {
      await onSave(next);
      setDirty(false);
    } catch (e) {
      setErr(`${e instanceof Error ? e.message : 'Save failed'}. Your edits are still here: fix the problem and try saving again.`);
    }
  };

  // Real unsaved changes: values differ from the form as opened. Reverting
  // every edit back to the opening values closes without a prompt.
  const hasUnsavedChanges = JSON.stringify(form) !== JSON.stringify(openFormRef.current);

  const tryClose = () => {
    // Any close attempt (X, Esc, overlay, Cancel) with unsaved changes only
    // reveals the prompt; it never discards by itself. The old
    // `dirty && !confirmDiscard` check let a second Esc/X press slip past
    // the prompt and throw the edits away without clicking Discard.
    if (dirty && hasUnsavedChanges) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  const statusCaption =
    form.status === 'published'
      ? 'Published: on /news within about 1 min if the time window is open.'
      : form.status === 'draft'
        ? 'Draft: invisible everywhere until published.'
        : 'Archived: history only, no popup.';

  const isNew = !initial || !initial.id;

  // Visibility verdict pinned above the scroll body (its own grid row), so
  // it stays readable at 390px and on desktop without scrolling for it.
  const verdictBanner = (
    <div
      role="status"
      className={`break-words rounded-xl px-4 py-3 text-[13px] font-bold leading-snug landscape:px-3 landscape:py-2 landscape:text-xs ${
        verdict.live
          ? 'bg-[hsl(var(--md-secondary-container))] text-[hsl(var(--md-on-secondary-container))]'
          : 'bg-[hsl(var(--md-tertiary-container))] text-[hsl(var(--md-on-tertiary-container))]'
      }`}
    >
      {verdict.live
        ? `Live now: appears on /news within about 1 min${form.publishAt ? ` (since ${describeWhen(form.publishAt)})` : ''}.`
        : `Not live: ${verdict.reason}. Check the status and time window, then save again.`}
    </div>
  );

  // Live preview: what the app and /news will render. One shared block so
  // the desktop rail and the mobile stack cannot drift.
  const preview = (
    <>
      <div>
        <Label className="mb-2 block text-[13px] font-semibold text-[hsl(var(--md-on-surface-variant))]">Popup (what the app shows)</Label>
        <NewsPreviewCard item={form} />
      </div>
      <div>
        <Label className="mb-2 block text-[13px] font-semibold text-[hsl(var(--md-on-surface-variant))]">Website article (what /news shows)</Label>
        <div className="min-w-0 break-words rounded-2xl border border-[hsl(var(--md-outline-variant)/0.7)] bg-[hsl(var(--md-surface-container-lowest))] p-4 sm:p-5">
          <div className="mb-2 break-words text-lg font-extrabold">{form.title || 'Title preview'}</div>
          <NewsBody body={form.body || 'Body preview…'} />
        </div>
      </div>
    </>
  );

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) tryClose(); }}>
      {/* Fixed-height rows: header / status strip / verdict / scrollable
          body / pinned actions. The form scrolls between them, so the
          verdict, save errors and discard confirmation stay visible no
          matter how deep the user has scrolled. */}
      {/* Close button: the shared dialog already ships a centered 44px
          target, so no local override is needed here. */}
      <DialogContent
        onCloseAutoFocus={(event) => {
          const el = returnFocusRef.current;
          if (el && el.isConnected) {
            event.preventDefault();
            el.focus({ preventScroll: true });
          }
        }}
        className="grid-rows-[auto_auto_auto_minmax(0,1fr)_auto] max-h-[92dvh] landscape:max-h-[96dvh] w-[calc(100vw-1rem)] max-w-[calc(100vw-1rem)] gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-5xl sm:rounded-3xl"
      >
        <DialogHeader className="px-4 pb-3 pt-5 text-left landscape:pb-2 landscape:pt-3 sm:px-6 sm:pt-6">
          <DialogTitle className="pr-10 text-lg font-extrabold sm:text-xl">{isNew ? 'New announcement' : 'Edit announcement'}</DialogTitle>
        </DialogHeader>

        {/* Status + priority share one strip: the two setup choices are visible
            up front without a full column each. Status is a joined segmented
            control, priority chips reuse the /news container colors. */}
        <div className="flex flex-wrap items-start gap-x-8 gap-y-3 px-4 pb-1 landscape:gap-y-2 sm:px-6">
          <div className="min-w-0 max-w-full" role="group" aria-labelledby="news-editor-status-label">
            <Label id="news-editor-status-label" className="mb-2 block text-[13px] font-semibold text-[hsl(var(--md-on-surface-variant))]">Status</Label>
            <div className="flex max-w-full overflow-hidden rounded-xl border border-[hsl(var(--md-outline-variant))]">
              {(['draft', 'published', 'archived'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={form.status === s}
                  onClick={() => set('status', s)}
                  className={`inline-flex h-10 min-h-11 min-w-0 flex-1 items-center justify-center border-l border-[hsl(var(--md-outline-variant))] px-3 text-sm font-bold capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[hsl(var(--md-primary))] first:border-l-0 sm:min-h-10 sm:px-5 ${
                    form.status === s
                      ? 'bg-primary text-primary-foreground'
                      : 'text-[hsl(var(--md-on-surface-variant))] hover:bg-[hsl(var(--md-surface-container-low))]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-[hsl(var(--md-on-surface-variant))]">{statusCaption}</p>
          </div>
          <div className="min-w-0 max-w-full" role="group" aria-labelledby="news-editor-priority-label">
            <Label id="news-editor-priority-label" className="mb-2 block text-[13px] font-semibold text-[hsl(var(--md-on-surface-variant))]">Priority</Label>
            {/* One row: chips scroll sideways on narrow phones instead of
                wrapping under the status control and growing the pinned strip. */}
            <div className="flex max-w-full gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
              {(['info', 'feature', 'fix', 'promo', 'critical'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={form.priority === p}
                  onClick={() => setPriority(p)}
                  style={form.priority === p ? newsPriorityChipStyle(p) : undefined}
                  className={`inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border px-2.5 py-2 text-[13px] font-bold capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))] focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(var(--md-surface))] sm:min-h-10 sm:px-3.5 sm:text-sm ${
                    form.priority === p
                      ? 'border-transparent'
                      : 'border-[hsl(var(--md-outline-variant))] text-[hsl(var(--md-on-surface-variant))] hover:bg-[hsl(var(--md-surface-container-low))]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            {form.priority === 'critical' && (
              <p className="mt-1 text-xs text-[hsl(var(--md-error))]">Critical bypasses user toggles: use sparingly.</p>
            )}
          </div>
        </div>

        <div className="px-4 pb-3 pt-2 landscape:pb-2 landscape:pt-1 sm:px-6">{verdictBanner}</div>

        {/* Scrollable body: the form on the left, the live preview pinned on
            the right on large screens: write and see the result without
            switching to a preview tab. On phones the preview stacks below. */}
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-3 pt-1 [scrollbar-gutter:stable] sm:px-6">
          <div className="min-w-0 lg:grid lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-7">
            <Tabs value={tab} onValueChange={(v) => setTab(v as TabId)}>
              <TabsList className="sticky top-0 z-10 h-11 w-full rounded-xl bg-[hsl(var(--md-surface-container-high))] shadow-sm sm:h-10">
                <TabsTrigger value="content" className="min-h-9 min-w-0 flex-1 truncate rounded-xl px-1.5 text-[13px] sm:min-h-8 sm:px-3 sm:text-sm">Content{tabErrors.content ? ` (${tabErrors.content})` : ''}</TabsTrigger>
                <TabsTrigger value="targeting" className="min-h-9 min-w-0 flex-1 truncate rounded-xl px-1.5 text-[13px] sm:min-h-8 sm:px-3 sm:text-sm">Targeting{tabErrors.targeting ? ` (${tabErrors.targeting})` : ''}</TabsTrigger>
                <TabsTrigger value="behavior" className="min-h-9 min-w-0 flex-1 truncate rounded-xl px-1.5 text-[13px] sm:min-h-8 sm:px-3 sm:text-sm">Behavior{tabErrors.behavior ? ` (${tabErrors.behavior})` : ''}</TabsTrigger>
              </TabsList>

              <TabsContent value="content" className="grid gap-4 pt-4">
                <div role="group" aria-labelledby="news-editor-template-label">
                  <Label id="news-editor-template-label" className="mb-2 block text-[13px] font-semibold text-[hsl(var(--md-on-surface-variant))]">Template</Label>
                  <div className="flex flex-wrap gap-2">
                    {TEMPLATES.map((t) => (
                      <Button key={t.name} variant="outline" size="sm" className="min-h-11 rounded-xl sm:min-h-9" onClick={() => applyTemplate(t)}>
                        {t.name}
                      </Button>
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-[hsl(var(--md-on-surface-variant))]">Fills priority + frequency; title/body only when empty.</p>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="news-editor-title">Title ({form.title.length}/120)</Label>
                  <Input id="news-editor-title" autoFocus value={form.title} maxLength={120} onChange={(e) => set('title', e.target.value)} placeholder="What's new in 1.2" className="min-w-0 rounded-xl" />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="news-editor-body">Body ({form.body.length}/2000, markdown, no HTML)</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { l: 'B', aria: 'Bold', fn: () => insertAtCursor('**', '**') },
                      { l: 'I', aria: 'Italic', fn: () => insertAtCursor('*', '*') },
                      { l: '</>', aria: 'Inline code', fn: () => insertAtCursor('`', '`') },
                      { l: 'Link', aria: 'Insert link', fn: () => insertAtCursor('[', '](https://)') },
                      { l: '• List', aria: 'Bulleted list', fn: () => insertAtCursor('', '', '- ') },
                      { l: '1. List', aria: 'Numbered list', fn: () => insertAtCursor('', '', '1. ') },
                      { l: 'Quote', aria: 'Quote', fn: () => insertAtCursor('', '', '> ') },
                      { l: 'Code', aria: 'Code block', fn: () => insertAtCursor('```\n', '\n```') },
                    ].map((b) => (
                      <Button key={b.l} variant="ghost" size="sm" aria-label={b.aria} className={`min-h-11 rounded-xl px-3 font-mono sm:min-h-9 ${b.l === 'B' ? 'font-bold' : b.l === 'I' ? 'italic' : ''}`} onClick={b.fn}>
                        {b.l}
                      </Button>
                    ))}
                  </div>
                  <Textarea id="news-editor-body" ref={bodyRef} value={form.body} maxLength={2000} rows={10} onChange={(e) => set('body', e.target.value)} placeholder="## Highlights&#10;&#10;- **Faster** downloads&#10;- [Changelog](https://…)" className="min-w-0 rounded-xl font-mono text-base sm:text-sm" />
                  <p className="text-xs text-[hsl(var(--md-on-surface-variant))]">Renders on popup, history, /news and admin preview: headings, bold/italic/code, links, lists, quotes, code blocks, tables.</p>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="news-editor-image-url">Image (upload to imgbb, or paste URL)</Label>
                  <div className="flex min-w-0 gap-2">
                    <Input id="news-editor-image-url" value={form.imageUrl ?? ''} onChange={(e) => set('imageUrl', e.target.value || null)} placeholder="https://…" className="min-w-0 flex-1 rounded-xl" />
                    <Button
                      variant="outline"
                      className="min-h-11 shrink-0 rounded-xl sm:min-h-10"
                      disabled={uploading}
                      onClick={() => fileRef.current?.click()}
                    >
                      {uploading ? 'Uploading…' : 'Upload'}
                    </Button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        setErr(null);
                        setUploading(true);
                        try {
                          const dataUrl = await downscaleImage(file);
                          const url = await onUploadImage(dataUrl, file.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'toolz-news');
                          set('imageUrl', url);
                        } catch (e2) {
                          setErr(e2 instanceof Error ? e2.message : 'Image upload failed');
                        } finally {
                          setUploading(false);
                        }
                      }}
                    />
                  </div>
                  {form.imageUrl && (
                    <img src={form.imageUrl} alt="" loading="lazy" className="max-h-64 w-full rounded-xl border border-[hsl(var(--md-outline-variant)/0.5)] bg-[hsl(var(--md-surface-container-lowest))] object-contain" />
                  )}
                  <p className="text-xs text-[hsl(var(--md-on-surface-variant))]">Images are downscaled in-browser (max 1600px, JPEG) then hosted on imgbb.</p>
                </div>
                <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                  <div className="grid min-w-0 gap-2">
                    <Label htmlFor="news-editor-action-label">Action label ({(form.actionLabel ?? '').length}/50)</Label>
                    <Input id="news-editor-action-label" value={form.actionLabel ?? ''} maxLength={50} onChange={(e) => set('actionLabel', e.target.value || null)} placeholder="Try it" className="min-w-0 rounded-xl" />
                  </div>
                  <div className="grid min-w-0 gap-2">
                    <Label htmlFor="news-editor-action-url">Action URL</Label>
                    <Input id="news-editor-action-url" value={form.actionUrl ?? ''} onChange={(e) => set('actionUrl', e.target.value || null)} placeholder="https://… or toolz://…" className="min-w-0 rounded-xl" />
                  </div>
                  {(form.actionLabel ?? '').trim() && !(form.actionUrl ?? '').trim() ? (
                    <p className="break-words rounded-xl bg-[hsl(var(--md-tertiary-container))] px-3 py-2 text-xs font-semibold leading-snug text-[hsl(var(--md-on-tertiary-container))] sm:col-span-2">
                      Action label needs an Action URL: the label is the text of the popup button. Without a URL the card shows “Got it” and the label is dropped.
                    </p>
                  ) : null}
                </div>
              </TabsContent>

              <TabsContent value="targeting" className="grid gap-4 pt-4">
                <Button variant="outline" className="min-h-11 w-fit rounded-xl sm:min-h-10" onClick={() => { setDirty(true); setForm((f) => ({ ...f, minAppVersion: null, maxAppVersion: null, onlyVersions: [], excludedVersions: [] })); }}>
                  Reset to everyone
                </Button>
                <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                  <div className="grid min-w-0 gap-2">
                    <Label htmlFor="news-editor-min-version">Min version (optional)</Label>
                    <Input id="news-editor-min-version" value={form.minAppVersion ?? ''} onChange={(e) => set('minAppVersion', e.target.value || null)} placeholder="1.1.0" className="min-w-0 rounded-xl" />
                  </div>
                  <div className="grid min-w-0 gap-2">
                    <Label htmlFor="news-editor-max-version">Max version (optional)</Label>
                    <Input id="news-editor-max-version" value={form.maxAppVersion ?? ''} onChange={(e) => set('maxAppVersion', e.target.value || null)} placeholder="1.9.9" className="min-w-0 rounded-xl" />
                  </div>
                </div>
                <div className="grid min-w-0 gap-2">
                  <Label htmlFor="news-editor-only-versions">Only versions (comma separated, empty = all)</Label>
                  <div className="flex min-w-0 gap-2">
                    <Input id="news-editor-only-versions" value={(form.onlyVersions ?? []).join(', ')} onChange={(e) => set('onlyVersions', e.target.value.split(',').map((s) => s.trim()).filter(Boolean))} placeholder="1.1.6, 1.2.0" className="min-w-0 flex-1 rounded-xl" />
                    <Button variant="outline" className="min-h-11 shrink-0 rounded-xl sm:min-h-10" onClick={() => set('onlyVersions', latestVersion ? [latestVersion] : [])}>
                      Latest{latestVersion ? ` (${latestVersion})` : ''}
                    </Button>
                  </div>
                </div>
                <div className="grid min-w-0 gap-2">
                  <Label htmlFor="news-editor-excluded-versions">Excluded versions (comma separated)</Label>
                  <Input id="news-editor-excluded-versions" value={(form.excludedVersions ?? []).join(', ')} onChange={(e) => set('excludedVersions', e.target.value.split(',').map((s) => s.trim()).filter(Boolean))} placeholder="1.1.5-beta" className="min-w-0 rounded-xl" />
                </div>
                <div className="min-w-0 rounded-xl border border-[hsl(var(--md-outline-variant)/0.7)] bg-[hsl(var(--md-surface-container-low))] p-4 text-[13px]">
                  <div className="mb-2 font-bold">Who sees this</div>
                  <p className="break-words text-[hsl(var(--md-on-surface-variant))]">
                    {describeTargeting({ ...form, onlyVersions: form.onlyVersions ?? [], excludedVersions: form.excludedVersions ?? [] })}
                  </p>
                  <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
                    <Input id="news-editor-sim-version" aria-label="Test version" value={simVersion} onChange={(e) => setSimVersion(e.target.value)} placeholder="Test version, e.g. 1.1.6" className="min-h-11 min-w-0 max-w-[200px] flex-1 rounded-xl sm:min-h-10" />
                    {simResult !== null && (
                      <span role="status" className={`rounded-full px-2.5 py-1 text-xs font-bold ${simResult ? 'bg-[hsl(var(--md-secondary-container))] text-[hsl(var(--md-on-secondary-container))]' : 'bg-[hsl(var(--md-error-container))] text-[hsl(var(--md-on-error-container))]'}`}>
                        {simResult ? 'Sees it' : 'Hidden for this version'}
                      </span>
                    )}
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="behavior" className="grid gap-4 pt-4">
                <div role="group" aria-labelledby="news-editor-recurrence-label">
                  <Label id="news-editor-recurrence-label" className="mb-2 block text-[13px] font-semibold text-[hsl(var(--md-on-surface-variant))]">Recurrence preset</Label>
                  <div className="flex flex-wrap gap-2">
                    {FREQUENCY_PRESETS.map((p) => {
                      const active = form.frequency === p.frequency && (p.frequency !== 'interval' || form.intervalHours === p.intervalHours);
                      return (
                        <button
                          key={p.name}
                          type="button"
                          aria-pressed={active}
                          onClick={() => { setDirty(true); setForm((f) => ({ ...f, frequency: p.frequency, intervalHours: p.intervalHours, maxImpressions: p.maxImpressions })); }}
                          className={`inline-flex min-h-11 items-center justify-center rounded-xl border px-4 py-2 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))] focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(var(--md-surface))] sm:min-h-10 ${active ? 'border-transparent bg-primary text-primary-foreground' : 'border-[hsl(var(--md-outline-variant)/0.7)] text-[hsl(var(--md-on-surface-variant))] hover:bg-[hsl(var(--md-surface-container-low))]'}`}
                        >
                          {p.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                  <div className="grid min-w-0 gap-2">
                    <Label htmlFor="news-editor-frequency">Frequency</Label>
                    <select id="news-editor-frequency" value={form.frequency} onChange={(e) => set('frequency', e.target.value as Form['frequency'])} className="h-10 min-h-11 min-w-0 rounded-xl border border-[hsl(var(--md-outline-variant)/0.6)] bg-[hsl(var(--md-surface-container-low))] px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))] sm:min-h-10">
                      {newsFrequencies.map((f) => <option key={f} value={f}>{f}</option>)}
                    </select>
                  </div>
                  <div className="grid min-w-0 gap-2">
                    <Label htmlFor="news-editor-interval-hours">Every N hours</Label>
                    <Input id="news-editor-interval-hours" type="number" min={1} max={720} value={form.intervalHours ?? ''} onChange={(e) => set('intervalHours', e.target.value ? Number(e.target.value) : null)} className="min-w-0 rounded-xl" />
                  </div>
                </div>
                <div className="grid min-w-0 gap-2">
                  <Label htmlFor="news-editor-max-impressions">Max impressions per device (empty = unlimited)</Label>
                  <Input id="news-editor-max-impressions" type="number" min={1} max={100} value={form.maxImpressions ?? ''} onChange={(e) => set('maxImpressions', e.target.value ? Number(e.target.value) : null)} className="min-w-0 rounded-xl" />
                </div>
                <div role="group" aria-labelledby="news-editor-disappear-label">
                  <Label id="news-editor-disappear-label" className="mb-2 block text-[13px] font-semibold text-[hsl(var(--md-on-surface-variant))]">Disappear after (auto-delete from devices)</Label>
                  <div className="flex flex-wrap gap-2">
                    {[
                      { l: 'Never', hours: null as number | null },
                      { l: '1 hour', hours: 1 },
                      { l: '24 hours', hours: 24 },
                      { l: '7 days', hours: 168 },
                      { l: '30 days', hours: 720 },
                    ].map((b) => {
                      // Presentation only: mark the preset whose window the
                      // current expiry actually matches, not every timed one.
                      const publishMs = form.publishAt ? Date.parse(form.publishAt) : NaN;
                      const baseMs = Number.isFinite(publishMs) ? publishMs : Date.now();
                      const expiryMs = form.expiresAt ? Date.parse(form.expiresAt) : NaN;
                      const active = b.hours === null
                        ? !form.disappearing
                        : form.disappearing && Number.isFinite(expiryMs) && Math.abs(expiryMs - baseMs - b.hours * 3_600_000) < 120_000;
                      return (
                        <button
                          key={b.l}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setDirty(true);
                            if (b.hours === null) {
                              setForm((f) => ({ ...f, disappearing: false, expiresAt: null }));
                            } else {
                              const parsed = form.publishAt ? Date.parse(form.publishAt) : NaN;
                              const base = Number.isFinite(parsed) ? parsed : Date.now();
                              setForm((f) => ({ ...f, disappearing: true, expiresAt: new Date(base + (b.hours as number) * 3_600_000).toISOString() }));
                            }
                          }}
                          className={`inline-flex min-h-11 items-center justify-center rounded-xl border px-4 py-2 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--md-primary))] focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(var(--md-surface))] sm:min-h-10 ${active ? 'border-transparent bg-primary text-primary-foreground' : 'border-[hsl(var(--md-outline-variant)/0.7)] text-[hsl(var(--md-on-surface-variant))] hover:bg-[hsl(var(--md-surface-container-low))]'}`}
                        >
                          {b.l}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1 text-xs text-[hsl(var(--md-on-surface-variant))]">
                    {form.disappearing
                      ? `Vanishes from popups, notifications and history ${form.expiresAt ? describeWhen(form.expiresAt) : ''}.`
                      : 'Stays in history after expiring (unless "Keep in history" is off).'}
                  </p>
                </div>
                <div className="grid min-w-0 gap-3 text-sm font-medium min-[520px]:grid-cols-2">
                  {(['pinned', 'dismissible', 'showInHistory', 'notify'] as const).map((k) => (
                    <label key={k} htmlFor={`news-editor-switch-${k}`} className="flex min-h-11 min-w-0 cursor-pointer items-center justify-between gap-3 rounded-xl border border-[hsl(var(--md-outline-variant)/0.7)] bg-[hsl(var(--md-surface-container-low))] px-4 py-3">
                      <span className="min-w-0">{k === 'notify' ? 'Post notification' : k === 'dismissible' ? 'Allow dismiss' : k === 'showInHistory' ? 'Keep in history' : 'Pin to top'}</span>
                      <Switch id={`news-editor-switch-${k}`} checked={!!form[k]} onCheckedChange={(v) => set(k, v as Form[typeof k])} />
                    </label>
                  ))}
                  <div className="rounded-xl border border-[hsl(var(--md-outline-variant)/0.7)] px-4 py-3 text-[13px] leading-snug text-[hsl(var(--md-on-surface-variant))] min-[520px]:col-span-2">
                    Blocking dialog is automatic for critical priority (requiresAction).
                  </div>
                </div>
                <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                  <div className="grid min-w-0 gap-2">
                    <Label htmlFor="news-editor-publish-at">Publish at (empty = now, your local time)</Label>
                    <Input id="news-editor-publish-at" type="datetime-local" value={toLocal(form.publishAt ?? null)} onChange={(e) => set('publishAt', fromLocal(e.target.value))} className="min-w-0 rounded-xl" />
                    {form.publishAt && (
                      <p className="text-xs text-[hsl(var(--md-on-surface-variant))]" title={form.publishAt}>
                        = {new Date(form.publishAt).toLocaleString()} local · stored as UTC
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { l: 'Now', fn: () => set('publishAt', null) },
                        { l: '+1h', fn: () => set('publishAt', new Date(Date.now() + 3_600_000).toISOString()) },
                        { l: 'Tomorrow 9:00', fn: () => set('publishAt', atMidnightPlus(1)) },
                        { l: '+7d', fn: () => set('publishAt', atMidnightPlus(7)) },
                      ].map((b) => (
                        <Button key={b.l} variant="ghost" size="sm" className="min-h-11 rounded-xl px-3 sm:min-h-9" onClick={b.fn}>{b.l}</Button>
                      ))}
                    </div>
                  </div>
                  <div className="grid min-w-0 gap-2">
                    <Label htmlFor="news-editor-expires-at">Expires at (empty = never, your local time)</Label>
                    <Input id="news-editor-expires-at" type="datetime-local" value={toLocal(form.expiresAt ?? null)} onChange={(e) => set('expiresAt', fromLocal(e.target.value))} className="min-w-0 rounded-xl" />
                    {form.expiresAt && (
                      <p className="text-xs text-[hsl(var(--md-on-surface-variant))]" title={form.expiresAt}>
                        = {new Date(form.expiresAt).toLocaleString()} local · stored as UTC
                      </p>
                    )}
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        { l: 'Never', fn: () => { set('expiresAt', null); } },
                        { l: '+7d', fn: () => set('expiresAt', atMidnightPlus(7)) },
                        { l: '+30d', fn: () => set('expiresAt', atMidnightPlus(30)) },
                      ].map((b) => (
                        <Button key={b.l} variant="ghost" size="sm" className="min-h-11 rounded-xl px-3 sm:min-h-9" onClick={b.fn}>{b.l}</Button>
                      ))}
                    </div>
                  </div>
                </div>
              </TabsContent>

              <div className="mt-5 grid gap-4 border-t border-[hsl(var(--md-outline-variant))] pt-5 lg:hidden">
                {preview}
              </div>
            </Tabs>

            {/* Desktop: preview pinned beside the form, updated while you type. */}
            <aside className="hidden lg:grid lg:content-start lg:gap-4">
              {preview}
            </aside>
          </div>
        </div>

        {/* Pinned footer: save errors and the discard warning live above the
            actions, inside the fixed grid row: they stay on screen without
            any sticky-scroll tricks. */}
        <div className="border-t border-[hsl(var(--md-outline-variant)/0.6)] px-4 pt-3 sm:px-6">
          {err && (
            <div role="alert" tabIndex={0} className="max-h-28 overflow-y-auto overscroll-contain break-words rounded-xl bg-[hsl(var(--md-error-container))] px-4 py-3 text-[13px] font-semibold leading-snug text-[hsl(var(--md-on-error-container))] landscape:max-h-16 [scrollbar-gutter:stable]">
              {err}
            </div>
          )}
          {confirmDiscard ? (
            <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-[hsl(var(--md-tertiary-container))] px-4 py-3 text-[13px] font-semibold leading-snug text-[hsl(var(--md-on-tertiary-container))]">
              Discard unsaved changes? Your edits will be lost.
              <span className="ml-auto flex flex-wrap gap-2">
                <Button variant="outline" size="sm" className="min-h-11 rounded-xl sm:min-h-9" onClick={() => setConfirmDiscard(false)}>Keep editing</Button>
                <Button variant="destructive" size="sm" className="min-h-11 rounded-xl sm:min-h-9" onClick={onClose}>Discard</Button>
              </span>
            </div>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2 py-3 sm:py-4 max-sm:[&>*]:flex-1">
            <Button variant="outline" className="min-h-11 rounded-xl sm:min-h-10" onClick={tryClose}>Cancel</Button>
            {(!initial || !initial.id || initial.status !== 'published') && (
              <Button
                variant="secondary"
                className="min-h-11 rounded-xl font-bold sm:min-h-10"
                disabled={saving || uploading}
                onClick={() => saveWith({ status: 'draft' })}
              >
                {saving ? 'Saving…' : 'Save draft'}
              </Button>
            )}
            {initial?.id && initial.status === 'published' && (
              <Button
                variant="secondary"
                className="min-h-11 rounded-xl font-bold sm:min-h-10"
                disabled={saving || uploading}
                onClick={() => saveWith({ status: 'draft' })}
              >
                {saving ? 'Saving…' : 'Unpublish'}
              </Button>
            )}
            <Button
              className="min-h-11 rounded-xl font-bold sm:min-h-10"
              disabled={saving || uploading}
              onClick={() => saveWith(isNew ? { status: 'published', publishAt: null } : {})}
            >
              {saving ? 'Saving…' : isNew ? 'Publish now' : 'Update'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
