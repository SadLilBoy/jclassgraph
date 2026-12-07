import { decompile } from '@run-slicer/procyon';
import { unescapeJavaUnicode } from './unescapeUnicode';

export interface DecompileResult {
  internalName: string;
  java: string;
}

/**
 * 把上传的 .class 字节交给 Procyon 反编译成 .java 源码。
 *
 * 注意：这里**不再**自己调 classParser 拿 internalName——调用方（App.tsx）
 * 已经 parse 过一次了，会把 internalName 直接传进来，避免对同一个文件重复解析。
 *
 * @param internalName 调用方已经拿到的 JVM 内部类名
 * @param fileData 文件的 Uint8Array 内容
 */
export async function decompileClassFile(
  internalName: string,
  fileData: Uint8Array,
): Promise<DecompileResult> {
  // 用 Map 承载多个类的字节（当前只上传一个，但 procyon 可能需要内部类 / 父类引用）
  const store = new Map<string, Uint8Array>();
  store.set(internalName, fileData);

  const raw = await decompile(internalName, {
    source: async (name) => store.get(name) ?? null,
    // Procyon JS port 的 unicode_output_enabled 选项无效，仍会输出 \uXXXX
    // 所以这里只做反编译，后面统一用 unescapeJavaUnicode 后处理
  });

  // 后处理：把所有 \uXXXX 转义序列翻成真实 Unicode 字符
  const javaSource = unescapeJavaUnicode(raw);

  return { internalName, java: javaSource };
}

/**
 * 把 JVM 内部类名（com/example/Foo$Bar）转成顶层简单类名 Foo$Bar
 */
export function internalNameToFileName(internalName: string): string {
  const slash = internalName.lastIndexOf('/');
  const base = slash >= 0 ? internalName.slice(slash + 1) : internalName;
  return `${base}.java`;
}
