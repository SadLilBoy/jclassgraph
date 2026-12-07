import type { CpEntry } from './classParser';

export interface ByteRange {
  start: number;
  end: number; // exclusive
}

/** 判断两个字节范围是否有重叠 */
export function overlapsRange(aStart: number, aEnd: number, sel: ByteRange | null): boolean {
  if (!sel) return false;
  return aStart < sel.end && aEnd > sel.start;
}

/** 把 CP entry 的 tag-specific 字段格式化成可读字符串 */
export function formatCpEntry(e: CpEntry): string {
  const r = e as Record<string, unknown>;
  switch (e.tag) {
    case 1:  return JSON.stringify(r.bytes as string);
    case 3: case 4: case 5: case 6: return String(r.value);
    case 7:  return (r.name as string) ?? `#${r.nameIndex}`;
    case 8:  return JSON.stringify((r.string as string) ?? '');
    case 9: case 10: case 11:
      return `${r.className}${r.name}${r.descriptor}`;
    case 12:
      return `${r.name}: ${r.descriptor}`;
    case 15:
      return `kind=${r.referenceKind} ref=#${r.referenceIndex}`;
    case 16:
      return (r.descriptor as string) ?? `#${r.descriptorIndex}`;
    case 17: case 18:
      return `bootstrap=#${r.bootstrapMethodAttrIndex} ${r.name}:${r.descriptor}`;
    case 19: case 20:
      return (r.name as string) ?? `#${r.nameIndex}`;
    default:
      return '';
  }
}
