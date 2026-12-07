/**
 * 完整的 JVM .class 文件解析器。
 * 参考：https://docs.oracle.com/javase/specs/jvms/se17/html/jvms-4.html
 */

// ---------- Constant Pool tags ----------
const TAG_UTF8 = 1;
const TAG_INTEGER = 3;
const TAG_FLOAT = 4;
const TAG_LONG = 5;
const TAG_DOUBLE = 6;
const TAG_CLASS = 7;
const TAG_STRING = 8;
const TAG_FIELDREF = 9;
const TAG_METHODREF = 10;
const TAG_INTERFACE_METHODREF = 11;
const TAG_NAME_AND_TYPE = 12;
const TAG_METHOD_HANDLE = 15;
const TAG_METHOD_TYPE = 16;
const TAG_DYNAMIC = 17;
const TAG_INVOKE_DYNAMIC = 18;
const TAG_MODULE = 19;
const TAG_PACKAGE = 20;

// ---------- Types ----------

export interface CpEntry {
  tag: number;
  tagName: string;
  startByte: number;
  endByte: number;
  // 不同 tag 有不同字段，全部放这里
  [key: string]: unknown;
}

export interface MethodInfo {
  startByte: number;
  endByte: number;
  accessFlags: number;
  accessFlagsText: string;
  nameIndex: number;
  descriptorIndex: number;
  name?: string;
  descriptor?: string;
  attributeCount: number;
}

export interface FieldInfo {
  startByte: number;
  endByte: number;
  accessFlags: number;
  accessFlagsText: string;
  nameIndex: number;
  descriptorIndex: number;
  name?: string;
  descriptor?: string;
  attributeCount: number;
}

export interface AttributeInfo {
  nameIndex: number;
  name?: string;
  length: number;
  startByte: number;
  endByte: number;
}

export interface ClassFileStructure {
  magic: number;
  magicHex: string;
  isValidMagic: boolean;
  // Section ranges 供 UI 高亮 / 着色
  sections: {
    magic:        { start: number; end: number };  // 4 bytes
    minorVersion: { start: number; end: number };  // 2 bytes
    majorVersion: { start: number; end: number };  // 2 bytes
    cpCount:      { start: number; end: number };  // 2 bytes
    constantPool: { start: number; end: number };  // entries
    accessFlags:  { start: number; end: number };  // 2 bytes
    thisClass:    { start: number; end: number };  // 2 bytes
    superClass:   { start: number; end: number };  // 2 bytes
    interfacesCount: { start: number; end: number };
    interfaces:   { start: number; end: number };
    fieldsCount:  { start: number; end: number };
    fields:       { start: number; end: number };
    methodsCount: { start: number; end: number };
    methods:      { start: number; end: number };
    attributesCount: { start: number; end: number };
    attributes:   { start: number; end: number };
  };
  minorVersion: number;
  majorVersion: number;
  javaVersion: string;
  constantPoolCount: number;
  constantPool: CpEntry[]; // 索引 0 空位
  accessFlags: number;
  accessFlagsText: string;
  thisClass: number;
  thisClassName?: string;
  superClass: number;
  superClassName?: string;
  interfacesCount: number;
  interfaces: { index: number; name?: string }[];
  fieldsCount: number;
  fields: FieldInfo[];
  methodsCount: number;
  methods: MethodInfo[];
  attributesCount: number;
  attributes: AttributeInfo[];
}

// ---------- Zone resolver（给 Hex 面板着色用） ----------

export type ZoneKey =
  | 'magic' | 'minorVersion' | 'majorVersion' | 'cpCount'
  | 'constantPool' | 'accessFlags' | 'thisClass' | 'superClass'
  | 'interfacesCount' | 'interfaces'
  | 'fieldsCount' | 'fields'
  | 'methodsCount' | 'methods'
  | 'attributesCount' | 'attributes'
  | 'unknown';

export interface ZoneInfo {
  key: ZoneKey;
  label: string;  // 显示给用户的中文名
}

const ZONE_LABELS: Record<ZoneKey, string> = {
  magic: 'Magic',
  minorVersion: 'Minor Version',
  majorVersion: 'Major Version',
  cpCount: 'Constant Pool Count',
  constantPool: 'Constant Pool',
  accessFlags: 'Access Flags',
  thisClass: 'This Class',
  superClass: 'Super Class',
  interfacesCount: 'Interfaces Count',
  interfaces: 'Interfaces',
  fieldsCount: 'Fields Count',
  fields: 'Fields',
  methodsCount: 'Methods Count',
  methods: 'Methods',
  attributesCount: 'Attributes Count',
  attributes: 'Attributes',
  unknown: 'Unknown',
};

/**
 * 根据 ClassFileStructure 的 sections，为给定 byte offset 找到它所属的 zone。
 * O(16) 线性扫描——section 只有 16 个，完全够用。
 */
export function resolveZone(structure: ClassFileStructure, byteOffset: number): ZoneInfo {
  const s = structure.sections;
  // 顺序很重要：先小的子区域，再大的（不过这里都是不重叠的）
  const order: Exclude<ZoneKey, 'unknown'>[] = [
    'magic', 'minorVersion', 'majorVersion', 'cpCount',
    'constantPool',
    'accessFlags', 'thisClass', 'superClass',
    'interfacesCount', 'interfaces',
    'fieldsCount', 'fields',
    'methodsCount', 'methods',
    'attributesCount', 'attributes',
  ];
  for (const key of order) {
    const r = s[key];
    if (byteOffset >= r.start && byteOffset < r.end) {
      return { key, label: ZONE_LABELS[key] };
    }
  }
  return { key: 'unknown', label: ZONE_LABELS.unknown };
}



function readUint16(buf: Uint8Array, offset: number): number {
  return ((buf[offset] << 8) | buf[offset + 1]) >>> 0;
}
function readUint32(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] << 24) |
      (buf[offset + 1] << 16) |
      (buf[offset + 2] << 8) |
      buf[offset + 3]) >>>
    0
  );
}
function readInt64(buf: Uint8Array, offset: number): bigint {
  const high = BigInt(readUint32(buf, offset));
  const low = BigInt(readUint32(buf, offset + 4));
  return (high << 32n) | low;
}

const TAG_NAMES: Record<number, string> = {
  1: 'Utf8',
  3: 'Integer',
  4: 'Float',
  5: 'Long',
  6: 'Double',
  7: 'Class',
  8: 'String',
  9: 'Fieldref',
  10: 'Methodref',
  11: 'InterfaceMethodref',
  12: 'NameAndType',
  15: 'MethodHandle',
  16: 'MethodType',
  17: 'Dynamic',
  18: 'InvokeDynamic',
  19: 'Module',
  20: 'Package',
};

function describeAccessFlags(flags: number, kind: 'class' | 'member'): string {
  const parts: string[] = [];
  if (kind === 'class') {
    if (flags & 0x0001) parts.push('public');
    if (flags & 0x0010) parts.push('final');
    if (flags & 0x0020) parts.push('super');
    if (flags & 0x0200) parts.push('interface');
    if (flags & 0x0400) parts.push('abstract');
    if (flags & 0x1000) parts.push('synthetic');
    if (flags & 0x2000) parts.push('@interface');
    if (flags & 0x4000) parts.push('enum');
    if (flags & 0x8000) parts.push('record');
  } else {
    if (flags & 0x0001) parts.push('public');
    if (flags & 0x0002) parts.push('private');
    if (flags & 0x0004) parts.push('protected');
    if (flags & 0x0008) parts.push('static');
    if (flags & 0x0010) parts.push('final');
    if (flags & 0x0020) parts.push('synchronized');
    if (flags & 0x0040) parts.push('bridge/volatile');
    if (flags & 0x0080) parts.push('varargs/transient');
    if (flags & 0x0100) parts.push('native');
    if (flags & 0x0400) parts.push('abstract');
    if (flags & 0x1000) parts.push('synthetic');
    if (flags & 0x8000) parts.push('mandated');
  }
  return parts.length ? parts.join(', ') : '0x' + flags.toString(16).padStart(4, '0');
}

function javaVersionFromMajor(major: number): string {
  if (major >= 52) return `Java ${major - 44}`;
  if (major === 51) return 'Java 7';
  if (major === 50) return 'Java 6';
  return 'pre-Java 5';
}

// ---------- Public API ----------

/**
 * 完整解析 .class 文件。失败时抛出 Error。
 */
export function parseClassFile(data: Uint8Array): ClassFileStructure {
  if (data.length < 10) {
    throw new Error('文件太小，不是合法的 .class 文件');
  }

  const magic = readUint32(data, 0);
  const magicHex = magic.toString(16).padStart(8, '0');
  const isValidMagic = magic === 0xcafebabe;
  if (!isValidMagic) {
    throw new Error('magic 不是 0xCAFEBABE，文件不是合法的 .class');
  }

  let offset = 4;
  const minorVersion = readUint16(data, offset); offset += 2;
  const majorVersion = readUint16(data, offset); offset += 2;
  const constantPoolCount = readUint16(data, offset); offset += 2;
  const constantPoolStart = offset;

  // ---- 解析 constant pool ----
  const constantPool: CpEntry[] = new Array(constantPoolCount);
  // 同时建两个辅助表：Class 名 → Utf8 内容
  const utf8Map = new Map<number, string>();

  let i = 1;
  while (i < constantPoolCount) {
    const entryStart = offset;
    const tag = data[offset++];
    const tagName = TAG_NAMES[tag] ?? `Unknown(${tag})`;

    switch (tag) {
      case TAG_UTF8: {
        const len = readUint16(data, offset); offset += 2;
        const str = new TextDecoder('utf-8', { fatal: false }).decode(
          data.subarray(offset, offset + len),
        );
        constantPool[i] = { tag, tagName, startByte: entryStart, endByte: offset + len, length: len, bytes: str };
        utf8Map.set(i, str);
        offset += len;
        break;
      }
      case TAG_INTEGER: {
        const v = readUint32(data, offset); offset += 4;
        constantPool[i] = { tag, tagName, startByte: entryStart, endByte: offset, value: v | 0 };
        break;
      }
      case TAG_FLOAT: {
        const bytes = data.slice(offset, offset + 4);
        offset += 4;
        constantPool[i] = { tag, tagName, startByte: entryStart, endByte: offset, value: new DataView(bytes.buffer).getFloat32(0, false) };
        break;
      }
      case TAG_LONG: {
        const raw = readInt64(data, offset); offset += 8;
        constantPool[i] = { tag, tagName, startByte: entryStart, endByte: offset, value: raw.toString() };
        i++; // Long 占两个槽
        break;
      }
      case TAG_DOUBLE: {
        const bytes = data.slice(offset, offset + 8);
        offset += 8;
        constantPool[i] = { tag, tagName, startByte: entryStart, endByte: offset, value: new DataView(bytes.buffer).getFloat64(0, false) };
        i++;
        break;
      }
      case TAG_CLASS: {
        const nameIndex = readUint16(data, offset); offset += 2;
        constantPool[i] = { tag, tagName, startByte: entryStart, endByte: offset, nameIndex };
        break;
      }
      case TAG_STRING: {
        const stringIndex = readUint16(data, offset); offset += 2;
        constantPool[i] = { tag, tagName, startByte: entryStart, endByte: offset, stringIndex };
        break;
      }
      case TAG_FIELDREF:
      case TAG_METHODREF:
      case TAG_INTERFACE_METHODREF: {
        const classIndex = readUint16(data, offset); offset += 2;
        const nameAndTypeIndex = readUint16(data, offset); offset += 2;
        constantPool[i] = { tag, tagName, startByte: entryStart, endByte: offset, classIndex, nameAndTypeIndex };
        break;
      }
      case TAG_NAME_AND_TYPE: {
        const nameIndex = readUint16(data, offset); offset += 2;
        const descriptorIndex = readUint16(data, offset); offset += 2;
        constantPool[i] = { tag, tagName, startByte: entryStart, endByte: offset, nameIndex, descriptorIndex };
        break;
      }
      case TAG_METHOD_HANDLE: {
        const referenceKind = data[offset++];
        const referenceIndex = readUint16(data, offset); offset += 2;
        constantPool[i] = { tag, tagName, startByte: entryStart, endByte: offset, referenceKind, referenceIndex };
        break;
      }
      case TAG_METHOD_TYPE: {
        const descriptorIndex = readUint16(data, offset); offset += 2;
        constantPool[i] = { tag, tagName, startByte: entryStart, endByte: offset, descriptorIndex };
        break;
      }
      case TAG_DYNAMIC:
      case TAG_INVOKE_DYNAMIC: {
        const bootstrapMethodAttrIndex = readUint16(data, offset); offset += 2;
        const nameAndTypeIndex = readUint16(data, offset); offset += 2;
        constantPool[i] = { tag, tagName, startByte: entryStart, endByte: offset, bootstrapMethodAttrIndex, nameAndTypeIndex };
        break;
      }
      case TAG_MODULE:
      case TAG_PACKAGE: {
        const nameIndex = readUint16(data, offset); offset += 2;
        constantPool[i] = { tag, tagName, startByte: entryStart, endByte: offset, nameIndex };
        break;
      }
      default: {
        // 未知 tag，保守跳过 1 字节
        offset += 1;
        constantPool[i] = { tag, tagName: `Reserved(${tag})`, startByte: entryStart, endByte: offset, _unknown: true };
      }
    }
    i++;
  }

  // 给每个 cp entry 补充可读字符串引用
  const resolveUtf8 = (idx: number): string | undefined => utf8Map.get(idx);
  const resolveClassName = (classIdx: number): string | undefined => {
    const e = constantPool[classIdx];
    if (!e || e.tag !== TAG_CLASS) return undefined;
    return resolveUtf8(e.nameIndex as number);
  };

  for (let k = 1; k < constantPoolCount; k++) {
    const e = constantPool[k];
    if (!e) continue;
    switch (e.tag) {
      case TAG_CLASS:
        e.name = resolveUtf8(e.nameIndex as number);
        break;
      case TAG_STRING:
        e.string = resolveUtf8(e.stringIndex as number);
        break;
      case TAG_FIELDREF:
      case TAG_METHODREF:
      case TAG_INTERFACE_METHODREF: {
        e.className = resolveClassName(e.classIndex as number);
        const nat = constantPool[e.nameAndTypeIndex as number];
        if (nat) {
          e.name = resolveUtf8(nat.nameIndex as number);
          e.descriptor = resolveUtf8(nat.descriptorIndex as number);
        }
        break;
      }
      case TAG_NAME_AND_TYPE:
        e.name = resolveUtf8(e.nameIndex as number);
        e.descriptor = resolveUtf8(e.descriptorIndex as number);
        break;
      case TAG_METHOD_TYPE:
        e.descriptor = resolveUtf8(e.descriptorIndex as number);
        break;
      case TAG_DYNAMIC:
      case TAG_INVOKE_DYNAMIC: {
        const nat = constantPool[e.nameAndTypeIndex as number];
        if (nat) {
          e.name = resolveUtf8(nat.nameIndex as number);
          e.descriptor = resolveUtf8(nat.descriptorIndex as number);
        }
        break;
      }
      case TAG_MODULE:
      case TAG_PACKAGE:
        e.name = resolveUtf8(e.nameIndex as number);
        break;
    }
  }

  // ---- 紧接着是类级别的字段 ----
  const constantPoolEnd = offset;
  const accessFlags = readUint16(data, offset); offset += 2;
  const thisClass = readUint16(data, offset); offset += 2;
  const superClass = readUint16(data, offset); offset += 2;
  const interfacesCount = readUint16(data, offset); offset += 2;
  const interfaces: { index: number; name?: string }[] = [];
  for (let k = 0; k < interfacesCount; k++) {
    const idx = readUint16(data, offset); offset += 2;
    interfaces.push({ index: idx, name: resolveClassName(idx) });
  }

  // ---- fields ----
  const fieldsSectionStart = offset;
  const fieldsCount = readUint16(data, offset); offset += 2;
  const fields: FieldInfo[] = [];
  for (let k = 0; k < fieldsCount; k++) {
    const fStart = offset;
    const fAccess = readUint16(data, offset); offset += 2;
    const fNameIdx = readUint16(data, offset); offset += 2;
    const fDescIdx = readUint16(data, offset); offset += 2;
    const fAttrCount = readUint16(data, offset); offset += 2;
    for (let a = 0; a < fAttrCount; a++) {
      offset += 2;
      const len = readUint32(data, offset); offset += 4 + len;
    }
    fields.push({
      startByte: fStart,
      endByte: offset,
      accessFlags: fAccess,
      accessFlagsText: describeAccessFlags(fAccess, 'member'),
      nameIndex: fNameIdx,
      descriptorIndex: fDescIdx,
      name: resolveUtf8(fNameIdx),
      descriptor: resolveUtf8(fDescIdx),
      attributeCount: fAttrCount,
    });
  }
  const fieldsSectionEnd = offset;

  // ---- methods ----
  const methodsSectionStart = offset;
  const methodsCount = readUint16(data, offset); offset += 2;
  const methods: MethodInfo[] = [];
  for (let k = 0; k < methodsCount; k++) {
    const mStart = offset;
    const mAccess = readUint16(data, offset); offset += 2;
    const mNameIdx = readUint16(data, offset); offset += 2;
    const mDescIdx = readUint16(data, offset); offset += 2;
    const mAttrCount = readUint16(data, offset); offset += 2;
    for (let a = 0; a < mAttrCount; a++) {
      offset += 2;
      const len = readUint32(data, offset); offset += 4 + len;
    }
    methods.push({
      startByte: mStart,
      endByte: offset,
      accessFlags: mAccess,
      accessFlagsText: describeAccessFlags(mAccess, 'member'),
      nameIndex: mNameIdx,
      descriptorIndex: mDescIdx,
      name: resolveUtf8(mNameIdx),
      descriptor: resolveUtf8(mDescIdx),
      attributeCount: mAttrCount,
    });
  }
  const methodsSectionEnd = offset;

  // ---- class-level attributes ----
  const attributesSectionStart = offset;
  const attributesCount = readUint16(data, offset); offset += 2;
  const attributes: AttributeInfo[] = [];
  for (let a = 0; a < attributesCount; a++) {
    const attrStart = offset;
    const nameIdx = readUint16(data, offset); offset += 2;
    const len = readUint32(data, offset); offset += 4 + len;
    attributes.push({ nameIndex: nameIdx, name: resolveUtf8(nameIdx), length: len, startByte: attrStart, endByte: offset });
  }
  const attributesSectionEnd = offset;

  // ---- 拿到每个细粒度 section 的起始 offset ----
  const magicStart = 0;
  const minorStart = 4;
  const majorStart = 6;
  const cpCountStart = 8;

  const accessFlagsStart = offset;  // constantPoolEnd
  const accessFlagsEnd = offset + 2;
  const thisClassStart = accessFlagsEnd;
  const thisClassEnd = thisClassStart + 2;
  const superClassStart = thisClassEnd;
  const superClassEnd = superClassStart + 2;
  const interfacesCountStart = superClassEnd;
  const interfacesCountEnd = interfacesCountStart + 2;
  const interfacesStart = interfacesCountEnd;
  const interfacesEnd = interfacesStart + interfacesCount * 2;

  return {
    magic,
    magicHex,
    isValidMagic,
    sections: {
      magic:        { start: magicStart,      end: 4 },
      minorVersion: { start: minorStart,      end: 6 },
      majorVersion: { start: majorStart,      end: 8 },
      cpCount:      { start: cpCountStart,    end: 10 },
      constantPool: { start: constantPoolStart, end: constantPoolEnd },
      accessFlags:  { start: accessFlagsStart, end: accessFlagsEnd },
      thisClass:    { start: thisClassStart,  end: thisClassEnd },
      superClass:   { start: superClassStart, end: superClassEnd },
      interfacesCount: { start: interfacesCountStart, end: interfacesCountEnd },
      interfaces:   { start: interfacesStart, end: interfacesEnd },
      fieldsCount:  { start: fieldsSectionStart, end: fieldsSectionStart + 2 },
      fields:       { start: fieldsSectionStart + 2, end: fieldsSectionEnd },
      methodsCount: { start: methodsSectionStart, end: methodsSectionStart + 2 },
      methods:      { start: methodsSectionStart + 2, end: methodsSectionEnd },
      attributesCount: { start: attributesSectionStart, end: attributesSectionStart + 2 },
      attributes:   { start: attributesSectionStart + 2, end: attributesSectionEnd },
    },
    minorVersion,
    majorVersion,
    javaVersion: javaVersionFromMajor(majorVersion),
    constantPoolCount,
    constantPool,
    accessFlags,
    accessFlagsText: describeAccessFlags(accessFlags, 'class'),
    thisClass,
    thisClassName: resolveClassName(thisClass),
    superClass,
    superClassName: superClass === 0 ? 'none' : resolveClassName(superClass),
    interfacesCount,
    interfaces,
    fieldsCount,
    fields,
    methodsCount,
    methods,
    attributesCount,
    attributes,
  };
}

/**
 * 从 .class 字节数组中解析 this_class 对应的内部类名。
 * 若解析失败则返回 null。（保留用于兼容 decompiler.ts）
 */
export function getInternalClassName(data: Uint8Array): string | null {
  try {
    return parseClassFile(data).thisClassName ?? null;
  } catch {
    return null;
  }
}
