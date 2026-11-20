'use client';

import { useState, type FormEvent } from 'react';
import { UsersRound } from 'lucide-react';
import { Button, EmptyState, Modal } from '@/components/ui';
import { supabase } from '@/lib/supabase/client';
import type { Employee } from '@/types/finance';

export function EmployeeDirectory({
  employees,
  canManage,
  canDelete,
  canEditProfile,
  currentEmployeeId,
  onChanged,
  notify,
}: {
  employees: Employee[];
  canManage: boolean;
  canDelete: boolean;
  canEditProfile: boolean;
  currentEmployeeId: string | null;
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
    const department = String(data.get('department') ?? '').trim();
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
      const { error: failure } = await supabase.rpc('register_employee', {
        p_name: name,
        p_position: position,
        p_wa_number: whatsapp,
        p_department: department || null,
      });
      if (failure) {
        setError(
          failure.code === '23505'
            ? 'Nomor WhatsApp sudah terdaftar, termasuk karyawan nonaktif.'
            : 'Karyawan belum dapat ditambahkan. Periksa akses Super Admin dan migration database.',
        );
        return;
      }
      setAddOpen(false);
      notify('Karyawan disimpan di master Supabase. Data bot tidak berubah karena API v1 hanya menyediakan baca.');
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
      selected.source === 'bot' ||
      selected.id === currentEmployeeId
    )
      return;
    setBusy(true);
    setError('');
    try {
      const { error: failure } = await supabase.rpc('deactivate_employee', {
        p_employee_id: selected.id,
      });
      if (failure) {
        setError(
          'Karyawan belum dapat dinonaktifkan. Periksa akses Super Admin dan migration database.',
        );
        return;
      }
      setSelected(null);
      setConfirming(false);
      notify('Karyawan dinonaktifkan di master Supabase. Akses di bot tidak berubah karena API v1 hanya menyediakan baca.');
      onChanged();
    } catch {
      setError('Tidak dapat menghubungi Supabase. Silakan coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  async function updateProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !selected || busy || !canEditProfile || selected.source === 'bot') return;
    const data = new FormData(event.currentTarget);
    const position = String(data.get('position') ?? '').trim();
    const department = String(data.get('department') ?? '').trim();
    if (position.length > 80 || department.length > 80) {
      setError('Jabatan dan departemen maksimal 80 karakter.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const { error: failure } = await supabase.rpc('update_employee_profile_details', {
        p_employee_id: selected.id,
        p_position: position,
        p_department: department || null,
      });
      if (failure) {
        setError('Data jabatan dan departemen belum dapat disimpan. Pastikan migration terbaru sudah dijalankan.');
        return;
      }
      setSelected({ ...selected, position, department });
      setEditingProfile(false);
      notify('Jabatan dan departemen karyawan berhasil diperbarui.');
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
        Daftar user bot dicerminkan saat Sinkronkan bot dijalankan dari tab Perjalanan dinas atau Reimburse. API bot v1 hanya menyediakan baca.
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
              <span className="employee-department">{employee.department}</span>
              <span className="user-whatsapp">
                WA: {employee.whatsapp || 'Belum ditambahkan'}
              </span>
              <span className="subtle-chip">
                {employee.source === 'bot' ? 'Data bot' : employee.role === 'staff' ? 'Karyawan pengaju' : employee.role}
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
        description="Tambahkan karyawan ke master Supabase. Perubahan tidak dikirim kembali ke bot karena API v1 hanya menyediakan baca."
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
          <label className="form-field">
            Departemen (opsional)
            <input name="department" maxLength={80} />
          </label>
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
          <p className="muted">
            Karyawan bot: staff. Gunakan nomor aktif; format 08, 62, atau +62
            dapat digunakan.
          </p>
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
        description={selected?.source === 'bot' ? 'Data user dari mirror API bot. API v1 belum menerima perubahan data.' : 'Data master karyawan yang tersimpan di Supabase.'}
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
            {canEditProfile && selected.source !== 'bot' && (editingProfile ? (
              <form className="employee-profile-edit" onSubmit={updateProfile}>
                <label className="form-field">
                  Jabatan
                  <input name="position" defaultValue={selected.position} maxLength={80} />
                </label>
                <label className="form-field">
                  Departemen
                  <input name="department" defaultValue={selected.department} maxLength={80} />
                </label>
                <div className="dialog-actions">
                  <Button type="button" disabled={busy} onClick={() => setEditingProfile(false)}>Batal</Button>
                  <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan perubahan'}</Button>
                </div>
              </form>
            ) : (
              <div className="employee-actions">
                <Button onClick={() => setEditingProfile(true)}>Edit jabatan & departemen</Button>
              </div>
            ))}
            {canDelete && selected.source !== 'bot' && selected.id !== currentEmployeeId && (
              <div className="employee-actions">
                {confirming ? (
                  <>
                    <p>
                      Nonaktifkan {selected.name}? Riwayat tetap tersimpan.
                      Akses bot tidak berubah karena API v1 hanya menyediakan baca.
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
                        {busy ? 'Memproses…' : 'Ya, nonaktifkan'}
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
                    Hapus dari daftar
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
