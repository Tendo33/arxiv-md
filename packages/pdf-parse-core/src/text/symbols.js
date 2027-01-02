// Word 的公式用 Symbol 字体，文字层里是私用区编码（U+F061 是 α），原样留着就是一串方块。按 Adobe Symbol 编码换回正常字符。
// 大括号、积分号的上中下几段只留一段，其余去掉。
const LOW = ' !∀#∃%&∋()∗+,−./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_\u203eαβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}∼';
const HIGH = '€ϒ′≤⁄∞ƒ▪♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…\0\0↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓◊⟨®©™∑(\0\0[\0\0{\0\0\0\0⟩∫\0\0\0)\0\0]\0\0}\0\0';

export const unicodeOf = (text) => text.replace(/[\uf020-\uf0fe]/g, (c) => {
  const code = c.charCodeAt(0) - 0xf000;
  const found = code < 0x7f ? LOW[code - 0x20] : HIGH[code - 0xa0];
  return !found || found === '\0' ? '' : found;
});

// TeX 的公式字体常常没带字符对照表，取出来是字体里的编号（ϵ 是 \x0f）。编号的含义是固定的。
const at = (from, chars) => Object.fromEntries([...chars].map((c, i) => [from + i, c]).filter(([, c]) => c !== ' '));
const TEX = [
  [/^(?:CMMI|LMMathItalic|MTMI)/i, at(0x0b, 'αβγδϵζηθικλμνξπρστυϕχ')],
  [/^(?:CMSY|LMMathSymbols|MTSY|txsy)/i, at(0, '−·×∗÷⋄±∓⊕⊖⊗⊘⊙ ◦•≍≡⊆⊇≤≥⪯⪰∼≈⊂⊃≪≫≺≻')],
  [/^(?:CMEX|LMMathExtension|MTEX|txex)/i, { ...at(0, '()[]'), ...at(8, '{}'), ...at(0x10, '()()') }],
];
// 大求和号、大括号在这套字体里占着字母的位置：取出来是「X」「!」
const BIG_FONT = /^(?:CMEX|LMMathExtension)/i;
const BIG = { P: '∑', X: '∑', Q: '∏', Y: '∏', R: '∫', Z: '∫', '!': ')', p: '√', q: '√', r: '√', s: '√' };
const bigSign = (it) => (BIG_FONT.test(it.font || '') ? it.str.replace(/[PXQYRZ!p-s]/g, (c) => BIG[c]) : it.str);
const ODD = /[\p{Cc}\ue000-\uf8ff\ufffd]/u;
const ODDS = new RegExp(ODD.source, 'gu');

// 连字：有的期刊的字体把 ff、fi 放在自己的编号上，「effects」就成了「e▯ects」。填哪个能成词，就是哪个
const LIGATURES = {
  ff: /^(in|co|di)?(effect|differ|offer|afford|affect|suffer|staff|buffer|cutoff|off$|diffus|effort|tradeoff)/i,
  fi: /^(un|re|in|pre)?(find|first|signific|insignific|defin|identif|specif|config|confi[dr]|field|benefi|scientif|fi(t|x|ve|gure|nal|lter|ne)|classif|modif|artific)/i,
  fl: /^(in|re|con)?(flow|flex|fluctu|fluor|fluid|influ|reflect|conflict|inflam|flat)/i,
  ffi: /^(in)?(effici|offici|suffici|insuffici|difficul|coeffici|affini|affili|office|effica)/i,
  ffl: /^(afflu|afflict|baffl|shuffl|reshuffl|effluen)/i,
  Th: /^(the|this|that|these|those|there|then|they|thus|though|through|three|theor)/i,
};

function ligaturesOf(pages) {
  const words = new Map();
  for (const p of pages) for (const it of p.items || []) {
    if (!it?.str || !ODD.test(it.str)) continue;
    for (const [w] of it.str.matchAll(/[A-Za-z]*[\p{Cc}\ue000-\uf8ff][A-Za-z]+/gu)) {
      const c = w.match(ODD)[0];
      if (!words.has(c)) words.set(c, []);
      words.get(c).push(w);
    }
  }
  const found = new Map();
  for (const [c, list] of words) {
    const [[best, n], [, second]] = Object.entries(LIGATURES).map(([lig, known]) => [lig, list.filter((w) => known.test(w.replace(c, lig))).length]).sort((a, b) => b[1] - a[1]);
    if (n >= 2 && n > second * 2) found.set(c, best);
  }
  return found;
}

/** 大括号的上中下几段：显示不出来，但占着位置，分列时要用，写出来时才去掉 */
export const shownOnly = (text) => text.replace(/[\uf8e5-\uf8ff]/g, '');

// 也有把 ffi 放在「ÿ」的编号上的：「diÿculty」。填回去能成词才换，真的 ÿ 不动
const asFfi = (str) => (str.includes('ÿ') ? str.replace(/[A-Za-z]*ÿ[a-z]+/g, (w) => { const whole = w.replace('ÿ', 'ffi'); return LIGATURES.ffi.test(whole) ? whole : w; }) : str);

/** 认不出的编号：能换成正常字符的换掉，剩下的（画线用的字体）去掉 */
export function readable(pages) {
  const ligatures = ligaturesOf(pages);
  const mend = (it) => {
    const [, map] = TEX.find(([font]) => font.test(it.font || '')) || [];
    return { ...it, str: it.str.replace(ODDS, (c) => map?.[c.charCodeAt(0)] ?? ligatures.get(c) ?? (/[\uf8e5-\uf8ff]/.test(c) ? c : c < ' ' && !map ? ' ' : '')) };
  };
  return pages.map((p) => ({ ...p, items: (p.items || []).map((it) => {
    if (!it || typeof it.str !== 'string') return it;
    const sign = { ...it, str: asFfi(bigSign(it)) };
    return ODD.test(sign.str) ? mend(sign) : sign;
  }) }));
}
