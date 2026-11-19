import type { Metadata } from 'next';
import { Workspace } from '@/features/dashboard/workspace';
export const metadata: Metadata = { title: 'Masuk' };
export default function Page() {
  return <Workspace />;
}
