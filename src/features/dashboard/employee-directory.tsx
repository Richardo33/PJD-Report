'use client';

import { useState, type FormEvent } from 'react';
import { UsersRound } from 'lucide-react';
import { Button, EmptyState, Modal } from '@/components/ui';
import { supabase } from '@/lib/supabase/client';
import { explainUnavailableServer, getFunctionErrorMessage } from '@/lib/supabase/function-error';
import type { Employee } from '@/types/finance';

export function EmployeeDirectory({
  employees,
  canManage,
  canDelete,
  canEditProfile,
  currentEmployeeWhatsapp,
  onChanged,
  notify,
}: {
  employees: Employee[];
  canManage: boolean;
  canDelete: boolean;
  canEditProfile: boolean;
  currentEmployeeWhatsapp: string;
  onChanged: () => void;
  notify: (message: string) => void;
}) {
  const [addOpen, setAddOpen] = useState(false);
  const [selected, setSelected] = useState<Employee | null>(null);
  const [profileMode, setProfileMode] = useState<'view' | 'edit' | 'delete'>('view');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function register(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || busy || !canManage) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name') ?? '').trim();
    const position = String(data.get('position') ?? '').trim();
    const role = String(data.get('role') ?? 'staff');
    const golongan = String(data.get('golongan') ?? '').trim();
    let whatsapp = String(data.get('whatsapp') ?? '').replace(/[\s()-]/g, '');
    if (whatsapp.startsWith('+')) whatsapp = whatsapp.slice(1);
    if (whatsapp.startsWith('0')) whatsapp = '62' + whatsapp.slice(1);
    if (!name || !position || !/^[1-9]\d{7,14}$/.test(whatsapp)) {
      setError(
        'Isi nama, jabatan, dan nomor WhatsApp internasional yang valid.',
      );
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data: result, error: failure } = await supabase.functions.invoke('bot-data-write', {
        body: { operation: 'employee.create', name, position, wa_number: whatsapp, role, golongan },
      });
      if (failure || result?.error) {
        setError(result?.error ? explainUnavailableServer(result.error) : await getFunctionErrorMessage(failure));
        return;
      }
      setAddOpen(false);
      notify('Karyawan berhasil ditambahkan.');
      onChanged();
    } catch {
      setError('Tidak dapat menghubungi Supabase. Silakan coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  async function deactivate() {
    if (
      !supabase ||
      !selected ||
      busy ||
      profileMode !== 'delete' ||
      !canDelete ||
      selected.whatsapp === currentEmployeeWhatsapp
    )
      return;
    setBusy(true);
    setError('');
    try {
      const { data: result, error: failure } = await supabase.functions.invoke('bot-data-write', {
        body: { operation: 'employee.delete', wa_number: selected.whatsapp },
      });
      if (failure || result?.error) {
        setError(result?.error ? explainUnavailableServer(result.error) : await getFunctionErrorMessage(failure));
        return;
      }
      setSelected(null);
      setProfileMode('view');
      const purged = result?.data?.purged;
      const draftsWerePurged = purged && typeof purged === 'object'
        && Object.values(purged).some((count) => typeof count === 'number' && count > 0);
      notify(result?.data?.source === 'supabase'
        ? 'Karyawan berhasil dinonaktifkan. Riwayat tetap tersimpan.'
        : draftsWerePurged
        ? 'Karyawan dan draf yang belum diajukan berhasil dihapus.'
        : 'Karyawan berhasil dihapus.');
      onChanged();
    } catch {
      setError('Tidak dapat menghubungi Supabase. Silakan coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  async function updateProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !selected || busy || profileMode !== 'edit' || !canEditProfile) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name') ?? '').trim();
    const position = String(data.get('position') ?? '').trim();
    const role = String(data.get('role') ?? 'staff');
    const golongan = String(data.get('golongan') ?? '').trim();
    let whatsapp = String(data.get('whatsapp') ?? '').replace(/[\s()+-]/g, '');
    if (whatsapp.startsWith('0')) whatsapp = `62${whatsapp.slice(1)}`;
    if (whatsapp.startsWith('+')) whatsapp = whatsapp.slice(1);
    if (!name || name.length > 80 || !position || position.length > 80 || !['staff', 'finance', 'direktur'].includes(role)) {
      setError('Nama, jabatan, atau role tidak valid.');
      return;
    }
    if (!/^[1-9]\d{7,14}$/.test(whatsapp)) {
      setError('Nomor WhatsApp tidak valid. Gunakan format 08, 62, atau +62.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data: result, error: failure } = await supabase.functions.invoke('bot-data-write', {
        body: { operation: 'employee.update', wa_number: selected.whatsapp, new_wa_number: whatsapp, name, position, role, golongan },
      });
      if (failure || result?.error) {
        setError(result?.error ? explainUnavailableServer(result.error) : await getFunctionErrorMessage(failure));
        return;
      }
      setSelected({ ...selected, name, position, role, golongan, whatsapp });
      setProfileMode('view');
      notify(whatsapp === selected.whatsapp
        ? 'Perubahan karyawan berhasil disimpan.'
        : 'Data karyawan berhasil diperbarui. Riwayat tetap terhubung ke nomor baru.');
      onChanged();
    } catch {
      setError('Tidak dapat menghubungi Supabase. Silakan coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <h2>
            Data karyawan{' '}
            <span className="inline-count">{employees.length}</span>
          </h2>
          <p>Kelola informasi karyawan untuk perjalanan dinas dan reimburse.</p>
        </div>
        <Button
          variant="primary"
          disabled={!canManage}
          onClick={() => {
            setError('');
            setAddOpen(true);
          }}
        >
          <UsersRound size={16} /> Tambah karyawan
        </Button>
      </div>
      <div className="employee-sync-note">
        Pastikan informasi kontak dan peran karyawan selalu diperbarui.
      </div>
      {employees.length === 0 && (
        <EmptyState
          title="Data karyawan belum tersedia"
          description="Belum ada karyawan aktif yang dapat diakses."
        />
      )}
      <div className="directory">
        {employees.map((employee) => (
          <article key={employee.id}>
            <button
              className="employee-card"
              onClick={() => {
                setError('');
                setProfileMode('view');
                setSelected(employee);
              }}
              aria-label={`Lihat profil ${employee.name}`}
            >
              <span className="avatar avatar-1">
                {employee.name
                  .split(' ')
                  .map((n) => n[0])
                  .slice(0, 2)
                  .join('')}
              </span>
              <span className="employee-name">{employee.name}</span>
              <span className="employee-department">{employee.position}{employee.department && employee.department !== 'Belum tersedia' ? ` · ${employee.department}` : ''}</span>
              <span className="user-whatsapp">
                WA: {employee.whatsapp || 'Belum ditambahkan'}
              </span>
              <span className="subtle-chip">
                {employee.golongan || (employee.role === 'staff' ? 'Karyawan pengaju' : employee.role)}
              </span>
            </button>
          </article>
        ))}
      </div>
      <Modal
        open={addOpen}
        onOpenChange={(open) => {
          if (!busy) {
            setAddOpen(open);
            setError('');
          }
        }}
        title="Tambah karyawan"
        description="Tambahkan informasi karyawan untuk digunakan pada perjalanan dinas dan reimburse."
      >
        <form onSubmit={register}>
          <label className="form-field">
            Nama lengkap
            <input name="name" required maxLength={80} />
          </label>
          <label className="form-field">
            Jabatan
            <input name="position" required maxLength={80} />
          </label>
          <label className="form-field">Role bot<select name="role" defaultValue="staff"><option value="staff">Staff</option><option value="finance">Finance</option><option value="direktur">Direktur</option></select></label>
          <label className="form-field">Golongan<select name="golongan" defaultValue=""><option value="">Belum ditentukan</option><option>Staff</option><option>Manager</option><option>Direksi</option></select></label>
          <label className="form-field">
            Nomor WhatsApp
            <input
              name="whatsapp"
              required
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={24}
              placeholder="Contoh: 081234567890"
            />
          </label>
          <p className="muted">Nomor WhatsApp menjadi identitas utama di bot. Format 08, 62, atau +62 dapat digunakan.</p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <Button
              type="button"
              disabled={busy}
              onClick={() => setAddOpen(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? 'Menyimpan…' : 'Simpan karyawan'}
            </Button>
          </div>
        </form>
      </Modal>
      <Modal
        open={!!selected}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setSelected(null);
            setProfileMode('view');
            setError('');
          }
        }}
        title="Profil karyawan"
        description="Informasi kontak dan peran karyawan."
      >
        {selected && (
          <>
            {profileMode === 'view' && <dl className="account-profile-details">
              <div>
                <dt>Nama</dt>
                <dd>{selected.name}</dd>
              </div>
              <div>
                <dt>Jabatan</dt>
                <dd>{selected.position || 'Belum diatur'}</dd>
              </div>
              <div>
                <dt>Departemen</dt>
                <dd>{selected.department || 'Belum diatur'}</dd>
              </div>
              <div>
                <dt>WhatsApp</dt>
                <dd>{selected.whatsapp}</dd>
              </div>
              <div>
                <dt>Peran</dt>
                <dd>{selected.role}</dd>
              </div>
            </dl>}
            {canEditProfile && profileMode === 'edit' && (
              <form className="employee-profile-edit" onSubmit={updateProfile}>
                <label className="form-field">Nama lengkap<input name="name" defaultValue={selected.name} maxLength={80} required /></label>
                <label className="form-field">
                  Jabatan
                  <input name="position" defaultValue={selected.position} maxLength={80} required />
                </label>
                <label className="form-field">Nomor WhatsApp<input name="whatsapp" type="tel" inputMode="tel" autoComplete="tel" defaultValue={selected.whatsapp} maxLength={24} required /></label>
                <label className="form-field">{selected.source === 'supabase' ? 'Role karyawan' : 'Role bot'}<select name="role" defaultValue={selected.role}><option value="staff">Staff</option><option value="finance">Finance</option><option value="direktur">Direktur</option></select></label>
                {selected.source !== 'supabase' && <label className="form-field">Golongan<select name="golongan" defaultValue={selected.golongan ?? ''}><option value="">Belum ditentukan</option><option>Staff</option><option>Manager</option><option>Direksi</option></select></label>}
                <p className="muted">{selected.source === 'supabase'
                  ? 'Nomor WhatsApp baru tidak boleh digunakan karyawan atau pendaftar lain.'
                  : 'Riwayat perjalanan, reimburse, dan tautan Telegram akan tetap terhubung setelah nomor diperbarui.'}</p>
                <div className="dialog-actions">
                  <Button type="button" disabled={busy} onClick={() => { setProfileMode('view'); setError(''); }}>Batal</Button>
                  <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan perubahan'}</Button>
                </div>
              </form>
            )}
            {profileMode === 'view' && (canEditProfile || (canDelete && selected.whatsapp !== currentEmployeeWhatsapp)) && (
              <div className="employee-profile-actions">
                {canEditProfile && <Button disabled={busy} onClick={() => { setError(''); setProfileMode('edit'); }}>Edit data karyawan</Button>}
                {canDelete && selected.whatsapp !== currentEmployeeWhatsapp && <Button variant="danger" disabled={busy} onClick={() => { setError(''); setProfileMode('delete'); }}>{selected.source === 'supabase' ? 'Nonaktifkan karyawan' : 'Hapus karyawan'}</Button>}
              </div>
            )}
            {profileMode === 'delete' && canDelete && selected.whatsapp !== currentEmployeeWhatsapp && (
              <div className="employee-delete-confirm">
                <p>
                  {selected.source === 'supabase'
                    ? <>Nonaktifkan {selected.name}? Karyawan tidak akan muncul lagi dalam daftar aktif.</>
                    : <>Hapus {selected.name}? Riwayat PJD/reimburse yang sudah diajukan tetap tersimpan. Draf yang belum diajukan akan ikut dihapus.</>}
                </p>
                <div className="dialog-actions">
                  <Button disabled={busy} onClick={() => { setProfileMode('view'); setError(''); }}>Batal</Button>
                  <Button variant="danger" disabled={busy} onClick={() => void deactivate()}>
                    {busy ? 'Memproses…' : selected.source === 'supabase' ? 'Ya, nonaktifkan' : 'Ya, hapus'}
                  </Button>
                </div>
              </div>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
          </>
        )}
      </Modal>
    </section>
  );
}
