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
  const [confirming, setConfirming] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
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
      notify('Karyawan ditambahkan di database bot. Supabase sedang disinkronkan.');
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
      setConfirming(false);
      notify('Karyawan dihapus dari database bot.');
      onChanged();
    } catch {
      setError('Tidak dapat menghubungi Supabase. Silakan coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  async function updateProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !selected || busy || !canEditProfile) return;
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name') ?? '').trim();
    const position = String(data.get('position') ?? '').trim();
    const role = String(data.get('role') ?? 'staff');
    const golongan = String(data.get('golongan') ?? '').trim();
    if (!name || name.length > 80 || !position || position.length > 80 || !['staff', 'finance', 'direktur'].includes(role)) {
      setError('Nama, jabatan, atau role tidak valid.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { data: result, error: failure } = await supabase.functions.invoke('bot-data-write', {
        body: { operation: 'employee.update', wa_number: selected.whatsapp, name, position, role, golongan },
      });
      if (failure || result?.error) {
        setError(result?.error ? explainUnavailableServer(result.error) : await getFunctionErrorMessage(failure));
        return;
      }
      setSelected({ ...selected, name, position, role, golongan });
      setEditingProfile(false);
      notify('Data karyawan diperbarui di database bot. Supabase sedang disinkronkan.');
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
          <p>Master karyawan bot yang dicerminkan di Supabase.</p>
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
        Database bot menjadi sumber utama. Perubahan disimpan melalui API bot, lalu disinkronkan kembali ke Supabase.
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
                setConfirming(false);
                setEditingProfile(false);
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
        description="Tambahkan identitas ke data master bot. Data Supabase akan diperbarui melalui sinkronisasi."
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
            setConfirming(false);
            setError('');
          }
        }}
        title="Profil karyawan"
        description="Data master bot yang dicerminkan ke Supabase. Nomor WhatsApp menjadi identitas utama."
      >
        {selected && (
          <>
            <dl className="account-profile-details">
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
            </dl>
            {canEditProfile && (editingProfile ? (
              <form className="employee-profile-edit" onSubmit={updateProfile}>
                <label className="form-field">Nama lengkap<input name="name" defaultValue={selected.name} maxLength={80} required /></label>
                <label className="form-field">
                  Jabatan
                  <input name="position" defaultValue={selected.position} maxLength={80} required />
                </label>
                <label className="form-field">Role bot<select name="role" defaultValue={selected.role}><option value="staff">Staff</option><option value="finance">Finance</option><option value="direktur">Direktur</option></select></label>
                <label className="form-field">Golongan<select name="golongan" defaultValue={selected.golongan ?? ''}><option value="">Belum ditentukan</option><option>Staff</option><option>Manager</option><option>Direksi</option></select></label>
                <div className="dialog-actions">
                  <Button type="button" disabled={busy} onClick={() => setEditingProfile(false)}>Batal</Button>
                  <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan perubahan'}</Button>
                </div>
              </form>
            ) : (
              <div className="employee-actions">
                <Button onClick={() => setEditingProfile(true)}>Edit data karyawan</Button>
              </div>
            ))}
            {canDelete && selected.whatsapp !== currentEmployeeWhatsapp && (
              <div className="employee-actions">
                {confirming ? (
                  <>
                    <p>
                      Hapus {selected.name} dari master bot? Penghapusan bersifat permanen.
                      Jika karyawan masih memiliki riwayat pengajuan atau tautan Telegram, API bot akan menolak penghapusan agar data tidak menjadi yatim.
                    </p>
                    <div className="dialog-actions">
                      <Button
                        disabled={busy}
                        onClick={() => setConfirming(false)}
                      >
                        Batal
                      </Button>
                      <Button
                        variant="danger"
                        disabled={busy}
                        onClick={() => void deactivate()}
                      >
                        {busy ? 'Memproses…' : 'Ya, hapus karyawan'}
                      </Button>
                    </div>
                  </>
                ) : (
                  <Button
                    variant="danger"
                    onClick={() => {
                      setError('');
                      setConfirming(true);
                    }}
                  >
                    Hapus dari database bot
                  </Button>
                )}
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
