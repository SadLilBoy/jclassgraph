import { useState } from 'react';
import type { ClassFileStructure, FieldInfo, MethodInfo } from '../lib/classParser';
import type { ByteRange } from '../lib/utils';
import { overlapsRange, formatCpEntry } from '../lib/utils';

interface Props {
  structure: ClassFileStructure;
  selection: ByteRange | null;
}

/** 右栏：.class 文件结构面板 */
export default function ClassStructurePanel({ structure, selection }: Props) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    header: true,
    cp: true,
    fields: true,
    methods: true,
    attrs: false,
  });

  const toggle = (k: string) => setExpanded((s) => ({ ...s, [k]: !s[k] }));

  const s = structure.sections;
  // Header 是 magic + minor + major + cpCount + accessFlags + thisClass + superClass + interfaces
  const headerSec = { start: s.magic.start, end: s.interfaces.end };
  const cpSec = s.constantPool;
  const fieldsSec = { start: s.fieldsCount.start, end: s.fields.end };
  const methodsSec = { start: s.methodsCount.start, end: s.methods.end };
  const attrsSec = { start: s.attributesCount.start, end: s.attributes.end };

  return (
    <>
      <div className="code-header">
        <div className="code-title">
          <span className="lang lang-struct">struct</span>
          <span className="fname">Class File</span>
          <span className="internal">{structure.constantPoolCount - 1} CP · {structure.fieldsCount}F · {structure.methodsCount}M</span>
        </div>
        {selection && (
          <div className="code-actions">
            <span className="selection-indicator">
              选中 {selection.start.toString(16).padStart(4, '0')}–{(selection.end - 1).toString(16).padStart(4, '0')}
              {' '}({selection.end - selection.start} bytes)
            </span>
          </div>
        )}
      </div>

      <div className="struct-root">
        <StructSection
          title={`Header (0x${headerSec.start.toString(16)}–0x${headerSec.end.toString(16)})`}
          open={expanded.header}
          onToggle={() => toggle('header')}
          sectionHl={overlapsRange(headerSec.start, headerSec.end, selection)}
        >
          <table className="struct-table struct-kv-table">
            <tbody>
              <tr><td className="col-k">magic</td><td className="col-v good">0x{structure.magicHex} ✓</td></tr>
              <tr><td className="col-k">minor_version</td><td className="col-v">{structure.minorVersion}</td></tr>
              <tr><td className="col-k">major_version</td><td className="col-v">{structure.majorVersion} ({structure.javaVersion})</td></tr>
              <tr><td className="col-k">access_flags</td><td className="col-v">0x{structure.accessFlags.toString(16).padStart(4, '0')} · {structure.accessFlagsText}</td></tr>
              <tr><td className="col-k">this_class</td><td className="col-v">#{structure.thisClass} → {structure.thisClassName ?? '?'}</td></tr>
              <tr><td className="col-k">super_class</td><td className="col-v">{structure.superClass === 0 ? 'none' : `#${structure.superClass} → ${structure.superClassName ?? '?'}`}</td></tr>
              <tr><td className="col-k">interfaces_count</td><td className="col-v">{structure.interfacesCount}</td></tr>
              {structure.interfaces.map((it, i) => (
                <tr key={i}>
                  <td className="col-k sub">#{it.index}</td>
                  <td className="col-v">{it.name ?? '?'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </StructSection>

        <StructSection
          title={`Constant Pool (${structure.constantPoolCount - 1} entries) · 0x${cpSec.start.toString(16)}–0x${cpSec.end.toString(16)}`}
          open={expanded.cp}
          onToggle={() => toggle('cp')}
          sectionHl={overlapsRange(cpSec.start, cpSec.end, selection)}
        >
          <table className="struct-table cp-table">
            <thead>
              <tr>
                <th className="col-idx">#</th>
                <th className="col-tag">Tag</th>
                <th className="col-val">Value</th>
              </tr>
            </thead>
            <tbody>
              {structure.constantPool.slice(1).map((e, i) => {
                const idx = i + 1;
                if (!e) {
                  return (
                    <tr key={idx} className={`cp-slot${overlapsRange(idx, idx + 1, selection) ? ' hl' : ''}`}>
                      <td className="col-idx">#{idx}</td>
                      <td className="col-tag" colSpan={2}>(Long / Double slot)</td>
                    </tr>
                  );
                }
                return (
                  <tr key={idx} className={overlapsRange(e.startByte, e.endByte, selection) ? 'hl' : ''}>
                    <td className="col-idx">#{idx}</td>
                    <td className="col-tag">{e.tagName}</td>
                    <td className="col-val">{formatCpEntry(e)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </StructSection>

        <StructSection
          title={`Fields (${structure.fieldsCount}) · 0x${fieldsSec.start.toString(16)}–0x${fieldsSec.end.toString(16)}`}
          open={expanded.fields}
          onToggle={() => toggle('fields')}
          sectionHl={overlapsRange(fieldsSec.start, fieldsSec.end, selection)}
        >
          {structure.fields.length === 0 ? (
            <div className="struct-empty">(none)</div>
          ) : (
            <MemberTable rows={structure.fields.map((f) => ({ ...f, kind: 'field' as const }))} selection={selection} />
          )}
        </StructSection>

        <StructSection
          title={`Methods (${structure.methodsCount}) · 0x${methodsSec.start.toString(16)}–0x${methodsSec.end.toString(16)}`}
          open={expanded.methods}
          onToggle={() => toggle('methods')}
          sectionHl={overlapsRange(methodsSec.start, methodsSec.end, selection)}
        >
          {structure.methods.length === 0 ? (
            <div className="struct-empty">(none)</div>
          ) : (
            <MemberTable rows={structure.methods.map((m) => ({ ...m, kind: 'method' as const }))} selection={selection} />
          )}
        </StructSection>

        <StructSection
          title={`Attributes (${structure.attributesCount}) · 0x${attrsSec.start.toString(16)}–0x${attrsSec.end.toString(16)}`}
          open={expanded.attrs}
          onToggle={() => toggle('attrs')}
          sectionHl={overlapsRange(attrsSec.start, attrsSec.end, selection)}
        >
          {structure.attributes.length === 0 ? (
            <div className="struct-empty">(none)</div>
          ) : (
            <table className="struct-table attr-table">
              <thead>
                <tr>
                  <th className="attr-name-col">Name</th>
                  <th className="attr-len-col">Length</th>
                </tr>
              </thead>
              <tbody>
                {structure.attributes.map((a, i) => (
                  <tr key={i} className={overlapsRange(a.startByte, a.endByte, selection) ? 'hl' : ''}>
                    <td className="attr-name-col">{a.name ?? '?'}</td>
                    <td className="attr-len-col mono">{a.length.toLocaleString()} bytes</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </StructSection>
      </div>
    </>
  );
}

function MemberTable({
  rows,
  selection,
}: {
  rows: ((FieldInfo & { kind: 'field' }) | (MethodInfo & { kind: 'method' }))[];
  selection: ByteRange | null;
}) {
  return (
    <table className="struct-table member-table">
      <thead>
        <tr>
          <th className="col-kind"></th>
          <th className="col-access">Access</th>
          <th className="col-name">Name</th>
          <th className="col-desc">Descriptor</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((m) => (
          <tr key={`${m.nameIndex}-${m.descriptorIndex}`} className={overlapsRange(m.startByte, m.endByte, selection) ? 'hl' : ''}>
            <td className={`col-kind kind-${m.kind}`}>{m.kind === 'field' ? 'F' : 'M'}</td>
            <td className="col-access">{m.accessFlagsText}</td>
            <td className="col-name">
              <span className="cp-ref">#{m.nameIndex}</span> → {m.name ?? '?'}
            </td>
            <td className="col-desc">
              <span className="cp-ref">#{m.descriptorIndex}</span> → {m.descriptor ?? '?'}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function StructSection({
  title,
  open,
  onToggle,
  sectionHl,
  children,
}: {
  title: string;
  open: boolean;
  onToggle: () => void;
  sectionHl?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={`struct-section${sectionHl ? ' section-hl' : ''}`}>
      <button type="button" className="struct-head" onClick={onToggle}>
        <span className={`chevron ${open ? 'open' : ''}`}>▶</span>
        <span className="struct-title">{title}</span>
      </button>
      {open && <div className="struct-body">{children}</div>}
    </div>
  );
}
