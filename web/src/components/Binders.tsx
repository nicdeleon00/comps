// Binder chips and the New / Rename / Delete sheet on Collection (docs/design/binders.md).
import { useState } from 'preact/hooks';
import { post, invalidate } from '../lib/api';
import { createBinder, renameBinder, deleteBinder, nameError, MAIN, MAX_BINDERS, type Binder } from '../lib/binders';
import { Sheet, Field, toast } from './ui';
import { IconPlus } from './icons';

/** All · Main · your binders · + New binder. Names only: counts and values are in the header. */
export function BinderChips({ binders, value, onPick, onNew }: { binders: Binder[]; value: string; onPick: (id: string) => void; onNew: () => void }) {
  return (
    <div class="chips scroll-chips binder-chips" role="group" aria-label="Binder">
      <button class="chip" aria-pressed={value === 'all'} onClick={() => onPick('all')}>All</button>
      {binders.map((b) => <button class="chip" key={b.id} aria-pressed={value === b.id} onClick={() => onPick(b.id)}>{b.name}</button>)}
      {binders.length - 1 < MAX_BINDERS && <button class="chip" onClick={onNew}><IconPlus size={14} />New binder</button>}
    </div>
  );
}

const cardsText = (n: number) => `${n.toLocaleString()} card${n === 1 ? '' : 's'}`;

/** New binder, or Rename / Delete for the one shown. Deleting never deletes cards: they move to Main. */
export function BinderSheet({ mode, binder, binders, cards, onDone, onClose }: {
  mode: 'new' | 'edit'; binder: Binder | null; binders: { all: Binder[]; own: Binder[] }; cards: number;
  onDone: (id: string | null) => void; onClose: () => void;
}) {
  const [name, setName] = useState(mode === 'edit' && binder ? binder.name : '');
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const error = nameError(name, binders.all, binder?.id);

  const save = async (close: () => void) => {
    setTouched(true);
    if (error) return;
    setBusy(true);
    try {
      if (mode === 'new') {
        const b = await createBinder(name, binders.own);
        onDone(b.id);
      } else if (binder) {
        await renameBinder(binder.id, name, binders.own);
      }
      close();
    } catch {
      toast("Couldn't save. Try again when you're online.");
      setBusy(false);
    }
  };

  const remove = async (close: () => void) => {
    if (!binder || binder.id === MAIN) return;
    if (!confirm(`Delete "${binder.name}"? Its ${cardsText(cards)} move to Main.`)) return;
    setBusy(true);
    try {
      const { moved } = await post<{ moved: number }>('/api/collection/move', { from: binder.id, to: MAIN });
      await deleteBinder(binder.id, binders.own);
      invalidate('/api/');
      toast(`Deleted ${binder.name}. ${cardsText(moved)} moved to Main.`);
      onDone(MAIN);
      close();
    } catch {
      toast("Couldn't delete it. Nothing was changed.");
      setBusy(false);
    }
  };

  return (
    <Sheet title={mode === 'new' ? 'New binder' : 'Binder options'} onClose={onClose}
      footer={(close) => (
        <>
          {mode === 'edit' && binder && binder.id !== MAIN && (
            <button class="btn" style={{ color: 'var(--down)', marginRight: 'auto' }} disabled={busy} onClick={() => remove(close)}>Delete binder</button>
          )}
          <button class="btn" onClick={close}>Cancel</button>
          <button class="btn primary" disabled={busy} onClick={() => save(close)}>Save</button>
        </>
      )}>
      <div class="sheet-body">
        <Field label="Name" hint={touched && error ? <span class="field-error">{error}</span> : undefined}>
          <input class="input" value={name} maxLength={40} placeholder="Trade binder" aria-invalid={touched && Boolean(error)}
            onInput={(e) => setName((e.target as HTMLInputElement).value)} onKeyDown={(e) => { if (e.key === 'Enter') (e.currentTarget.closest('.sheet')?.querySelector('.btn.primary') as HTMLButtonElement | null)?.click(); }} />
        </Field>
      </div>
    </Sheet>
  );
}
