import React from 'react';
import {
  buildSamplePlaceholderData,
  computeAutoFittedFontSize,
  getPageDimensionsMm,
  interpolateTemplateText,
  mmToPx,
  SAMPLE_WATERMARK_TEXT,
} from '@/utils/certificateDesignerEngine';
import type { CertificateTemplateElement, CertificateTemplateRecord } from '@/types/domain';

interface CertificateTemplateCanvasProps {
  template: CertificateTemplateRecord;
  scale: number;
  sampleMode?: 'short' | 'long';
  selectedIds?: string[];
  showGrid?: boolean;
  showRulers?: boolean;
  showSafeMargins?: boolean;
  showSampleWatermark?: boolean;
  interactive?: boolean;
  printPreview?: boolean;
  guides?: { xMm?: number | null; yMm?: number | null };
  marqueeRect?: { x1: number; y1: number; x2: number; y2: number } | null;
  onSelectElement?: (id: string, shiftKey: boolean) => void;
  onStartDrag?: (e: React.PointerEvent, el: CertificateTemplateElement) => void;
  onStartResize?: (e: React.PointerEvent, el: CertificateTemplateElement) => void;
  onStartRotate?: (e: React.PointerEvent, el: CertificateTemplateElement) => void;
  onDoubleClickElement?: (el: CertificateTemplateElement) => void;
  onCanvasBackgroundClick?: () => void;
  onCanvasPointerDown?: (e: React.PointerEvent) => void;
}

export const CertificateTemplateCanvas: React.FC<CertificateTemplateCanvasProps> = ({
  template,
  scale,
  sampleMode = 'short',
  selectedIds = [],
  showGrid = false,
  showRulers = false,
  showSafeMargins = false,
  showSampleWatermark = false,
  interactive = false,
  printPreview = false,
  guides,
  marqueeRect,
  onSelectElement,
  onStartDrag,
  onStartResize,
  onStartRotate,
  onDoubleClickElement,
  onCanvasBackgroundClick,
  onCanvasPointerDown,
}) => {
  const { widthMm, heightMm } = getPageDimensionsMm(template.layout);
  const pageW = mmToPx(widthMm, scale);
  const pageH = mmToPx(heightMm, scale);
  const safeMarginMm = template.layout.safeMarginMm ?? template.layout.marginMm ?? 12;
  const gridMm = template.layout.gridSizeMm ?? 4;
  const values = React.useMemo(() => buildSamplePlaceholderData(sampleMode), [sampleMode]);

  const ordered = React.useMemo(
    () =>
      template.elements
        .map((el, idx) => ({ el, idx }))
        .filter(({ el }) => !el.hidden)
        .sort((a, b) => (a.el.zIndex ?? a.idx) - (b.el.zIndex ?? b.idx)),
    [template.elements],
  );

  const fontCss = (fam?: 'helvetica' | 'times' | 'courier') => {
    const f = fam || template.layout.fontFamily;
    if (f === 'times') return 'Georgia, "Times New Roman", serif';
    if (f === 'courier') return '"Courier New", monospace';
    return 'Inter, Helvetica, Arial, sans-serif';
  };

  return (
    <div
      className={`relative select-none overflow-hidden ${printPreview ? '' : 'shadow-lg'}`}
      style={{
        width: `${pageW}px`,
        height: `${pageH}px`,
        backgroundColor: template.layout.backgroundColorHex || '#FFFFFF',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && onCanvasBackgroundClick) {
          onCanvasBackgroundClick();
        }
      }}
      onPointerDown={(e) => {
        if (interactive && e.target === e.currentTarget && onCanvasPointerDown) {
          onCanvasPointerDown(e);
        }
      }}
    >
      {/* Imported Background Image (Canva/Photoshop flattened background) */}
      {template.layout.backgroundImageDataUrl && (
        <img
          src={template.layout.backgroundImageDataUrl}
          alt="Imported certificate background"
          draggable={false}
          className="pointer-events-none absolute max-w-none"
          style={{
            left: `${mmToPx(template.layout.backgroundImageXMm ?? 0, scale)}px`,
            top: `${mmToPx(template.layout.backgroundImageYMm ?? 0, scale)}px`,
            width: `${pageW * (template.layout.backgroundImageScale ?? 1)}px`,
            height: `${pageH * (template.layout.backgroundImageScale ?? 1)}px`,
            opacity: template.layout.backgroundImageOpacity ?? 1,
            objectFit:
              template.layout.backgroundImageFit === 'contain'
                ? 'contain'
                : template.layout.backgroundImageFit === 'stretch'
                  ? 'fill'
                  : template.layout.backgroundImageFit === 'original'
                    ? 'none'
                    : 'cover',
          }}
        />
      )}

      {/* Optional Rulers */}
      {showRulers && !printPreview && (
        <>
          <div className="pointer-events-none absolute inset-x-0 top-0 h-4 border-b border-slate-300 bg-white/85 font-mono text-[8px] text-slate-500">
            {Array.from({ length: Math.floor(widthMm / 20) }).map((_, i) => (
              <span key={i} className="absolute top-0.5" style={{ left: `${mmToPx(i * 20, scale)}px` }}>
                {i * 20}
              </span>
            ))}
          </div>
          <div className="pointer-events-none absolute inset-y-0 left-0 w-4 border-r border-slate-300 bg-white/85 font-mono text-[7px] text-slate-500">
            {Array.from({ length: Math.floor(heightMm / 20) }).map((_, i) => (
              <span key={i} className="absolute left-0.5" style={{ top: `${mmToPx(i * 20, scale)}px` }}>
                {i * 20}
              </span>
            ))}
          </div>
        </>
      )}

      {/* Optional Grid Overlay */}
      {showGrid && !printPreview && gridMm > 0 && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(15,41,66,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,41,66,0.08) 1px, transparent 1px)',
            backgroundSize: `${mmToPx(gridMm, scale)}px ${mmToPx(gridMm, scale)}px`,
          }}
        />
      )}

      {/* Safe Printing Margins */}
      {showSafeMargins && (
        <div
          className="pointer-events-none absolute border border-dashed border-sky-500/60"
          style={{
            left: `${mmToPx(safeMarginMm, scale)}px`,
            top: `${mmToPx(safeMarginMm, scale)}px`,
            right: `${mmToPx(safeMarginMm, scale)}px`,
            bottom: `${mmToPx(safeMarginMm, scale)}px`,
          }}
        />
      )}

      {/* Center / Edge Snap Guides */}
      {guides?.xMm !== undefined && guides.xMm !== null && (
        <div
          className="pointer-events-none absolute top-0 bottom-0 w-px bg-rose-500/80"
          style={{ left: `${mmToPx(guides.xMm, scale)}px` }}
        />
      )}
      {guides?.yMm !== undefined && guides.yMm !== null && (
        <div
          className="pointer-events-none absolute left-0 right-0 h-px bg-rose-500/80"
          style={{ top: `${mmToPx(guides.yMm, scale)}px` }}
        />
      )}

      {/* Declarative Elements */}
      {ordered.map(({ el }) => {
        const isSelected = selectedIds.includes(el.id);
        const hMm = el.heightMm ?? 12;
        const left = mmToPx(el.xMm, scale);
        const top = mmToPx(el.yMm, scale);
        const width = mmToPx(el.widthMm, scale);
        const height = mmToPx(hMm, scale);

        const commonStyle: React.CSSProperties = {
          left: `${left}px`,
          top: `${top}px`,
          width: `${width}px`,
          height: `${height}px`,
          opacity: el.opacity ?? 1,
          transform: el.rotationDeg ? `rotate(${el.rotationDeg}deg)` : undefined,
          cursor: interactive ? (el.locked ? 'not-allowed' : 'move') : 'default',
        };

        const renderBody = () => {
          if (el.type === 'rect') {
            return (
              <div
                className="h-full w-full"
                style={{
                  backgroundColor: el.backgroundColorHex || 'transparent',
                  border: el.borderColorHex
                    ? `${Math.max(1, mmToPx(el.borderWidthMm || 0.4, scale))}px solid ${el.borderColorHex}`
                    : undefined,
                  borderRadius: el.borderRadiusMm ? `${mmToPx(el.borderRadiusMm, scale)}px` : undefined,
                }}
              />
            );
          }

          if (el.type === 'border_frame') {
            const inset = mmToPx(2.5, scale);
            return (
              <div
                className="relative h-full w-full"
                style={{
                  border: `${Math.max(1, mmToPx(el.borderWidthMm || 1.2, scale))}px solid ${el.borderColorHex || template.layout.primaryColorHex}`,
                }}
              >
                <div
                  className="absolute"
                  style={{
                    inset: `${inset}px`,
                    border: `${Math.max(1, mmToPx(0.45, scale))}px solid ${el.colorHex || template.layout.accentColorHex}`,
                  }}
                />
              </div>
            );
          }

          if (el.type === 'divider') {
            return (
              <div className="flex h-full w-full items-center">
                <div
                  className="w-full"
                  style={{
                    height: `${Math.max(1, mmToPx(el.heightMm || 0.7, scale))}px`,
                    backgroundColor: el.colorHex || template.layout.accentColorHex,
                  }}
                />
              </div>
            );
          }

          if (el.type === 'image') {
            return el.imageDataUrl ? (
              <img
                src={el.imageDataUrl}
                alt={el.label || 'Certificate image'}
                draggable={false}
                className="h-full w-full"
                style={{ objectFit: el.imageFit || 'contain' }}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center border border-dashed border-slate-400 bg-slate-100/60 text-[10px] text-slate-500">
                Image Placeholder
              </div>
            );
          }

          if (el.type === 'badge') {
            const txt = interpolateTemplateText(el.text || '', values);
            return (
              <div
                className="flex h-full w-full items-center justify-center overflow-hidden px-1 text-center"
                style={{
                  backgroundColor: el.backgroundColorHex || template.layout.primaryColorHex,
                  color: el.colorHex || '#FFFFFF',
                  borderRadius: `${mmToPx(el.borderRadiusMm ?? 2, scale)}px`,
                  fontFamily: fontCss(el.fontFamily),
                  fontSize: `${(el.fontSize || 8) * scale * 1.333}px`,
                  fontWeight: el.fontWeight === 'bold' ? 700 : 400,
                }}
              >
                {txt}
              </div>
            );
          }

          if (el.type === 'qr_box') {
            return (
              <div
                className="flex h-full w-full flex-col items-center justify-center border border-slate-700 bg-white/95"
                style={{ borderWidth: `${Math.max(1, scale)}px` }}
              >
                <div className="grid grid-cols-3 gap-0.5 p-1" style={{ width: '65%', height: '65%' }}>
                  {[1, 0, 1, 0, 1, 1, 1, 0, 1].map((v, idx) => (
                    <div key={idx} className={v ? 'bg-navy-900' : 'bg-transparent'} />
                  ))}
                </div>
                <span style={{ fontSize: `${Math.max(5, 5.5 * scale * 1.2)}px`, color: '#475569' }}>
                  QR
                </span>
              </div>
            );
          }

          if (el.type === 'signatory_block') {
            const slot: {
              label: string;
              officerName?: string;
              defaultDesignation: string;
              department?: string;
              fontSize?: number;
              lineWidthMm?: number;
            } = template.signatorySlots.find((s) => s.slotId === el.signatorySlotId) || {
              label: el.label || 'Authorized Officer',
              officerName: el.label || 'Authorized Officer',
              defaultDesignation: 'SAMPRITI Journal Society',
              fontSize: 11.5,
              lineWidthMm: 0.45,
            };
            const namePt = slot.fontSize || 11.5;
            return (
              <div
                className="flex h-full w-full flex-col justify-end"
                style={{
                  textAlign: el.align || 'center',
                  fontFamily: fontCss(template.layout.fontFamily),
                  color: el.colorHex || template.layout.primaryColorHex,
                }}
              >
                <div
                  className="mb-1 w-full"
                  style={{ borderTop: `${Math.max(1, (slot.lineWidthMm || 0.45) * mmToPx(1, scale))}px solid ${el.colorHex || template.layout.primaryColorHex}` }}
                />
                <div style={{ fontSize: `${namePt * scale * 1.25}px`, fontWeight: 700, lineHeight: 1.15 }}>
                  {slot.officerName || slot.label}
                </div>
                <div style={{ fontSize: `${Math.max(8.5, namePt - 2) * scale * 1.25}px`, color: '#475569', lineHeight: 1.15 }}>
                  {slot.defaultDesignation}
                </div>
                {slot.department && (
                  <div style={{ fontSize: `${8 * scale * 1.25}px`, color: '#64748B', lineHeight: 1.15 }}>
                    {slot.department}
                  </div>
                )}
              </div>
            );
          }

          const rawText = interpolateTemplateText(el.text || '', values);
          const basePt = el.maxFontSize || el.fontSize || (el.type === 'heading' ? 28 : 13);
          const effectivePt = el.autoFit
            ? computeAutoFittedFontSize({
                text: rawText,
                widthMm: el.widthMm,
                heightMm: hMm,
                baseFontSize: basePt,
                lineHeight: el.lineHeight || 1.25,
                minFontSize: el.minFontSize || 8,
              })
            : basePt;

          return (
            <div
              className="flex h-full w-full overflow-hidden whitespace-pre-wrap break-words"
              style={{
                flexDirection: 'column',
                justifyContent:
                  el.verticalAlign === 'middle'
                    ? 'center'
                    : el.verticalAlign === 'bottom'
                      ? 'flex-end'
                      : 'flex-start',
                fontFamily: fontCss(el.fontFamily),
                fontSize: `${effectivePt * scale * 1.333}px`,
                fontWeight: el.fontWeight === 'bold' ? 700 : 400,
                fontStyle: el.fontStyle === 'italic' ? 'italic' : 'normal',
                textDecoration: el.textDecoration === 'underline' ? 'underline' : 'none',
                textTransform: el.textTransform || 'none',
                lineHeight: el.lineHeight || 1.25,
                letterSpacing: el.letterSpacing ? `${el.letterSpacing * scale}px` : undefined,
                textAlign: el.align || 'left',
                color: el.colorHex || template.layout.primaryColorHex,
              }}
            >
              {rawText}
            </div>
          );
        };

        return (
          <div
            key={el.id}
            data-element-id={el.id}
            className={`absolute ${interactive && isSelected ? 'z-40 ring-2 ring-sky-500' : ''}`}
            style={commonStyle}
            onClick={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              // Unlocked elements are already selected on pointerDown; avoid double-toggling Shift+Click.
              if (el.locked) onSelectElement?.(el.id, e.shiftKey);
            }}
            onDoubleClick={(e) => {
              if (!interactive || el.locked) return;
              e.stopPropagation();
              onDoubleClickElement?.(el);
            }}
            onPointerDown={(e) => {
              if (!interactive || el.locked) return;
              e.stopPropagation();
              onSelectElement?.(el.id, e.shiftKey);
              onStartDrag?.(e, el);
            }}
          >
            {renderBody()}
            {interactive && !printPreview && isSelected && selectedIds.length === 1 && !el.locked && (
              <>
                <div
                  data-rotate-handle={el.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onStartRotate?.(e, el);
                  }}
                  className="absolute -top-5 left-1/2 -translate-x-1/2 h-3.5 w-3.5 cursor-grab rounded-full border border-white bg-amber-500 shadow"
                  title="Drag to rotate element"
                />
                <div
                  data-resize-handle={el.id}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onStartResize?.(e, el);
                  }}
                  className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-sm border border-white bg-sky-600 shadow"
                  title="Resize element"
                />
              </>
            )}
          </div>
        );
      })}

      {/* Readable Footer Governance Note */}
      {template.layout.showDisclaimer !== false && template.footerDisclaimer.trim() && (
        <div
          className="pointer-events-none absolute inset-x-6 bottom-1.5 text-center leading-tight text-slate-500"
          style={{ fontSize: `${Math.max(5.5, 6.8 * scale * 1.2)}px` }}
        >
          {template.footerDisclaimer}
        </div>
      )}

      {/* Marquee Selection Rectangle */}
      {marqueeRect && !printPreview && (
        <div
          data-marquee-rect="true"
          className="pointer-events-none absolute z-50 border border-sky-600 bg-sky-400/20"
          style={{
            left: `${mmToPx(Math.min(marqueeRect.x1, marqueeRect.x2), scale)}px`,
            top: `${mmToPx(Math.min(marqueeRect.y1, marqueeRect.y2), scale)}px`,
            width: `${mmToPx(Math.abs(marqueeRect.x2 - marqueeRect.x1), scale)}px`,
            height: `${mmToPx(Math.abs(marqueeRect.y2 - marqueeRect.y1), scale)}px`,
          }}
        />
      )}

      {/* Sample Watermark */}
      {showSampleWatermark && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
          <div
            className="rotate-[-24deg] whitespace-nowrap font-bold tracking-widest text-rose-600/30"
            style={{ fontSize: `${Math.max(10, 20 * scale * 1.2)}px` }}
          >
            {SAMPLE_WATERMARK_TEXT}
          </div>
        </div>
      )}
    </div>
  );
};
