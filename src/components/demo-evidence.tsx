'use client';
import Image from 'next/image';
import { useState } from 'react';
import { Expand, ChevronLeft, ChevronRight, ExternalLink, FileText } from 'lucide-react';
import { Modal } from './ui';
import type { EvidenceFile } from '@/types/finance';

export function DemoEvidence({ evidence }: { evidence: EvidenceFile[] }) {
  const [selected, setSelected] = useState<number | null>(null);
  const previewEvidence = evidence.filter((file) => !file.externalLink);
  return (
    <section className="demo-evidence">
      <h4 className="section-label">
        Bukti pengajuan <span className="inline-count">{evidence.length}</span>
      </h4>
      <p className="muted">
        Tinjau bukti pengajuan. Klik gambar untuk memperbesar atau buka tautan dokumen.
      </p>
      <div className="evidence-gallery">
        {evidence.map((file) => file.externalLink ? (
          <a
            key={file.url}
            className="evidence-card"
            href={file.url}
            target="_blank"
            rel="noreferrer"
          >
            <span className="evidence-thumbnail evidence-link-preview"><FileText size={32} /></span>
            <span>{file.name}<ExternalLink size={16} aria-hidden="true" /></span>
          </a>
        ) : (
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
        ))}
      </div>
      {evidence.length === 0 && <p className="muted">Bukti belum tersedia.</p>}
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
