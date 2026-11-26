import { Workspace } from '@/features/dashboard/workspace';
import type { Section } from '@/types/finance';

export function SectionPage({ section }: { section: Section }) {
  return <Workspace initialSection={section} />;
}
