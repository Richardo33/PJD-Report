-- Development saja: ganti UUID dengan ID pengguna di Supabase Authentication > Users.
-- Akun harus dibuat secara manual dahulu. Pastikan UUID benar sebelum menjalankan.
-- Pemberian akses finance adalah tindakan administratif dan tidak dilakukan seeder otomatis.
insert into public.profiles (auth_user_id, employee_id, active)
values ('00000000-0000-0000-0000-000000000000', 'dd000000-0000-4000-8000-000000000007', true);
