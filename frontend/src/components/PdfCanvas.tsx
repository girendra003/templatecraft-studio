import { useEffect, useMemo, useRef, useState } from 'react';
import type { DocumentText, PageLayout, PreviewMode, StampPlacement, TemplateField } from '../types';

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
type Handle = 'move' | 'tl' | 'tr' | 'bl' | 'br';

interface Props {
  pages: string[];
  filledPages: string[];
  fields: TemplateField[];
  staticTexts: DocumentText[];
  stamps: StampPlacement[];
  stampPages: string[];
  page: number;
  mode: PreviewMode;
  layout: PageLayout;
  selectedKey: string | null;
  selectedTextId: string | null;
  contentEditing: boolean;
  stampEditing: boolean;
  selectedStampId: string | null;
  onPage: (page: number) => void;
  onMode: (mode: PreviewMode) => void;
  onLayout: (layout: PageLayout) => void;
  onSelect: (key: string | null) => void;
  onSelectText: (id: string | null) => void;
  onSelectStamp: (id: string | null) => void;
  onBounds: (index: number, bbox: [number, number, number, number]) => void;
  onTextBounds: (id: string, bbox: [number, number, number, number]) => void;
  onStampBounds: (index: number, bbox: [number, number, number, number]) => void;
}

export function PdfCanvas(props: Props) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [draft, setDraft] = useState<{ index: number; bbox: [number, number, number, number] } | null>(null);
  const [textDraft, setTextDraft] = useState<{ id: string; bbox: [number, number, number, number] } | null>(null);
  const [stampDraft, setStampDraft] = useState<{ index: number; bbox: [number, number, number, number] } | null>(null);
  const drag = useRef<{ index: number; handle: Handle; startX: number; startY: number; bbox: [number, number, number, number] } | null>(null);
  const textDrag = useRef<{ id: string; handle: Handle; startX: number; startY: number; bbox: [number, number, number, number]; lockY?: boolean; lockX?: boolean } | null>(null);
  const stampDrag = useRef<{ index: number; handle: Handle; startX: number; startY: number; bbox: [number, number, number, number] } | null>(null);
  const pan = useRef<{ startX: number; startY: number; scrollLeft: number; scrollTop: number; moved: boolean } | null>(null);
  const sourcePages = props.stampEditing && props.stampPages.length ? props.stampPages : props.mode === 'filled' && props.filledPages.length ? props.filledPages : props.pages;
  const fieldsByPage = useMemo(() => {
    const groups = new Map<number, { field: TemplateField; index: number }[]>();
    props.fields.forEach((field, index) => { const page = Number(field.page_no || 1); const group = groups.get(page) || []; group.push({ field, index }); groups.set(page, group); });
    return groups;
  }, [props.fields]);
  const pageFields = fieldsByPage.get(props.page) || [];
  const pageTexts = useMemo(() => props.staticTexts.filter((item) => item.page_no === props.page), [props.staticTexts, props.page]);
  const pageStamps = useMemo(() => props.stamps.map((stamp, index) => ({ stamp, index })).filter(({ stamp }) => stamp.page_no === props.page), [props.stamps, props.page]);

  useEffect(() => {
    if (drag.current || stampDrag.current || !props.selectedKey || props.layout !== 'single' || props.mode !== 'edit' || !viewportRef.current) return;
    const selected = props.fields.find((field) => field.key === props.selectedKey && field.page_no === props.page);
    if (!selected) return;
    const viewport = viewportRef.current;
    const target = selected.bbox[1] / PAGE_HEIGHT * viewport.scrollHeight;
    viewport.scrollTo({ top: Math.max(0, target - viewport.clientHeight / 2), behavior: 'smooth' });
  }, [props.selectedKey, props.page, props.layout, props.mode, props.fields]);

  const begin = (event: React.PointerEvent, index: number, handle: Handle) => {
    if (props.mode !== 'edit') return;
    event.preventDefault();
    event.stopPropagation();
    const field = props.fields[index];
    props.onSelect(field.key);
    drag.current = { index, handle, startX: event.clientX, startY: event.clientY, bbox: [...field.bbox] };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };

  const beginStamp = (event: React.PointerEvent, index: number, handle: Handle) => {
    event.preventDefault(); event.stopPropagation();
    const stamp = props.stamps[index];
    props.onSelectStamp(stamp.id);
    stampDrag.current = { index, handle, startX: event.clientX, startY: event.clientY, bbox: [...stamp.bbox] };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };

  const beginText = (event: React.PointerEvent, item: DocumentText, handle: Handle) => {
    event.preventDefault(); event.stopPropagation();
    props.onSelectText(item.id);
    const lockY = item.kind === 'line' && Math.abs(item.bbox[3] - item.bbox[1]) < 0.5;
    const lockX = item.kind === 'line' && Math.abs(item.bbox[2] - item.bbox[0]) < 0.5;
    textDrag.current = { id: item.id, handle, startX: event.clientX, startY: event.clientY, bbox: [...item.bbox], lockY, lockX };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  };

  const nextBounds = (handle: Handle, bbox: [number, number, number, number], dx: number, dy: number) => {
    let [x0, y0, x1, y1] = bbox; const min = 8;
    if (handle === 'move') {
      const width = x1 - x0; const height = y1 - y0;
      x0 = Math.max(0, Math.min(PAGE_WIDTH - width, x0 + dx)); y0 = Math.max(0, Math.min(PAGE_HEIGHT - height, y0 + dy));
      x1 = x0 + width; y1 = y0 + height;
    } else {
      if (handle.includes('l')) x0 = Math.max(0, Math.min(x1 - min, x0 + dx));
      if (handle.includes('r')) x1 = Math.min(PAGE_WIDTH, Math.max(x0 + min, x1 + dx));
      if (handle.includes('t')) y0 = Math.max(0, Math.min(y1 - min, y0 + dy));
      if (handle.includes('b')) y1 = Math.min(PAGE_HEIGHT, Math.max(y0 + min, y1 + dy));
    }
    return [x0, y0, x1, y1] as [number, number, number, number];
  };

  const move = (event: React.PointerEvent) => {
    if (pan.current && viewportRef.current) {
      const dx = event.clientX - pan.current.startX;
      const dy = event.clientY - pan.current.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) pan.current.moved = true;
      viewportRef.current.scrollLeft = pan.current.scrollLeft - dx;
      viewportRef.current.scrollTop = pan.current.scrollTop - dy;
      return;
    }
    if ((!drag.current && !stampDrag.current && !textDrag.current) || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    if (drag.current) {
      const { index, handle, startX, startY, bbox } = drag.current;
      setDraft({ index, bbox: nextBounds(handle, bbox, (event.clientX - startX) * PAGE_WIDTH / rect.width, (event.clientY - startY) * PAGE_HEIGHT / rect.height) });
    } else if (textDrag.current) {
      const { id, handle, startX, startY, bbox, lockY, lockX } = textDrag.current;
      const dx = (event.clientX - startX) * PAGE_WIDTH / rect.width;
      const dy = (event.clientY - startY) * PAGE_HEIGHT / rect.height;
      let next = nextBounds(handle, [bbox[0], bbox[1], Math.max(bbox[0] + (lockX ? 0 : 8), bbox[2]), Math.max(bbox[1] + (lockY ? 0 : 8), bbox[3])], dx, dy);
      if (lockY) next = [next[0], handle === 'move' ? next[1] : bbox[1], next[2], handle === 'move' ? next[1] : bbox[1]];
      if (lockX) next = [handle === 'move' ? next[0] : bbox[0], next[1], handle === 'move' ? next[0] : bbox[0], next[3]];
      setTextDraft({ id, bbox: next });
    } else if (stampDrag.current) {
      const { index, handle, startX, startY, bbox } = stampDrag.current;
      setStampDraft({ index, bbox: nextBounds(handle, bbox, (event.clientX - startX) * PAGE_WIDTH / rect.width, (event.clientY - startY) * PAGE_HEIGHT / rect.height) });
    }
  };

  const end = () => {
    if (pan.current) {
      pan.current = null;
      return;
    }
    if (draft) props.onBounds(draft.index, draft.bbox.map((value) => Math.round(value * 10) / 10) as [number, number, number, number]);
    if (textDraft) props.onTextBounds(textDraft.id, textDraft.bbox.map((value) => Math.round(value * 10) / 10) as [number, number, number, number]);
    if (stampDraft) props.onStampBounds(stampDraft.index, stampDraft.bbox.map((value) => Math.round(value * 10) / 10) as [number, number, number, number]);
    drag.current = null;
    textDrag.current = null;
    stampDrag.current = null;
    setDraft(null);
    setTextDraft(null);
    setStampDraft(null);
  };

  const renderFields = (items: { field: TemplateField; index: number }[], editable: boolean) => items.map(({ field, index }) => {
    const bbox = draft?.index === index ? draft.bbox : field.bbox;
    const [x0, y0, x1, y1] = bbox;
    return <div
      key={`${field.page_no}-${index}`}
      tabIndex={0}
      role="button"
      aria-label={`Select ${field.label || field.key}`}
      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); props.onPage(field.page_no); props.onLayout('single'); props.onSelect(field.key); } }}
      className={`canvas-field${props.selectedKey === field.key ? ' selected' : ''}`}
      style={{ left: `${x0 / PAGE_WIDTH * 100}%`, top: `${y0 / PAGE_HEIGHT * 100}%`, width: `${(x1 - x0) / PAGE_WIDTH * 100}%`, height: `${(y1 - y0) / PAGE_HEIGHT * 100}%` }}
      title={field.label || field.key}
      onPointerDown={editable ? (event) => begin(event, index, 'move') : undefined}
      onClick={(event) => { event.stopPropagation(); if (!editable) { props.onPage(field.page_no); props.onLayout('single'); } props.onSelect(field.key); }}
    >
      {editable && <><span>{field.label || field.key}</span>{(['tl', 'tr', 'bl', 'br'] as Handle[]).map((handle) => <i key={handle} className={`handle ${handle}`} onPointerDown={(event) => begin(event, index, handle)} />)}</>}
    </div>;
  });

  const renderStamps = () => pageStamps.map(({ stamp, index }) => {
    const bbox = stampDraft?.index === index ? stampDraft.bbox : stamp.bbox;
    return <div key={stamp.id} className={`canvas-stamp${props.selectedStampId === stamp.id ? ' selected' : ''}`} style={{ left: `${bbox[0] / PAGE_WIDTH * 100}%`, top: `${bbox[1] / PAGE_HEIGHT * 100}%`, width: `${(bbox[2] - bbox[0]) / PAGE_WIDTH * 100}%`, height: `${(bbox[3] - bbox[1]) / PAGE_HEIGHT * 100}%` }} onPointerDown={(event) => beginStamp(event, index, 'move')} onClick={(event) => { event.stopPropagation(); props.onSelectStamp(stamp.id); }}>
      <img src={`data:${stamp.mime_type};base64,${stamp.image_base64}`} alt={stamp.name} />
      <span>{stamp.name}</span>
      {(['tl', 'tr', 'bl', 'br'] as Handle[]).map((handle) => <i key={handle} className={`handle ${handle}`} onPointerDown={(event) => beginStamp(event, index, handle)} />)}
    </div>;
  });

  return <section className="canvas-panel">
    <div className="canvas-tools">
      <div className="segmented">
        {(['edit', 'clean', 'filled'] as PreviewMode[]).map((mode) => <button key={mode} className={props.mode === mode ? 'active' : ''} disabled={mode === 'filled' && !props.filledPages.length} aria-pressed={props.mode === mode} onClick={() => props.onMode(mode)}>{mode === 'edit' ? 'Edit fields' : mode === 'clean' ? 'Preview clean' : 'Preview filled'}</button>)}
      </div>
      <div className="zoom-tools"><button aria-label="Zoom out" disabled={zoom <= .6} onClick={() => setZoom(Math.max(.6, Math.round((zoom - .1) * 10) / 10))}>−</button><span>{Math.round(zoom * 100)}%</span><button aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom(Math.min(3, Math.round((zoom + .1) * 10) / 10))}>+</button><button aria-label="Fit page width" title="Fit width" onClick={() => setZoom(1)}>↺</button></div>
    </div>
    <div className="page-tools">
      <button className="button" disabled={props.page <= 1 || props.layout === 'continuous'} onClick={() => props.onPage(props.page - 1)}>‹ Prev</button>
      <strong>Page {props.page} of {sourcePages.length}</strong>
      <button className="button" disabled={props.page >= sourcePages.length || props.layout === 'continuous'} onClick={() => props.onPage(props.page + 1)}>Next ›</button>
      <div className="page-pills">{sourcePages.map((_, index) => <button key={index} className={props.page === index + 1 ? 'active' : ''} onClick={() => props.onPage(index + 1)}>{index + 1}</button>)}</div>
      <div className="segmented layout"><button className={props.layout === 'single' ? 'active' : ''} onClick={() => props.onLayout('single')}>Page</button><button className={props.layout === 'continuous' ? 'active' : ''} onClick={() => props.onLayout('continuous')}>Continuous</button></div>
    </div>
    <div className="canvas-viewport" ref={viewportRef} onPointerDown={(event) => {
      if (event.button !== 0 || !viewportRef.current) return;
      if ((event.target as HTMLElement).closest('.canvas-field, .canvas-stamp, .document-text-zone')) return;
      pan.current = { startX: event.clientX, startY: event.clientY, scrollLeft: viewportRef.current.scrollLeft, scrollTop: viewportRef.current.scrollTop, moved: false };
    }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      {props.layout === 'single' ? <div className="pdf-page" ref={canvasRef} style={{ width: zoom > 1 ? `${Math.round(820 * zoom)}px` : `${zoom * 100}%`, maxWidth: zoom > 1 ? 'none' : `${820 * zoom}px` }} onClick={() => { props.onSelect(null); props.onSelectText(null); props.onSelectStamp(null); }}>
        {sourcePages[props.page - 1] && <img draggable={false} src={`data:image/png;base64,${sourcePages[props.page - 1]}`} alt={`PDF page ${props.page}`} />}
        {props.mode === 'edit' && renderFields(pageFields, true)}
        {props.contentEditing && pageTexts.map((item) => {
          const isCustom = item.kind === 'line' || item.kind === 'rect' || item.id.includes('_custom_');
          const bbox = textDraft?.id === item.id ? textDraft.bbox : item.bbox;
          const [x0, y0, x1, y1] = bbox;
          const w = Math.max(6, x1 - x0);
          const h = Math.max(6, y1 - y0);
          if (!isCustom) {
            return <button key={item.id} className={`document-text-zone${props.selectedTextId === item.id ? ' selected' : ''}`} style={{ left: `${x0 / PAGE_WIDTH * 100}%`, top: `${y0 / PAGE_HEIGHT * 100}%`, width: `${w / PAGE_WIDTH * 100}%`, height: `${h / PAGE_HEIGHT * 100}%` }} title={item.text} onClick={(event) => { event.stopPropagation(); props.onSelectText(item.id); }} />;
          }
          return <div key={item.id} className={`canvas-field${props.selectedTextId === item.id ? ' selected' : ''}`} style={{ left: `${x0 / PAGE_WIDTH * 100}%`, top: `${y0 / PAGE_HEIGHT * 100}%`, width: `${w / PAGE_WIDTH * 100}%`, height: `${h / PAGE_HEIGHT * 100}%`, borderColor: item.fill_color ? '#f59e0b' : (item.font_color || '#000000'), borderStyle: 'solid', borderWidth: item.kind === 'rect' && !item.fill_color ? `${Math.max(1, item.stroke_width || 1)}px` : '1px' }} title={item.text} onPointerDown={(event) => beginText(event, item, 'move')} onClick={(event) => { event.stopPropagation(); props.onSelectText(item.id); }}>
            <span>{item.text}</span>
            {(['tl', 'tr', 'bl', 'br'] as Handle[]).map((handle) => <i key={handle} className={`handle ${handle}`} onPointerDown={(event) => beginText(event, item, handle)} />)}
          </div>;
        })}
        {props.stampEditing && renderStamps()}
      </div> : <div className="continuous-stack" style={{ width: zoom > 1 ? `${Math.round(820 * zoom)}px` : `${zoom * 100}%`, maxWidth: zoom > 1 ? 'none' : `${820 * zoom}px` }}>{sourcePages.map((image, pageIndex) => <div className="continuous-sheet" key={pageIndex}><small>Page {pageIndex + 1}</small><img draggable={false} loading="lazy" decoding="async" src={`data:image/png;base64,${image}`} alt={`PDF page ${pageIndex + 1}`} />{props.mode === 'edit' && renderFields(fieldsByPage.get(pageIndex + 1) || [], false)}</div>)}</div>}
    </div>
    <footer>{props.stampEditing ? <><b>Stamp mode:</b> drag images anywhere on the page and resize from their corners. Undo, redo, then save.</> : props.contentEditing ? <><b>Document text:</b> click any highlighted text to reveal and edit it in the right panel.</> : <><b>Edit mode:</b> click or drag a field to reveal it in the right panel, then resize from its corners.</>}</footer>
  </section>;
}
