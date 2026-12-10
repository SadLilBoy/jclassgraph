/**
 * .class 文件格式验证器。
 * 模拟 JVM 类加载 Loading 阶段的 "文件格式验证" 过程。
 *
 * 参考：JVM Spec 17 / Ch. 4.1, 4.9
 * https://docs.oracle.com/javase/specs/jvms/se17/html/jvms-4.html
 */

// ---------- 常量 ----------
const MAGIC = 0xcafebabe;

const TAG_RANGE = { MIN: 1, MAX: 20 };
const LEGAL_TAGS = new Set([1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 20]);

// Long / Double 占 2 个槽
const WIDE_TAGS = new Set([5, 6]);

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

// 可被 bootstrapMethodAttrIndex 引用的属性名（简化：Code 之外有 BootstrapMethods）
const BOOTSTRAP_ATTR = 'BootstrapMethods';

// JVM 支持的 major 版本范围（Java 1.2 ~ Java 21）
const MIN_MAJOR = 46;
const MAX_MAJOR = 65;

// ---------- 工具 ----------
function readU1(buf: Uint8Array, off: number): number {
  return buf[off];
}
function readU2(buf: Uint8Array, off: number): number {
  return ((buf[off] << 8) | buf[off + 1]) >>> 0;
}
function readU4(buf: Uint8Array, off: number): number {
  return ((buf[off] << 24) | (buf[off + 1] << 16) | (buf[off + 2] << 8) | buf[off + 3]) >>> 0;
}

// ---------- 验证结果类型 ----------

export type Severity = 'pass' | 'warn' | 'error';

export interface ValidationStep {
  id: string;
  label: string;        // 步骤名称，如 "Magic Number"
  description: string;  // 详细描述，如 "检查文件头 4 字节是否为 0xCAFEBABE"
  severity: Severity;
  message: string;      // 结果文本，如 "magic = 0xCAFEBABE ✓" 或 "magic = 0xDEADBEEF ✗"
  offset?: number;       // 问题在文件中的 byte offset
  fix?: string;          // 建议修复方案
}

export interface ValidationReport {
  fileName: string;
  byteSize: number;
  overallPass: boolean;
  overallWarn: boolean;
  steps: ValidationStep[];
  version?: { major: number; minor: number; javaLabel: string };
  cpCount?: number;
}

function javaLabelFromMajor(major: number): string {
  if (major >= 52) return `Java ${major - 44}`;
  if (major === 51) return 'Java 7';
  if (major === 50) return 'Java 6';
  if (major === 49) return 'Java 5';
  if (major === 48) return 'Java 1.4';
  return `pre-Java 5 (major=${major})`;
}

// ---------- 验证主流程 ----------

export function validateClassFile(data: Uint8Array, fileName = '<.class>'): ValidationReport {
  const steps: ValidationStep[] = [];
  let offset = 0;

  // ---- 1. 文件大小 ----
  if (data.length < 10) {
    steps.push({
      id: 'size',
      label: '文件大小',
      description: '.class 文件至少需要 10 字节（magic + version + cp_count）',
      severity: 'error',
      message: `文件仅 ${data.length} 字节，远小于最小合法大小`,
      offset: 0,
      fix: '请确认上传的确实是 .class 文件，或检查文件是否损坏/截断',
    });
    return finalize(steps, fileName, data.length, null, null);
  }

  // ---- 2. Magic Number ----
  const magic = readU4(data, 0);
  offset = 4;
  if (magic === MAGIC) {
    steps.push({
      id: 'magic',
      label: 'Magic Number',
      description: '检查文件头 4 字节是否为固定值 0xCAFEBABE',
      severity: 'pass',
      message: `magic = 0x${magic.toString(16).toUpperCase().padStart(8, '0')} ✓`,
    });
  } else {
    steps.push({
      id: 'magic',
      label: 'Magic Number',
      description: '检查文件头 4 字节是否为固定值 0xCAFEBABE',
      severity: 'error',
      message: `magic = 0x${magic.toString(16).toUpperCase().padStart(8, '0')} ✗ (应为 0xCAFEBABE)`,
      offset: 0,
      fix: '文件被篡改、压缩、或并非合法的 .class 格式',
    });
    return finalize(steps, fileName, data.length, null, null);
  }

  // ---- 3. 版本号 ----
  const minor = readU2(data, offset); offset += 2;
  const major = readU2(data, offset); offset += 2;
  const javaLabel = javaLabelFromMajor(major);
  const versionOk = major >= MIN_MAJOR && major <= MAX_MAJOR;
  steps.push({
    id: 'version',
    label: '类版本号',
    description: '检查 major/minor 是否在 JVM 支持范围内（major 46~65，对应 Java 2~21）',
    severity: versionOk ? 'pass' : 'warn',
    message: `major=${major}, minor=${minor} → ${javaLabel}${versionOk ? '' : '（当前 JVM 可能不支持）'}`,
  });

  // ---- 4. Constant Pool ----
  const cpCount = readU2(data, offset); offset += 2;
  steps.push({
    id: 'cp_count',
    label: '常量池数量',
    description: '常量池索引从 1 开始，最大 65535（实际条目数 = cp_count-1）',
    severity: cpCount >= 1 && cpCount <= 65535 ? 'pass' : 'error',
    message: `constant_pool_count = ${cpCount}${cpCount > 1 ? `（实际 ${cpCount - 1} 个条目）` : ''}`,
  });

  const cp: { tag: number; start: number; end: number; refs: { kind: string; idx: number }[]; bootstrapIdx?: number }[] = [];
  let i = 1;
  while (i < cpCount && offset < data.length) {
    const entryStart = offset;
    const tag = readU1(data, offset++);

    if (tag < TAG_RANGE.MIN || tag > TAG_RANGE.MAX || !LEGAL_TAGS.has(tag)) {
      steps.push({
        id: `cp_tag_${i}`,
        label: `常量池条目 #${i} Tag`,
        description: `合法 tag 范围 1~20，当前 = ${tag}`,
        severity: 'error',
        message: `常量池索引 ${i}: tag=${tag} 不在合法范围内`,
        offset: entryStart,
        fix: '文件损坏或被截断，请重新编译源文件',
      });
      break; // tag 错了后面也没法解析
    }

    const refs: { kind: string; idx: number }[] = [];
    let bootstrapIdx: number | undefined;

    switch (tag) {
      case 1: { // UTF8
        const len = readU2(data, offset); offset += 2;
        if (offset + len > data.length) {
          steps.push({
            id: `cp_utf8_${i}`,
            label: `常量池条目 #${i} UTF-8`,
            description: 'UTF8 条目长度不能越过文件尾部',
            severity: 'error',
            message: `长度 ${len} 字节超出文件范围 (剩余 ${data.length - offset} 字节)`,
            offset: entryStart,
            fix: '文件被截断或损坏',
          });
          offset = data.length; break;
        }
        offset += len;
        break;
      }
      case 3: case 4: offset += 4; break;
      case 5: case 6: offset += 8; break;
      case TAG_CLASS: { refs.push({ kind: 'Utf8(name)', idx: readU2(data, offset) }); offset += 2; break; }
      case TAG_STRING: { refs.push({ kind: 'Utf8(string)', idx: readU2(data, offset) }); offset += 2; break; }
      case TAG_FIELDREF: case TAG_METHODREF: case TAG_INTERFACE_METHODREF: {
        refs.push({ kind: 'Class', idx: readU2(data, offset) }); offset += 2;
        refs.push({ kind: 'NameAndType', idx: readU2(data, offset) }); offset += 2;
        break;
      }
      case TAG_NAME_AND_TYPE: {
        refs.push({ kind: 'Utf8(name)', idx: readU2(data, offset) }); offset += 2;
        refs.push({ kind: 'Utf8(desc)', idx: readU2(data, offset) }); offset += 2;
        break;
      }
      case TAG_METHOD_HANDLE: {
        const kind = readU1(data, offset); offset += 1;
        if (kind < 1 || kind > 9) {
          steps.push({
            id: `cp_mh_${i}`,
            label: `常量池条目 #${i} MethodHandle`,
            description: 'reference_kind 必须为 1~9',
            severity: 'warn',
            message: `reference_kind=${kind} 不在 1~9 范围内`,
            offset: entryStart,
          });
        }
        refs.push({ kind: 'Methodref/InterfaceMethodref/Fieldref/InvokeDynamic', idx: readU2(data, offset) }); offset += 2;
        break;
      }
      case TAG_METHOD_TYPE: { refs.push({ kind: 'Utf8(desc)', idx: readU2(data, offset) }); offset += 2; break; }
      case TAG_DYNAMIC: case TAG_INVOKE_DYNAMIC: {
        bootstrapIdx = readU2(data, offset); offset += 2;
        refs.push({ kind: 'NameAndType', idx: readU2(data, offset) }); offset += 2;
        break;
      }
      case TAG_MODULE: case TAG_PACKAGE: { refs.push({ kind: 'Utf8(name)', idx: readU2(data, offset) }); offset += 2; break; }
      default: offset += 1; // 保守跳过
    }

    const entryEnd = offset;
    cp[i] = { tag, start: entryStart, end: entryEnd, refs, bootstrapIdx };

    if (WIDE_TAGS.has(tag)) {
      cp[i + 1] = { tag: -1, start: entryStart, end: entryEnd, refs: [] }; // 占位 Long/Double 占第二槽
      i += 2;
    } else {
      i++;
    }
  }

  // 常量池引用校验
  for (let j = 1; j < cpCount; j++) {
    const e = cp[j];
    if (!e || e.tag === -1) continue;
    for (const ref of e.refs) {
      if (ref.idx === 0 || ref.idx >= cpCount) {
        steps.push({
          id: `cp_ref_${j}_${ref.idx}`,
          label: `常量池条目 #${j} 引用合法性`,
          description: `所有索引必须落在 [1, constant_pool_count) 范围内`,
          severity: 'error',
          message: `条目 #${j} (tag=${e.tag}) 引用索引 ${ref.idx} 越界 [1, ${cpCount - 1}]`,
          offset: e.start,
          fix: '文件损坏或被篡改',
        });
      } else {
        const target = cp[ref.idx];
        if (target && target.tag === -1) {
          steps.push({
            id: `cp_ref_wide_${j}_${ref.idx}`,
            label: `常量池条目 #${j} 引用冲突`,
            description: '不能引用 Long/Double 占的第二槽（这些槽是保留的）',
            severity: 'error',
            message: `条目 #${j} 引用 #${ref.idx}，但该槽被一个 ${cp.find((_, k) => cp[k] && cp[k].tag === 5) ? 'Long' : 'Double'} 占用`,
            offset: e.start,
          });
        }
      }
    }
  }

  // ---- 5. 类头部字段 ----
  if (offset + 8 > data.length) {
    steps.push({
      id: 'header_truncated',
      label: '类头部完整性',
      description: 'access_flags、this_class、super_class、interfaces_count 至少需要 8 字节',
      severity: 'error',
      message: `剩余 ${data.length - offset} 字节，不足以解析类头部`,
      offset,
      fix: '文件在常量池之后被截断',
    });
    return finalize(steps, fileName, data.length, { major, minor, javaLabel }, cpCount);
  }

  const accessFlags = readU2(data, offset); offset += 2;
  const thisClass = readU2(data, offset); offset += 2;
  const superClass = readU2(data, offset); offset += 2;
  const interfacesCount = readU2(data, offset); offset += 2;

  // accessFlags 矛盾检查
  const isInterface = (accessFlags & 0x0200) !== 0;
  const isAbstract = (accessFlags & 0x0400) !== 0;
  const isFinal = (accessFlags & 0x0010) !== 0;
  const isSuper = (accessFlags & 0x0020) !== 0;
  if (isInterface && isFinal) {
    steps.push({
      id: 'flags_interface_final',
      label: 'Access Flags 一致性',
      description: 'interface 类不能同时标记 final',
      severity: 'error',
      message: `flags=0x${accessFlags.toString(16).padStart(4, '0')}: 同时设置 ACC_INTERFACE + ACC_FINAL`,
      offset: offset - 8,
    });
  }
  if (isFinal && isAbstract) {
    steps.push({
      id: 'flags_final_abstract',
      label: 'Access Flags 一致性',
      description: 'final 和 abstract 不能同时设置',
      severity: 'error',
      message: `flags=0x${accessFlags.toString(16).padStart(4, '0')}: 同时设置 ACC_FINAL + ACC_ABSTRACT`,
      offset: offset - 8,
    });
  }
  if (isInterface && !isAbstract) {
    steps.push({
      id: 'flags_interface_no_abstract',
      label: 'Access Flags 一致性',
      description: 'Java 8 之前的接口隐式 abstract；Java 9+ 不强制',
      severity: 'warn',
      message: `flags=0x${accessFlags.toString(16).padStart(4, '0')}: interface 未显式设置 abstract`,
      offset: offset - 8,
    });
  }
  if (!isSuper) {
    steps.push({
      id: 'flags_no_super',
      label: 'Access Flags',
      description: 'ACC_SUPER 指示是否对 invokespecial 进行新语义解析。Java 1.1+ 编译器应设置此位',
      severity: major >= 50 ? 'warn' : 'pass',
      message: `flags=0x${accessFlags.toString(16).padStart(4, '0')}: 缺少 ACC_SUPER (0x0020)，Java 1.1+ 编译器默认应该设置`,
      offset: offset - 8,
    });
  }

  // this_class
  if (thisClass === 0 || thisClass >= cpCount || cp[thisClass]?.tag !== TAG_CLASS) {
    steps.push({
      id: 'this_class',
      label: 'this_class',
      description: '必须是常量池中一个有效的 CONSTANT_Class 索引',
      severity: 'error',
      message: `this_class = ${thisClass}${cp[thisClass] ? `(tag=${cp[thisClass].tag}，应为 ${TAG_CLASS})` : '(越界)'}`,
      offset: offset - 6,
      fix: '文件损坏',
    });
  } else {
    steps.push({
      id: 'this_class_ok',
      label: 'this_class',
      description: '指向 CONSTANT_Class',
      severity: 'pass',
      message: `this_class = #${thisClass} ✓`,
    });
  }

  // super_class
  if (superClass !== 0 && (superClass >= cpCount || cp[superClass]?.tag !== TAG_CLASS)) {
    steps.push({
      id: 'super_class',
      label: 'super_class',
      description: '必须为 0（表示无父类）或有效的 CONSTANT_Class 索引',
      severity: 'error',
      message: `super_class = ${superClass}${cp[superClass] ? `(tag=${cp[superClass].tag}，应为 ${TAG_CLASS})` : '(越界)'}`,
      offset: offset - 4,
    });
  } else {
    steps.push({
      id: 'super_class_ok',
      label: 'super_class',
      description: '指向 CONSTANT_Class 或为 0',
      severity: 'pass',
      message: superClass === 0 ? 'super_class = 0（无父类）' : `super_class = #${superClass} ✓`,
    });
  }

  // interfaces
  const ifaceEnd = offset + interfacesCount * 2;
  if (ifaceEnd > data.length) {
    steps.push({
      id: 'interfaces_truncated',
      label: 'interfaces 数组完整性',
      description: 'interfaces_count * 2 字节内所有索引必须在文件范围内',
      severity: 'error',
      message: `预计到 offset ${ifaceEnd}，文件仅 ${data.length} 字节`,
      offset,
      fix: '文件被截断',
    });
    return finalize(steps, fileName, data.length, { major, minor, javaLabel }, cpCount);
  }
  const badIface: number[] = [];
  for (let k = 0; k < interfacesCount; k++) {
    const idx = readU2(data, offset); offset += 2;
    if (idx === 0 || idx >= cpCount || cp[idx]?.tag !== TAG_CLASS) {
      badIface.push(idx);
    }
  }
  if (badIface.length) {
    steps.push({
      id: 'interfaces_bad',
      label: 'interfaces[]',
      description: '每个接口索引都必须是有效的 CONSTANT_Class',
      severity: 'error',
      message: `无效接口索引: ${badIface.join(', ')}`,
      offset: ifaceEnd - interfacesCount * 2,
    });
  } else {
    steps.push({
      id: 'interfaces_ok',
      label: 'interfaces[]',
      description: `${interfacesCount} 个接口，均为有效 CONSTANT_Class 引用`,
      severity: 'pass',
      message: interfacesCount === 0 ? '无接口' : `${interfacesCount} 个接口 ✓`,
    });
  }

  // ---- 6. fields section ----
  const fieldsCount = readU2(data, offset); offset += 2;
  for (let k = 0; k < fieldsCount; k++) {
    offset += 6; // access_flags + name_index + descriptor_index
    const attrCount = readU2(data, offset); offset += 2;
    for (let a = 0; a < attrCount; a++) {
      offset += 2;
      const attrLen = readU4(data, offset); offset += 4;
      offset += attrLen;
    }
  }

  // ---- 7. methods section ----
  const methodsCount = readU2(data, offset); offset += 2;
  for (let k = 0; k < methodsCount; k++) {
    offset += 6;
    const attrCount = readU2(data, offset); offset += 2;
    for (let a = 0; a < attrCount; a++) {
      offset += 2;
      const attrLen = readU4(data, offset); offset += 4;
      offset += attrLen;
    }
  }

  // ---- 8. class-level attributes + bootstrap reference ----
  const attrStart = offset;
  const attributesCount = readU2(data, offset); offset += 2;
  let bootstrapFound = false;
  for (let a = 0; a < attributesCount; a++) {
    const nameIdx = readU2(data, offset); offset += 2;
    const attrLen = readU4(data, offset); offset += 4;
    const attrEnd = offset + attrLen;
    if (attrEnd > data.length) {
      steps.push({
        id: `attr_${a}`,
        label: `类属性 #${a + 1} 长度`,
        description: `属性末尾不能越过文件边界`,
        severity: 'error',
        message: `属性长度 ${attrLen} + 偏移 ${offset} = ${attrEnd} > 文件长度 ${data.length}`,
        offset: attrStart,
        fix: '文件被截断或属性长度字段被篡改',
      });
      offset = data.length; break;
    }
    // 尝试解析属性名（UTF8）看是不是 BootstrapMethods
    try {
      if (nameIdx > 0 && nameIdx < cpCount) {
        const entry = cp[nameIdx];
        if (entry && entry.tag === 1) {
          const utf8Bytes = data.subarray(entry.start + 2, entry.end);
          const name = new TextDecoder('utf-8', { fatal: false }).decode(utf8Bytes);
          if (name === BOOTSTRAP_ATTR) bootstrapFound = true;
        }
      }
    } catch { /* 忽略，仅用于补充信息 */ }
    offset += attrLen;
  }

  // Dynamic / InvokeDynamic 需要 BootstrapMethods 属性
  let dynamicEntryCount = 0;
  for (let j = 1; j < cpCount; j++) {
    const e = cp[j];
    if (e && (e.tag === TAG_DYNAMIC || e.tag === TAG_INVOKE_DYNAMIC)) dynamicEntryCount++;
  }
  if (dynamicEntryCount > 0 && !bootstrapFound) {
    steps.push({
      id: 'bootstrap_missing',
      label: 'BootstrapMethods 属性',
      description: '常量池存在 Dynamic/InvokeDynamic 条目，必须有 BootstrapMethods 属性',
      severity: 'warn',
      message: `发现 ${dynamicEntryCount} 个 Dynamic/InvokeDynamic 条目，但未找到 BootstrapMethods`,
    });
  }

  // ---- 9. 文件长度一致性 ----
  if (offset === data.length) {
    steps.push({
      id: 'length_exact',
      label: '文件长度一致性',
      description: '完整解析后 offset 应正好等于文件长度',
      severity: 'pass',
      message: `offset=${offset} == length=${data.length} ✓`,
    });
  } else if (offset < data.length) {
    steps.push({
      id: 'length_overflow',
      label: '文件长度一致性',
      description: '解析完毕后还有未消费的尾部字节',
      severity: 'warn',
      message: `offset=${offset}, 剩余 ${data.length - offset} 字节未被解析`,
      offset,
      fix: '文件尾部可能有额外填充数据（JVM 会忽略）',
    });
  } else {
    steps.push({
      id: 'length_underflow',
      label: '文件长度一致性',
      description: '解析时越过了文件边界',
      severity: 'error',
      message: `offset=${offset} > length=${data.length}，文件被截断`,
      offset: data.length,
      fix: '文件损坏或下载不完整',
    });
  }

  return finalize(steps, fileName, data.length, { major, minor, javaLabel }, cpCount);
}

function finalize(
  steps: ValidationStep[],
  fileName: string,
  byteSize: number,
  version: { major: number; minor: number; javaLabel: string } | null,
  cpCount: number | null,
): ValidationReport {
  const overallPass = steps.every((s) => s.severity !== 'error');
  const overallWarn = steps.some((s) => s.severity === 'warn');
  return {
    fileName,
    byteSize,
    overallPass,
    overallWarn: overallPass && overallWarn, // 有 warn 但没 error
    steps,
    version: version ?? undefined,
    cpCount: cpCount ?? undefined,
  };
}
