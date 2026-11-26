import type { Section } from '@/types/finance';

const sections: Section[] = ['overview', 'reimburse', 'pjd', 'reports', 'users', 'audit', 'admin'];

export function sectionPath(section: Section) {
  return `/${section}`;
}

export function sectionFromPath(pathname: string): Section | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/' || path === '/dashboard') return 'overview';
  const section = path.slice(1);
  return sections.includes(section as Section) ? section as Section : null;
}
