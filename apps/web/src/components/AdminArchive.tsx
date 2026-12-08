/**
 * Archive photos of TUKE in /admin: the photos the wall's opening shows when its timeline reaches their year (at most
 * ARCHIVE.perYear per year, see ArchiveMoments). Upload (resized in the browser like a guest's photo), year, caption
 * and credit, the order within a year, hide, edit, replace, delete; and the switch for the whole archive
 * (event.archive). The title says how much longer the opening gets. Not personal data like the guests' photos, so
 * „Zmazať všetky fotky" of the guests' card never touches these.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ARCHIVE, MILESTONES, TUKE_FOUNDED, archiveHoldSeconds, type Venue } from '@ples/shared/constants';
import type { AdminArchivePhoto, EventInfo } from '@ples/shared';
import { api, archiveUrl } from '../lib/api.ts';
import { plural } from '../lib/format.ts';
import { preparePhoto, type PreparedPhoto } from '../lib/photo.ts';

/** The last year of the opening's timeline (the current year, or the anniversary if that is later). */
const lastYear = () => Math.max(new Date().getFullYear(), ...MILESTONES.map(m => m.year));
const SORT_STEP = 10;

interface Draft { year: string; caption: string; credit: string }
const emptyDraft = (): Draft => ({ year: '', caption: '', credit: '' });

/** The fields as the API takes them, or a Slovak message what is wrong. */
function check(d: Draft): { year: number; caption: string; credit: string } | string {
  const year = Number(d.year);
  if (!Number.isInteger(year) || year < TUKE_FOUNDED || year > lastYear()) return `Rok musí byť od ${TUKE_FOUNDED} do ${lastYear()}.`;
  const caption = d.caption.trim();
  if (caption.length < 2) return 'Dopíš popis fotky.';
  if (caption.length > ARCHIVE.captionChars) return `Popis môže mať najviac ${ARCHIVE.captionChars} znakov.`;
  const credit = d.credit.trim();
  if (credit.length > ARCHIVE.creditChars) return `Autor / zdroj môže mať najviac ${ARCHIVE.creditChars} znakov.`;
  return { year, caption, credit };
}

/** "5 fotiek · 4 roky · +30 s" over the photos the wall shows (visible, at most ARCHIVE.perYear a year). */
function summary(photos: AdminArchivePhoto[], on: boolean): string {
  const perYear = new Map<number, number>();
  for (const p of photos) if (!p.hidden) perYear.set(p.year, (perYear.get(p.year) ?? 0) + 1);
  const n = photos.length, years = perYear.size, extra = on ? archiveHoldSeconds(perYear) : 0;
  return [`${n} ${plural(n, 'fotka', 'fotky', 'fotiek')}`, `${years} ${plural(years, 'rok', 'roky', 'rokov')}`, `+${extra} s`].join(' · ');
}

function Fields({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  return (
    <div className="archive-fields">
      <label>Rok<input type="number" inputMode="numeric" min={TUKE_FOUNDED} max={lastYear()} value={draft.year} onChange={e => onChange({ ...draft, year: e.target.value })} /></label>
      <label className="archive-caption">Popis<input type="text" maxLength={ARCHIVE.captionChars} value={draft.caption} onChange={e => onChange({ ...draft, caption: e.target.value })} placeholder="napr. Dostavba areálu VŠT" /></label>
      <label className="archive-caption">Autor / zdroj<input type="text" maxLength={ARCHIVE.creditChars} value={draft.credit} onChange={e => onChange({ ...draft, credit: e.target.value })} placeholder="napr. foto: Haló TU 2017/18" /></label>
    </div>
  );
}

export function AdminArchive({ venue, event, onSwitch }: { venue: Venue; event: EventInfo | null; onSwitch: (on: boolean) => void }) {
  const [photos, setPhotos] = useState<AdminArchivePhoto[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // the upload form
  const [file, setFile] = useState<PreparedPhoto | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [fileKey, setFileKey] = useState(0); // a new key empties the file input
  // one photo edited inline, one asked about before it is deleted
  const [editing, setEditing] = useState<{ id: string; draft: Draft; file: PreparedPhoto | null } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setPhotos((await api.admin.archive()).photos); setError(''); } catch (err) { setError((err as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.preview); }, [file]);

  const act = async (run: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    try { await run(); await load(); return true; } catch (err) { setError((err as Error).message); return false; } finally { setBusy(false); }
  };
  const pick = async (f: File | undefined, use: (p: PreparedPhoto) => void) => {
    if (!f) return;
    try { use(await preparePhoto(f)); setError(''); } catch (err) { setError((err as Error).message); }
  };

  const add = async () => {
    const fields = check(draft);
    if (typeof fields === 'string') { setError(fields); return; }
    if (!file) { setError('Vyber fotku.'); return; }
    const last = photos.filter(p => p.year === fields.year).reduce((m, p) => Math.max(m, p.sort), -SORT_STEP);
    const ok = await act(() => api.admin.addArchive({ ...fields, credit: fields.credit || undefined, sort: Math.min(999, last + SORT_STEP) }, file.photo, file.thumb));
    if (ok) { setFile(null); setDraft(d => ({ ...emptyDraft(), year: d.year })); setFileKey(k => k + 1); }
  };

  const save = async () => {
    if (!editing) return;
    const fields = check(editing.draft);
    if (typeof fields === 'string') { setError(fields); return; }
    const files = editing.file ? { photo: editing.file.photo, thumb: editing.file.thumb } : undefined;
    if (await act(() => api.admin.patchArchive(editing.id, fields, files))) setEditing(null);
  };

  /** Moves a photo one place up or down within its year: the year's photos get sort 0, 10, 20 … in the new order. */
  const move = (p: AdminArchivePhoto, by: -1 | 1) => {
    const year = photos.filter(q => q.year === p.year);
    const i = year.findIndex(q => q.id === p.id), j = i + by;
    if (j < 0 || j >= year.length) return;
    [year[i], year[j]] = [year[j]!, year[i]!];
    void act(async () => {
      for (const [k, q] of year.entries()) if (q.sort !== k * SORT_STEP) await api.admin.patchArchive(q.id, { sort: k * SORT_STEP });
    });
  };

  const byYear = useMemo(() => {
    const groups = new Map<number, AdminArchivePhoto[]>();
    for (const p of photos) groups.set(p.year, [...(groups.get(p.year) ?? []), p]);
    return [...groups].sort((a, b) => a[0] - b[0]);
  }, [photos]);
  const on = event?.archive ?? false;

  return (
    <section className="admin-card admin-wide">
      <h2>Archívne fotky v otváraní <span className="muted">({summary(photos, on)})</span></h2>
      <p className="muted small">
        Keď časová os na stene dôjde k roku s fotkou, zastaví sa a ukáže ju (každá {ARCHIVE.photoSeconds} s, najviac{' '}
        {ARCHIVE.perYear} v jednom roku), potom roky bežia ďalej. Vlastné fotky TUKE smú ísť hneď, cudzie až so súhlasom autora.
      </p>
      <div className="join-options">
        <button type="button" className={`join-option${on ? ' on' : ''}`} onClick={() => onSwitch(true)}>Zobrazovať v otváraní</button>
        <button type="button" className={`join-option${event && !on ? ' on' : ''}`} onClick={() => onSwitch(false)}>Nezobrazovať</button>
      </div>

      <div className="archive-add">
        <label className="archive-file">
          {file ? <img src={file.preview} alt="Náhľad" /> : <span>Vybrať fotku</span>}
          <input key={fileKey} type="file" accept="image/*" onChange={e => void pick(e.target.files?.[0], p => setFile(p))} />
        </label>
        <div className="archive-add-form">
          <Fields draft={draft} onChange={setDraft} />
          <div><button type="button" className="button" disabled={busy} onClick={() => void add()}>Pridať</button></div>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}

      {byYear.length === 0 && <p className="muted">Zatiaľ žiadne archívne fotky.</p>}
      {byYear.map(([year, list]) => (
        <div key={year} className="archive-year-group">
          <h3>{year}</h3>
          {list.filter(p => !p.hidden).length > ARCHIVE.perYear && <p className="muted small">Na stene sa ukážu len prvé {ARCHIVE.perYear}.</p>}
          <ul className="admin-photos">
            {list.map((p, i) => (
              <li key={p.id} className={p.hidden ? 'archive-hidden' : undefined}>
                <a href={archiveUrl(venue.event, p.id, p.v)} target="_blank" rel="noopener" title="Celá fotka">
                  <img src={archiveUrl(venue.event, p.id, p.v, 'thumb')} alt="" loading="lazy" width={p.width} height={p.height} />
                </a>
                {editing?.id === p.id ? (
                  <div className="archive-edit">
                    <Fields draft={editing.draft} onChange={d => setEditing({ ...editing, draft: d })} />
                    <label className="chip archive-replace">
                      {editing.file ? 'Nová fotka vybraná' : 'Vymeniť fotku'}
                      <input type="file" accept="image/*" onChange={e => void pick(e.target.files?.[0], f => setEditing(ed => ed && { ...ed, file: f }))} />
                    </label>
                    <div className="admin-photo-actions">
                      <button type="button" className="button" disabled={busy} onClick={() => void save()}>Uložiť</button>
                      <button type="button" className="button ghost" onClick={() => setEditing(null)}>Zrušiť</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="admin-photo-text">
                      <b>{p.caption}</b>
                      <span className="muted small">{[p.credit, p.hidden ? 'skrytá' : null].filter(Boolean).join(' · ')}</span>
                    </div>
                    {deleting === p.id ? (
                      <div className="admin-photo-actions">
                        <span className="small">Zmazať natrvalo?</span>
                        <button type="button" className="button" disabled={busy} onClick={() => void act(() => api.admin.deleteArchive(p.id)).then(() => setDeleting(null))}>Zmazať</button>
                        <button type="button" className="button ghost" onClick={() => setDeleting(null)}>Nie</button>
                      </div>
                    ) : (
                      <div className="admin-photo-actions">
                        <button type="button" className="chip" disabled={busy || i === 0} onClick={() => move(p, -1)} aria-label="Posunúť vyššie">↑</button>
                        <button type="button" className="chip" disabled={busy || i === list.length - 1} onClick={() => move(p, 1)} aria-label="Posunúť nižšie">↓</button>
                        <button type="button" className="button ghost" disabled={busy} onClick={() => void act(() => api.admin.patchArchive(p.id, { hidden: !p.hidden }))}>{p.hidden ? 'Zobraziť' : 'Skryť'}</button>
                        <button type="button" className="chip" onClick={() => { setDeleting(null); setEditing({ id: p.id, draft: { year: String(p.year), caption: p.caption, credit: p.credit ?? '' }, file: null }); }}>Upraviť</button>
                        <button type="button" className="chip" onClick={() => { setEditing(null); setDeleting(p.id); }}>Zmazať</button>
                      </div>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
