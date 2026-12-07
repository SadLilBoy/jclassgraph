/**
 * 把 Java 源码字符串里的 \uXXXX / \UXXXXXXXX 转义序列翻成真实 Unicode 字符。
 * 用于 Procyon 反编译器输出后处理，因为其 JS port 的 unicode_output_enabled
 * 选项不生效，中文始终以转义形式出现。
 *
 * 处理规则：
 *   - \uXXXX（小 u + 4 hex）→ 单字符，若为 surrogate 则和下一个 \uXXXX 配对
 *   - \UXXXXXXXX（大 U + 8 hex）→ 一个 Unicode code point
 *   - \\u / \\U 是字面量反斜杠 + u，跳过不翻
 */
export function unescapeJavaUnicode(input: string): string {
  const out: string[] = [];
  let i = 0;

  while (i < input.length) {
    if (input[i] !== '\\') {
      out.push(input[i]);
      i++;
      continue;
    }

    // 遇到反斜杠，先看下一个字符，判断是不是转义序列的起点
    const next = input[i + 1];

    // \\u / \\U —— 字面量反斜杠 + u，原样保留（Procyon 不会输出这种，但保险起见）
    if ((next === 'u' || next === 'U') && input[i - 1] === '\\') {
      // 前面那个 \\ 已经 push 进去了吗？实际上我们是逐字符扫的，还没 push
      // 但正常情况下不会出现，先保留原样
      out.push(input[i], input[i + 1]);
      i += 2;
      continue;
    }

    // \uXXXX（小写 u，4 hex）
    if (next === 'u') {
      const hex = input.slice(i + 2, i + 6);
      if (/^[0-9a-fA-F]{4}$/.test(hex)) {
        const code = parseInt(hex, 16);

        // 高代理 + 低代理 → surrogate pair → 一个真实字符
        if (
          code >= 0xd800 &&
          code <= 0xdbff &&
          input[i + 6] === '\\' &&
          input[i + 7] === 'u'
        ) {
          const hex2 = input.slice(i + 8, i + 12);
          if (/^[0-9a-fA-F]{4}$/.test(hex2)) {
            const low = parseInt(hex2, 16);
            if (low >= 0xdc00 && low <= 0xdfff) {
              // 拼成 surrogate pair
              const high = code;
              const codePoint =
                0x10000 + (high - 0xd800) * 0x400 + (low - 0xdc00);
              out.push(String.fromCodePoint(codePoint));
              i += 12;
              continue;
            }
          }
        }

        out.push(String.fromCharCode(code));
        i += 6;
        continue;
      }
    }

    // \UXXXXXXXX（大写 U，8 hex）
    if (next === 'U') {
      const hex = input.slice(i + 2, i + 10);
      if (/^[0-9a-fA-F]{8}$/.test(hex)) {
        const codePoint = parseInt(hex, 16);
        if (codePoint <= 0x10ffff && codePoint !== 0xffff) {
          out.push(String.fromCodePoint(codePoint));
          i += 10;
          continue;
        }
      }
    }

    // 其他 \X 形式（\n \t \" \\ 等）原样保留，Java 源码里本来就有
    out.push(input[i]);
    i++;
  }

  return out.join('');
}
