/**
 * /admin, the list of guests: the address of a guest, whether the confirmation has left, and a way to fill the address
 * in or correct it. Saving sends the confirmation there, also when it is the same address again (guestmail.ts of the API).
 */
import { useState, type FormEvent } from 'react';
import type { AdminAttendee } from '@ples/shared';
import { EMAIL_PATTERN, LIMITS } from '@ples/shared/constants';
import { api } from '../lib/api.ts';

const time = (iso: string) => new Date(iso).toLocaleString('sk', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

export function GuestEmail({ guest, onSaved }: { guest: AdminAttendee; onSaved: () => void }) {
  const [draft, setDraft] = useState<string | null>(null); // null: shown, not edited
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const edit = (value: string | null) => { setDraft(value); setError(''); };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const email = (draft ?? '').trim();
    if (!EMAIL_PATTERN.test(email)) { setError('Skontroluj e-mail.'); return; }
    setSaving(true);
    try {
      await api.admin.setAttendeeEmail(guest.id, email);
      edit(null);
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (draft !== null) {
    return (
      <form className="guest-email" onSubmit={save} noValidate>
        <input type="email" value={draft} onChange={e => edit(e.target.value)} aria-label={`E-mail: ${guest.name}`} autoFocus
          autoComplete="off" maxLength={LIMITS.attendeeEmailChars} />
        <button type="submit" className="chip" disabled={saving}>{saving ? 'Ukladám…' : 'Uložiť a poslať'}</button>
        <button type="button" className="chip" onClick={() => edit(null)}>Zrušiť</button>
        {error && <span className="error" role="alert">{error}</span>}
      </form>
    );
  }
  return guest.email ? (
    <span className="guest-email">
      <span>
        {guest.email}
        <small className="muted">{guest.mailedAt ? `odoslané ${time(guest.mailedAt)}` : 'čaká na odoslanie'}</small>
      </span>
      <button type="button" className="chip" onClick={() => edit(guest.email)}>Zmeniť</button>
    </span>
  ) : <button type="button" className="chip" onClick={() => edit('')}>Doplniť e-mail</button>;
}
