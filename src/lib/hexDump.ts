/**
 * 把 Uint8Array 格式化成 hexdump 的结构化数据。
 * 每行一个 HexLine，每个字节是一个 ByteCell，cell 带真实的 byteOffset，
 * 方便前端做字节选择 → 高亮 struct 面板的映射。
 */

export interface ByteCell {
  byteOffset: number;    // 在原始数据中的绝对 offset
  hex: string;           // 两位 hex 文本（缺字节时为 '  '）
  ascii: string;         // 对应 ASCII 字符（缺字节时为 ' '）
  valid: boolean;        // 该行内是否为真实字节（非末尾补齐的空格）
}

export interface HexLine {
  lineOffset: number;     // 该行起始的 byte offset
  offsetStr: string;      // '00000010' 这种 8 位 hex 偏移
  bytes: ByteCell[];      // 固定 bytesPerLine 个 cell（不足的 valid=false）
}

export interface StructuredHexDump {
  lines: HexLine[];
  bytesPerLine: number;
}

export function toStructuredHexDump(data: Uint8Array, bytesPerLine = 16): StructuredHexDump {
  const lines: HexLine[] = [];
  const total = data.length;

  for (let offset = 0; offset < total; offset += bytesPerLine) {
    const end = Math.min(offset + bytesPerLine, total);
    const cells: ByteCell[] = [];

    for (let i = 0; i < bytesPerLine; i++) {
      const byteOffset = offset + i;
      if (byteOffset < end) {
        const b = data[byteOffset];
        cells.push({
          byteOffset,
          hex: b.toString(16).padStart(2, '0'),
          ascii: b >= 0x20 && b <= 0x7e ? String.fromCharCode(b) : '.',
          valid: true,
        });
      } else {
        cells.push({
          byteOffset,
          hex: '  ',
          ascii: ' ',
          valid: false,
        });
      }
    }

    lines.push({
      lineOffset: offset,
      offsetStr: offset.toString(16).padStart(8, '0'),
      bytes: cells,
    });
  }

  return { lines, bytesPerLine };
}

/** 保留旧函数兼容 */
export function toHexDump(data: Uint8Array, bytesPerLine = 16): string {
  const d = toStructuredHexDump(data, bytesPerLine);
  return d.lines
    .map((line) => {
      const hex = line.bytes.map((b) => b.hex).join(' ');
      const ascii = line.bytes.map((b) => b.ascii).join('');
      return `${line.offsetStr}  ${hex}  ${ascii}`;
    })
    .join('\n');
}
