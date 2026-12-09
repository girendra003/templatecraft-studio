import { useEffect, useMemo, useRef, useState } from 'react';
import type { DocumentText } from '../types';

interface Props {
  items: DocumentText[];
  currentPage: number;
  selectedId: string | null;
  onLocate: (item: DocumentText) => void;
  onUpdate: (id: string, text: string) => void;
  onAdd: (item: { text: string; x: number; y: number; font_family: string; font_style: string; font_size: number; font_color: string; pdf_font: string }) => void;
  onAddShape: (shape: { kind: 'line' | 'rect'; x: number; y: number; width: number; height: number; stroke_width: number; color: string; fill_color?: string; label: string }) => void;
}

const FONT_MAP: Record<string, Record<string, string>> = {
  Helvetica: { Regular: 'helv', Bold: 'hebo', Italic: 'heit', 'Bold Italic': 'hebi' },
  Times: { Regular: 'tiro', Bold: 'tibo', Italic: 'tiit', 'Bold Italic': 'tibi' },
  Courier: { Regular: 'cour', Bold: 'cobo', Italic: 'coit', 'Bold Italic': 'cobi' },
};

export function DocumentTextPanel({ items, currentPage, selectedId, onLocate, onUpdate, onAdd, onAddShape }: Props) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<number | 'all'>(currentPage);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [addingShape, setAddingShape] = useState(false);
  const [shapeType, setShapeType] = useState<'hline' | 'vline' | 'rect' | 'whiteout'>('rect');
  const itemRefs = useRef(new Map<string, HTMLElement>());
  const pages = Math.max(1, ...items.map((item) => item.page_no));
  const visible = useMemo(() => items.filter((item) => (page === 'all' || item.page_no === page) && (!query || item.text.toLowerCase().includes(query.toLowerCase()))), [items, page, query]);
  useEffect(() => {
    if (!selectedId) return;
    setQuery(''); setPage('all');
    const timer = window.setTimeout(() => itemRefs.current.get(selectedId)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 40);
    return () => window.clearTimeout(timer);
  }, [selectedId]);

  return <div className="document-text-panel">
    <div className="fields-heading"><div><b>Edit or add PDF text & borders</b><span>Edit, delete, or add text lines and border lines. Save to regenerate the PDF.</span></div><div style={{ display: 'flex', gap: 6 }}><button className="button primary" onClick={() => { setAdding(!adding); setAddingShape(false); }}>＋ Text</button><button className="button" onClick={() => { setAddingShape(!addingShape); setAdding(false); }}>＋ Line / Box</button></div></div>
    {addingShape && <form className="add-field-form" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const x = Number(form.get('x') || 50);
      const y = Number(form.get('y') || 300);
      const width = Number(form.get('width') || 150);
      const height = Number(form.get('height') || 60);
      const stroke_width = Number(form.get('stroke_width') || 1);
      const color = String(form.get('color') || '#000000');
      if (shapeType === 'hline') {
        onAddShape({ kind: 'line', x, y, width, height: 0, stroke_width, color, label: `Horizontal line (${x}, ${y})` });
      } else if (shapeType === 'vline') {
        onAddShape({ kind: 'line', x, y, width: 0, height, stroke_width, color, label: `Vertical line (${x}, ${y})` });
      } else if (shapeType === 'whiteout') {
        onAddShape({ kind: 'rect', x, y, width, height, stroke_width: 0, color: '#ffffff', fill_color: '#ffffff', label: `Whiteout (${x}, ${y})` });
      } else {
        onAddShape({ kind: 'rect', x, y, width, height, stroke_width, color, label: `Border box (${x}, ${y})` });
      }
      setAddingShape(false);
    }}>
      <label>Shape<select value={shapeType} onChange={(e) => setShapeType(e.target.value as 'hline' | 'vline' | 'rect' | 'whiteout')}>
        <option value="rect">Rectangle / table border</option>
        <option value="hline">Horizontal line</option>
        <option value="vline">Vertical line</option>
        <option value="whiteout">Whiteout (erase line/area)</option>
      </select></label>
      <div className="coordinate-grid">
        <label>X<input name="x" type="number" step="0.5" min="0" max="612" defaultValue={250} required /></label>
        <label>Y<input name="y" type="number" step="0.5" min="0" max="792" defaultValue={300} required /></label>
        {shapeType !== 'vline' && <label>Width<input name="width" type="number" step="0.5" min="1" max="612" defaultValue={160} required /></label>}
        {shapeType !== 'hline' && <label>Height<input name="height" type="number" step="0.5" min="1" max="792" defaultValue={60} required /></label>}
        {shapeType !== 'whiteout' && <label>Thickness (pt)<input name="stroke_width" type="number" step="0.25" min="0.25" max="10" defaultValue={1} required /></label>}
        {shapeType !== 'whiteout' && <label>Color<input name="color" type="color" defaultValue="#000000" /></label>}
      </div>
      <div><button type="button" className="button" onClick={() => setAddingShape(false)}>Cancel</button><button className="button primary">Add to page {currentPage}</button></div>
    </form>}
    {adding && <form className="add-field-form" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const text = String(form.get('text') || '').trim();
      if (!text) return;
      const font_family = String(form.get('font_family') || 'Helvetica');
      const font_style = String(form.get('font_style') || 'Regular');
      const font_size = Number(form.get('font_size') || 10);
      const font_color = String(form.get('font_color') || '#000000');
      const x = Number(form.get('x') || 72);
      const y = Number(form.get('y') || 72);
      const pdf_font = FONT_MAP[font_family]?.[font_style] || 'helv';
      onAdd({ text, x, y, font_family, font_style, font_size, font_color, pdf_font });
      setAdding(false);
    }}>
      <label>Text line<input name="text" placeholder="e.g. Verified by Authorized Signatory" required /></label>
      <div className="coordinate-grid">
        <label>X<input name="x" type="number" step="0.5" min="0" max="600" defaultValue={72} required /></label>
        <label>Y<input name="y" type="number" step="0.5" min="0" max="780" defaultValue={72} required /></label>
        <label>Font family<select name="font_family" defaultValue="Helvetica"><option value="Helvetica">Helvetica</option><option value="Times">Times</option><option value="Courier">Courier</option></select></label>
        <label>Style<select name="font_style" defaultValue="Regular"><option value="Regular">Regular</option><option value="Bold">Bold</option><option value="Italic">Italic</option><option value="Bold Italic">Bold Italic</option></select></label>
        <label>Size (pt)<input name="font_size" type="number" step="0.5" min="4" max="72" defaultValue={10} required /></label>
        <label>Color<input name="font_color" type="color" defaultValue="#000000" /></label>
      </div>
      <div><button type="button" className="button" onClick={() => setAdding(false)}>Cancel</button><button className="button primary">Add to page {currentPage}</button></div>
    </form>}
    <input className="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search document text…" />
    <div className="filter-pills"><button className={page === 'all' ? 'active' : ''} onClick={() => setPage('all')}>All pages</button>{Array.from({ length: pages }, (_, index) => <button key={index} className={page === index + 1 ? 'active' : ''} onClick={() => setPage(index + 1)}>Page {index + 1}</button>)}</div>
    <div className="content-list">{visible.map((item) => <article ref={(element) => { if (element) itemRefs.current.set(item.id, element); else itemRefs.current.delete(item.id); }} key={item.id} className={`${item.text !== item.original_text ? 'changed' : ''}${selectedId === item.id ? ' selected reveal' : ''}`}>
      <div><span className="page-badge">P{item.page_no}</span><p>{item.text || <em>Removed text</em>}</p></div>
      <small>{item.source_font || item.font_family || 'PDF font'} · {item.font_size} pt · {item.font_style || 'Regular'}</small>
      <div className="field-actions"><button className="button" onClick={() => onLocate(item)}>Locate</button><button className="button" onClick={() => setEditing(editing === item.id ? null : item.id)}>Edit text</button>{item.text ? <button className="button danger" onClick={() => onUpdate(item.id, '')}>Delete</button> : <button className="button" onClick={() => onUpdate(item.id, item.original_text)}>Restore</button>}</div>
      {editing === item.id && <form className="content-edit" onSubmit={(event) => { event.preventDefault(); onUpdate(item.id, String(new FormData(event.currentTarget).get('text') || '')); setEditing(null); }}>
        <textarea name="text" defaultValue={item.text} rows={3} autoFocus />
        <div><button type="button" className="button" onClick={() => setEditing(null)}>Cancel</button><button className="button primary">Apply</button></div>
      </form>}
    </article>)}</div>
  </div>;
}
