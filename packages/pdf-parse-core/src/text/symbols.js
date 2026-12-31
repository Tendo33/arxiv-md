// Word 的公式用 Symbol 字体，文字层里是私用区编码（U+F061 是 α），原样留着就是一串方块。按 Adobe Symbol 编码换回正常字符。
// 大括号、积分号的上中下几段只留一段，其余去掉。
const LOW = ' !∀#∃%&∋()∗+,−./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_\u203eαβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}∼';
const HIGH = '€ϒ′≤⁄∞ƒ▪♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…\0\0↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓◊⟨®©™∑(\0\0[\0\0{\0\0\0\0⟩∫\0\0\0)\0\0]\0\0}\0\0';

export const unicodeOf = (text) => text.replace(/[\uf020-\uf0fe]/g, (c) => {
  const code = c.charCodeAt(0) - 0xf000;
  const found = code < 0x7f ? LOW[code - 0x20] : HIGH[code - 0xa0];
  return !found || found === '\0' ? '' : found;
});
