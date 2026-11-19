'use client';

import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { LogOut, Settings, UserRound } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Modal } from '@/components/ui';
import { ThemeToggle } from '@/components/theme-toggle';
import { supabase } from '@/lib/supabase/client';
import type { UserProfile } from '@/types/finance';

export function AccountMenu({
  user,
  children,
  onError,
}: {
  user: UserProfile | null;
  children: ReactNode;
  onError: (message: string) => void;
}) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  async function signOut() {
    if (!supabase) {
      onError('Koneksi Supabase tidak tersedia.');
      return;
    }
    try {
      const { error } = await supabase.auth.signOut();
      if (error) onError('Tidak dapat keluar. Silakan coba lagi.');
    } catch {
      onError('Tidak dapat keluar. Silakan coba lagi.');
    }
  }
  return (
    <>
      <Dropdown.Root>
        <Dropdown.Trigger asChild>{children}</Dropdown.Trigger>
        <Dropdown.Portal>
          <Dropdown.Content
            className="account-menu"
            align="end"
            sideOffset={8}
            collisionPadding={12}
          >
            <div className="account-menu-heading">
              <strong>{user?.name ?? 'Pengguna belum tersedia'}</strong>
              <small>{user?.role ?? 'Profil belum tersedia'}</small>
            </div>
            <Dropdown.Separator className="account-menu-separator" />
            <Dropdown.Item
              className="account-menu-item"
              onSelect={() => setProfileOpen(true)}
            >
              <UserRound size={17} /> Profil
            </Dropdown.Item>
            <Dropdown.Item
              className="account-menu-item"
              onSelect={() => setSettingsOpen(true)}
            >
              <Settings size={17} /> Pengaturan
            </Dropdown.Item>
            <Dropdown.Separator className="account-menu-separator" />
            <Dropdown.Item
              className="account-menu-item account-menu-logout"
              onSelect={() => void signOut()}
            >
              <LogOut size={17} /> Keluar
            </Dropdown.Item>
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>
      <Modal
        open={profileOpen}
        onOpenChange={setProfileOpen}
        title="Profil"
        description="Informasi akun dan data karyawan yang sedang masuk."
      >
        <dl className="account-profile-details">
          <div>
            <dt>Nama</dt>
            <dd>{user?.name ?? 'Belum tersedia'}</dd>
          </div>
          <div>
            <dt>Email</dt>
            <dd>{user?.email ?? 'Belum tersedia'}</dd>
          </div>
          <div>
            <dt>Jabatan</dt>
            <dd>{user?.position ?? 'Belum tersedia'}</dd>
          </div>
          <div>
            <dt>Departemen</dt>
            <dd>{user?.department ?? 'Belum tersedia'}</dd>
          </div>
          <div>
            <dt>Peran</dt>
            <dd>{user?.role ?? 'Belum tersedia'}</dd>
          </div>
          <div>
            <dt>Nomor WhatsApp</dt>
            <dd>{user?.whatsapp ?? 'Belum tersedia'}</dd>
          </div>
        </dl>
      </Modal>
      <Modal
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        title="Pengaturan"
        description="Atur tampilan dashboard pada perangkat ini."
      >
        <div className="account-setting">
          <div>
            <strong>Tema tampilan</strong>
            <p className="muted">Beralih antara tema terang dan gelap.</p>
          </div>
          <ThemeToggle />
        </div>
      </Modal>
    </>
  );
}
