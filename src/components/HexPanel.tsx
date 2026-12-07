import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { StructuredHexDump, HexLine } from '../lib/hexDump';
import type { ByteRange } from '../lib/utils';
import type { ClassFileStructure, ZoneKey } from '../lib/classParser';
import { resolveZone } from '../lib/classParser';

interface Props {
  dump: StructuredHexDump;
  totalBytes: number;
  selection: ByteRange | null;
  onSelectionChange: (r: ByteRange | null) => void;
  structure?: ClassFileStructure;
}

const ROW_HEIGHT = 20;
const BUFFER = 5;

/** zone → CSS 变量名映射（用于 inline style 注入 --zone-bg / --zone-fg） */
const ZONE_BG_VAR: Record<Exclude<ZoneKey, 'unknown'>, string> = {
  magic: '--zone-magic-bg',
  minorVersion: '--zone-minorVersion-bg',
  majorVersion: '--zone-majorVersion-bg',
  cpCount: '--zone-cpCount-bg',
  constantPool: '--zone-constantPool-bg',
  accessFlags: '--zone-accessFlags-bg',
  thisClass: '--zone-thisClass-bg',
  superClass: '--zone-superClass-bg',
  interfacesCount: '--zone-interfacesCount-bg',
  interfaces: '--zone-interfaces-bg',
  fieldsCount: '--zone-fieldsCount-bg',
  fields: '--zone-fields-bg',
  methodsCount: '--zone-methodsCount-bg',
  methods: '--zone-methods-bg',
  attributesCount: '--zone-attributesCount-bg',
  attributes: '--zone-attributes-bg',
};
const ZONE_FG_VAR: Record<Exclude<ZoneKey, 'unknown'>, string> = {
  magic: '--zone-magic-fg',
  minorVersion: '--zone-minorVersion-fg',
  majorVersion: '--zone-majorVersion-fg',
  cpCount: '--zone-cpCount-fg',
  constantPool: '--zone-constantPool-fg',
  accessFlags: '--zone-accessFlags-fg',
  thisClass: '--zone-thisClass-fg',
  superClass: '--zone-superClass-fg',
  interfacesCount: '--zone-interfacesCount-fg',
  interfaces: '--zone-interfaces-fg',
  fieldsCount: '--zone-fieldsCount-fg',
  fields: '--zone-fields-fg',
  methodsCount: '--zone-methodsCount-fg',
  methods: '--zone-methods-fg',
  attributesCount: '--zone-attributesCount-fg',
  attributes: '--zone-attributes-fg',
};
type KnownZone = Exclude<ZoneKey, 'unknown'>;
const zoneVars = (zone: KnownZone): React.CSSProperties => ({
  ['--zone-bg' as string]: `var(${ZONE_BG_VAR[zone]})`,
  ['--zone-fg' as string]: `var(${ZONE_FG_VAR[zone]})`,
});

/** legend：zone key → 显示名，按 class 文件出现顺序分组 */
const LEGEND_GROUPS: { title: string; items: { key: KnownZone; label: string }[] }[] = [
  { title: 'Header', items: [
    { key: 'magic',        label: 'Magic' },
    { key: 'minorVersion', label: 'Minor Ver.' },
    { key: 'majorVersion', label: 'Major Ver.' },
    { key: 'cpCount',      label: 'CP Count' },
  ]},
  { title: 'Pool',   items: [{ key: 'constantPool', label: 'Constant Pool' }] },
  { title: 'Body',   items: [
    { key: 'accessFlags',     label: 'Access Flags' },
    { key: 'thisClass',       label: 'This Class' },
    { key: 'superClass',      label: 'Super Class' },
    { key: 'interfacesCount', label: 'Ifaces Count' },
    { key: 'interfaces',      label: 'Interfaces' },
  ]},
  { title: 'Members', items: [
    { key: 'fieldsCount',  label: 'Fields Count' },
    { key: 'fields',       label: 'Fields' },
    { key: 'methodsCount', label: 'Methods Count' },
    { key: 'methods',      label: 'Methods' },
  ]},
  { title: 'Attrs', items: [
    { key: 'attributesCount', label: 'Attrs Count' },
    { key: 'attributes',      label: 'Attributes' },
  ]},
];

export default function HexPanel({ dump, totalBytes, selection, onSelectionChange, structure }: Props) {
  const dragRef = useRef<{ start: number; dragging: boolean } | null>(null);
  const [legendOpen, setLegendOpen] = useState(true);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState({ height: 0 });
  const [scrollTop, setScrollTop] = useState(0);

  // 预计算 zone → offset 映射：每个 byte offset 对应哪个 zone（memoized）
  const zoneForByte = useMemo(() => {
    if (!structure) return () => null as ZoneKey | null;
    return (off: number): ZoneKey => resolveZone(structure, off).key;
  }, [structure]);

  const selectionRange = useMemo(() => {
    if (!selection) return null;
    return { lo: Math.min(selection.start, selection.end), hi: Math.max(selection.start, selection.end) };
  }, [selection]);

  const isInRange = useCallback(
    (byteOffset: number): boolean => {
      if (!selectionRange) return false;
      return byteOffset >= selectionRange.lo && byteOffset < selectionRange.hi;
    },
    [selectionRange],
  );

  const getByteOffsetFromEvent = (e: MouseEvent | React.MouseEvent): number | null => {
    const cell = (e.target as HTMLElement).closest('[data-byte-offset]') as HTMLElement | null;
    if (!cell) return null;
    const v = cell.getAttribute('data-byte-offset');
    return v == null ? null : Number(v);
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!dragRef.current?.dragging) return;
      const off = getByteOffsetFromEvent(e);
      if (off == null) return;
      const { start } = dragRef.current;
      const lo = Math.min(start, off);
      const hi = Math.max(start, off) + 1;
      onSelectionChange({ start: lo, end: hi });
    };
    const onUp = () => { if (dragRef.current) dragRef.current.dragging = false; };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [onSelectionChange]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) setViewport({ height: e.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rowCount = dump.lines.length;
  const totalHeight = rowCount * ROW_HEIGHT;
  const startRow = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - BUFFER);
  const endRow = Math.min(rowCount, Math.ceil((scrollTop + viewport.height) / ROW_HEIGHT) + BUFFER);

  const handleMouseDown = (e: React.MouseEvent) => {
    const off = getByteOffsetFromEvent(e);
    if (off == null) return;
    dragRef.current = { start: off, dragging: true };
    onSelectionChange({ start: off, end: off + 1 });
  };

  return (
    <>
      {structure && (
        <div className={`hex-legend${legendOpen ? ' open' : ''}`}>
          <button type="button" className="legend-toggle" onClick={() => setLegendOpen((v) => !v)}>
            <span className={`chevron ${legendOpen ? 'open' : ''}`}>▶</span>
            <span>颜色图例</span>
          </button>
          {legendOpen && (
            <div className="legend-items">
              {LEGEND_GROUPS.map((g) => (
                <div key={g.title} className="legend-group">
                  <span className="legend-group-title">{g.title}</span>
                  <div className="legend-group-items">
                    {g.items.map((item) => (
                      <span key={item.key} className="legend-item" style={zoneVars(item.key)}>
                        <span className="legend-swatch" />
                        <span className="legend-label">{item.label}</span>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <div
        className="hex-panel"
        ref={scrollRef}
        onScroll={(e) => setScrollTop((e.target as HTMLDivElement).scrollTop)}
        onMouseDown={handleMouseDown}
        onDragStart={(e) => e.preventDefault()}
      >
        <div className="hex-virtual-spacer" style={{ height: totalHeight }}>
          {dump.lines.slice(startRow, endRow).map((line, idx) => (
            <HexLineRow
              key={startRow + idx}
              line={line}
              top={(startRow + idx) * ROW_HEIGHT}
              isInRange={isInRange}
              zoneForByte={zoneForByte}
            />
          ))}
        </div>
        {totalBytes === 0 && <div className="hex-empty">(empty)</div>}
      </div>
    </>
  );
}

function HexLineRow({
  line, top, isInRange, zoneForByte,
}: {
  line: HexLine;
  top: number;
  isInRange: (off: number) => boolean;
  zoneForByte: (off: number) => ZoneKey | null;
}) {
  return (
    <div
      className="hex-line"
      style={{ position: 'absolute', top: `${top}px`, left: 0, right: 0, height: ROW_HEIGHT }}
    >
      <span className="hex-offset">{line.offsetStr}</span>
      <span className="hex-bytes">
        {line.bytes.map((b, i) => {
          if (!b.valid) return <span key={i} className="hex-byte hex-byte-empty">{' '}</span>;
          const selected = isInRange(b.byteOffset);
          const zone = zoneForByte(b.byteOffset);
          const style = zone && zone !== 'unknown' ? zoneVars(zone) : undefined;
          return (
            <span
              key={i}
              data-byte-offset={b.byteOffset}
              className={`hex-byte${selected ? ' hl' : ''}`}
              style={style}
            >
              {b.hex}
            </span>
          );
        })}
      </span>
      <span className="hex-ascii">
        {line.bytes.map((b, i) => {
          if (!b.valid) return <span key={i} className="hex-ascii-cell hex-ascii-empty">{' '}</span>;
          const selected = isInRange(b.byteOffset);
          const zone = zoneForByte(b.byteOffset);
          const style = zone && zone !== 'unknown' ? zoneVars(zone) : undefined;
          return (
            <span
              key={i}
              data-byte-offset={b.byteOffset}
              className={`hex-ascii-cell${selected ? ' hl' : ''}`}
              style={style}
              title={zone ?? ''}
            >
              {b.ascii}
            </span>
          );
        })}
      </span>
    </div>
  );
}
