'use client';
import Image from 'next/image';
import { useState } from 'react';
import { Expand, ChevronLeft, ChevronRight, ExternalLink, FileText } from 'lucide-react';
import { Modal } from './ui';
import type { EvidenceFile } from '@/types/finance';

export function DemoEvidence({ evidence, title = 'Bukti pengajuan', loading = false, downloadAllowed = true }: { evidence: EvidenceFile[]; title?: string; loading?: boolean; downloadAllowed?: boolean }) {
  const [selected, setSelected] = useState<number | null>(null);
  const previewEvidence = evidence.filter((file) => !file.externalLink || file.previewUrl);
  return (
    <section className="demo-evidence">
      <h4 className="section-label">
        {title} <span className="inline-count">{evidence.length}</span>
      </h4>
      <p className="muted">{downloadAllowed ? 'Tinjau bukti pengajuan. Klik gambar untuk memperbesar atau buka tautan dokumen.' : 'Akses unduh bukti tidak diaktifkan untuk role ini.'}</p>
      <div className="evidence-gallery">
        {downloadAllowed && evidence.map((file) => file.externalLink ? (
          <a
            key={file.url}
            className="evidence-card"
            href={file.url}
            target="_blank"
            rel="noreferrer"
          >
            <span className={`evidence-thumbnail ${file.previewUrl ? '' : 'evidence-link-preview'}`}>
              {file.previewUrl ? (
                <Image src={file.previewUrl} alt={file.name} fill unoptimized sizes="(max-width:767px) 40vw, 170px" />
              ) : <FileText size={32} />}
            </span>
            <span>{file.name}<ExternalLink size={16} aria-hidden="true" /></span>
          </a>
        ) : file.url ? (
          <button
            key={file.url}
            onClick={() => setSelected(previewEvidence.findIndex((item) => item.url === file.url))}
            className="evidence-card"
            aria-label={`Perbesar ${file.name}`}
          >
            <span className="evidence-thumbnail">
              <Image
                src={file.url}
                alt={file.name}
                fill
                unoptimized
                sizes="(max-width:767px) 40vw, 170px"
              />
            </span>
            <span>{file.name}<Expand size={16} aria-hidden="true" /></span>
          </button>
        ) : (
          <div key={`${file.name}-unavailable`} className="evidence-card evidence-card-unavailable">
            <span className="evidence-thumbnail"><FileText size={32} /></span>
            <span>{file.name}</span>
            <small>{file.mirrorError || 'File belum tersedia di Supabase Storage.'}</small>
          </div>
        ))}
      </div>
      {downloadAllowed && evidence.length === 0 && <p className="muted">{loading ? 'Memuat lampiran…' : 'Bukti belum tersedia.'}</p>}
      {evidence.some((file) => file.illustration) && (
        <p className="muted">Salinan ilustrasi struk untuk data dummy.</p>
      )}
      <Modal
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        title={selected !== null ? previewEvidence[selected].name : 'Bukti pengajuan'}
        description="Periksa tanggal, rincian item, dan total pada bukti sebelum memutuskan pengajuan."
      >
        {selected !== null && (
          <>
            <div className="evidence-review-controls">
              <button
                className="button button-secondary"
                onClick={() =>
                  setSelected(
                    (selected + previewEvidence.length - 1) % previewEvidence.length,
                  )
                }
                aria-label="Bukti sebelumnya"
              >
                <ChevronLeft size={18} />
              </button>
              <span>
                Bukti {selected + 1} dari {previewEvidence.length}
              </span>
              <button
                className="button button-secondary"
                onClick={() => setSelected((selected + 1) % previewEvidence.length)}
                aria-label="Bukti berikutnya"
              >
                <ChevronRight size={18} />
              </button>
            </div>
            <div className="evidence-full">
              <Image
                src={previewEvidence[selected].url}
                alt={previewEvidence[selected].name}
                width={420}
                height={740}
                unoptimized
                style={{ width: '100%', height: 'auto', objectFit: 'contain' }}
              />
            </div>
          </>
        )}
      </Modal>
    </section>
  );
}
