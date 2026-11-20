import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = {
  title: 'PJD-Report',
  description:
    'Workspace Finance untuk meninjau data reimburse dan perjalanan dinas dari Supabase serta API bot PT Indotek Buana Karya.',
  robots: { index: false, follow: false },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('indotek-theme');document.documentElement.dataset.theme=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light';}catch(e){}})();`,
          }}
        />
      </head>
      <body>{children}</body>
    </html>
  );
}
