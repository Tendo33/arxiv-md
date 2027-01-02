/**
 * 论文里的公式常用别处没有的命令：宏包的、作者自己定义的。Obsidian 和预览页遇到一个不认识的就整条画不出来。
 * 依次试：换成通用写法 → 照网页上显示的字起名 → 按网页画出来的样子（MathML）重写。
 */
import { latexAsShown } from './mathml-to-latex.js';
import { STAND_IN } from './drawn-tex.js';

/** KaTeX 认识的命令（由 tests/tex-commands.test.js 核对） */
export const KNOWN = new Set((
  'AA AE Alpha And Bbb Bbbk Beta Big Bigg Biggl Biggm Biggr Bigl Bigm Bigr Box Bra Braket Bumpeq Cap Chi Colonapprox Coloneq Coloneqq Colonsim Complex '
  + 'Cup DOTSB DOTSI DOTSX Dagger Darr Delta Diamond Doteq Downarrow Epsilon Eqcolon Eqqcolon Eta Finv Game Gamma H Harr Huge Im Iota Join KaTeX Kappa Ket '
  + 'LARGE LaTeX Lambda Large Larr Leftarrow Leftrightarrow Lleftarrow Longleftarrow Longleftrightarrow Longrightarrow Lrarr Lsh Mu N Nu O OE Omega Omicron '
  + 'Overrightarrow P Phi Pi Pr Psi R Rarr Re Reals Rho Rightarrow Rrightarrow Rsh S Set Sigma Subset Supset Tau TeX TextOrMath Theta Uarr Uparrow '
  + 'Updownarrow Upsilon Vdash Vert Vvdash Xi Z Zeta aa above acute ae alef alefsym aleph allowbreak alpha amalg angl angle angln approx approxcolon '
  + 'approxcoloncolon approxeq arccos arcctg arcsin arctan arctg arg argmax argmin ast asymp atop backepsilon backprime backsim backsimeq '
  + 'backslash bar barwedge bcancel because begin begingroup beta beth between bf bgroup big bigcap bigcirc bigcup bigg biggl biggm biggr bigl bigm bigodot '
  + 'bigoplus bigotimes bigr bigsqcup bigstar bigtriangledown bigtriangleup biguplus bigvee bigwedge binom blacklozenge blacksquare blacktriangle '
  + 'blacktriangledown blacktriangleleft blacktriangleright blue blueA blueB blueC blueD blueE bm bmod bold boldsymbol bot bowtie boxdot boxed boxminus '
  + 'boxplus boxtimes bra brace brack braket breve bull bullet bumpeq c cal cancel cap cdot cdotp cdots centerdot '
  + 'cfrac ch char check checkmark chi choose circ circeq circlearrowleft circlearrowright circledR circledS circledast circledcirc circleddash clap clubs '
  + 'clubsuit cnums colon colonapprox coloncolon coloncolonapprox coloncolonequals coloncolonminus coloncolonsim coloneq coloneqq colonequals colonminus '
  + 'colonsim color colorbox complement cong coprod copyright cos cosec cosh cot cotg coth cr csc ctg cth cup curlyeqprec curlyeqsucc curlyvee curlywedge '
  + 'curvearrowleft curvearrowright dArr dag dagger daleth darr dashleftarrow dashrightarrow dashv dbinom dblcolon ddag ddagger ddddot dddot ddot ddots '
  + 'def deg degree delta det dfrac diagdown diagup diamond diamonds diamondsuit digamma dim displaystyle div divideontimes dot doteq doteqdot dotplus dots '
  + 'dotsb dotsc dotsi dotsm dotso dotsx doublebarwedge doublecap doublecup downarrow downdownarrows downharpoonleft downharpoonright edef egroup ell emph '
  + 'empty emptyset end endgroup enskip enspace epsilon eqcirc eqcolon eqqcolon eqsim eqslantgtr eqslantless equalscolon equalscoloncolon equiv errmessage '
  + 'eta eth exist exists exp expandafter fallingdotseq fbox fcolorbox flat footnotesize forall frac frak frown futurelet gamma gcd gdef ge genfrac geq '
  + 'geqq geqslant gets gg ggg gggtr gimel global gnapprox gneq gneqq gnsim goldA goldB goldC goldD goldE grave gray grayA grayB grayC grayD grayE grayF '
  + 'grayG grayH grayI green greenA greenB greenC greenD greenE gt gtrapprox gtrdot gtreqless gtreqqless gtrless gtrsim gvertneqq hArr harr hat hbar hbox '
  + 'hdashline hearts heartsuit hline hom hookleftarrow hookrightarrow hphantom href hskip hslash hspace htmlClass htmlData htmlId htmlStyle huge i '
  + 'iff iiint iint image imageof imath impliedby implies in includegraphics inf infin infty injlim int intercal intop iota isin it j jmath '
  + 'kaBlue kaGreen kappa ker kern ket lArr lBrace lVert lambda land lang langle large larr lbrace lbrack lceil ldotp ldots le leadsto left leftarrow '
  + 'leftarrowtail leftharpoondown leftharpoonup leftleftarrows leftrightarrow leftrightarrows leftrightharpoons leftrightsquigarrow leftthreetimes leq '
  + 'leqq leqslant lessapprox lessdot lesseqgtr lesseqqgtr lessgtr lesssim let lfloor lg lgroup lhd lim liminf limits limsup ll llap llbracket llcorner lll '
  + 'llless lmoustache ln lnapprox lneq lneqq lnot lnsim log long longleftarrow longleftrightarrow longmapsto longrightarrow looparrowleft looparrowright '
  + 'lor lozenge lparen lq lrArr lrarr lrcorner lt ltimes lvert lvertneqq maltese mapsfrom mapsto maroonA maroonB maroonC maroonD maroonE mathbb mathbf '
  + 'mathbin mathcal mathchoice mathclap mathclose mathellipsis mathfrak mathinner mathit mathllap mathnormal mathop mathopen mathord mathpunct '
  + 'mathreflectbox mathrel mathring mathrlap mathrm mathscr mathsf mathsfit mathsterling mathstrut mathtt max measuredangle medspace message mho mid '
  + 'middle min mintA mintB mintC minuscolon minuscoloncolon minuso mkern mod models mp mskip mu multimap nLeftarrow nLeftrightarrow nRightarrow nVDash '
  + 'nVdash nabla natnums natural ncong ne nearrow neg negmedspace negthickspace negthinspace neq newcommand newline nexists ngeq ngeqq ngeqslant ngtr ni '
  + 'nleftarrow nleftrightarrow nleq nleqq nleqslant nless nmid nobreak nobreakspace noexpand nolimits nonumber normalsize not notag notin notni nparallel '
  + 'nprec npreceq nrightarrow nshortmid nshortparallel nsim nsubseteq nsubseteqq nsucc nsucceq nsupseteq nsupseteqq ntriangleleft ntrianglelefteq '
  + 'ntriangleright ntrianglerighteq nu nvDash nvdash nwarrow o odot oe oiiint oiint oint omega omicron ominus operatorname operatornamewithlimits oplus '
  + 'orange ordinarycolon origof oslash otimes over overbrace overbracket overgroup overleftarrow overleftharpoon overleftrightarrow overline '
  + 'overlinesegment overrightarrow overrightharpoon overset owns parallel partial perp phantom phase phi pi pink pitchfork plim plusmn pm pmb pmod pod '
  + 'pounds prec precapprox preccurlyeq preceq precnapprox precneqq precnsim precsim prime prod projlim propto providecommand psi purple purpleA purpleB '
  + 'purpleC purpleD purpleE qquad quad r rArr rBrace rVert raisebox rang rangle rarr ratio rbrace rbrack rceil real reals red redA redB redC redD redE '
  + 'reflectbox relax renewcommand restriction rfloor rgroup rhd rho right rightarrow rightarrowtail rightharpoondown rightharpoonup rightleftarrows '
  + 'rightleftharpoons rightrightarrows rightsquigarrow rightthreetimes risingdotseq rlap rm rmoustache rparen rq rrbracket rtimes rule rvert '
  + 'scriptscriptstyle scriptsize scriptstyle sdot searrow sec sect set setminus sf sh sharp shortmid shortparallel show sigma sim simcolon simcoloncolon '
  + 'simeq sin sinh sixptsize small smallfrown smallint smallsetminus smallsmile smash smile sout space spades spadesuit sphericalangle sqcap sqcup sqrt '
  + 'sqsubset sqsubseteq sqsupset sqsupseteq square ss stackrel star sub sube subset subseteq subseteqq subsetneq subsetneqq substack succ succapprox '
  + 'succcurlyeq succeq succnapprox succneqq succnsim succsim sum sup supe supset supseteq supseteqq supsetneq supsetneqq surd swarrow tag tan tanh tau '
  + 'tbinom tealA tealB tealC tealD tealE text textasciicircum textasciitilde textbackslash textbar textbardbl textbf textbraceleft textbraceright '
  + 'textcircled textcolor textcopyright textdagger textdaggerdbl textdegree textdollar textellipsis textemdash textendash textgreater textit textless '
  + 'textmd textnormal textquotedblleft textquotedblright textquoteleft textquoteright textregistered textrm textsf textsterling textstyle texttt '
  + 'textunderscore textup tfrac tg th therefore theta thetasym thickapprox thicksim thickspace thinspace tilde times tiny tmspace to top triangle '
  + 'triangledown triangleleft trianglelefteq triangleq triangleright trianglerighteq tt twoheadleftarrow twoheadrightarrow u uArr uarr ulcorner underbar '
  + 'underbrace underbracket undergroup underleftarrow underleftrightarrow underline underlinesegment underrightarrow underset unlhd unrhd uparrow '
  + 'updownarrow upharpoonleft upharpoonright uplus upsilon upuparrows urcorner url utilde v vDash varDelta varGamma varLambda varOmega varPhi varPi varPsi '
  + 'varSigma varTheta varUpsilon varXi varepsilon varinjlim varkappa varliminf varlimsup varnothing varphi varpi varprojlim varpropto varrho '
  + 'varsigma varsubsetneq varsubsetneqq varsupsetneq varsupsetneqq vartheta vartriangle vartriangleleft vartriangleright varvdots vcentcolon vcenter vdash '
  + 'vdots vec vee veebar verb vert vphantom wedge weierp widecheck widehat widetilde wp wr xLeftarrow xLeftrightarrow xRightarrow xcancel xdef '
  + 'xhookleftarrow xhookrightarrow xi xleftarrow xleftequilibrium xleftharpoondown xleftharpoonup xleftrightarrow xleftrightharpoons xlongequal xmapsto '
  + 'xrightarrow xrightequilibrium xrightharpoondown xrightharpoonup xrightleftarrows xrightleftharpoons xtofrom xtwoheadleftarrow xtwoheadrightarrow yen '
  + 'zeta '
).trim().split(' '));
// ar5iv-math.js 的 cleanLatexFormula、drawn-tex.js 会处理的
const CLEANED_LATER = new Set(('bm mathds mathbbm mbox textsc nicefrac definecolor color textcolor pgfstrokecolor pgfsetcolor pgfsetfillcolor '
  + 'eqref ref autoref cref Cref label diag Tr tr rank sign sgn argmax argmin qed ignorespaces footnotesize scriptsize tiny small normalsize '
  + 'large Large LARGE huge Huge bigskip medskip smallskip begin end left right middle arraystretch').split(' '));

const GREEK = 'alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|varpi|rho|varrho|sigma|varsigma|tau|upsilon|phi|varphi|chi|psi|omega';
const SAME = {
  // siunitx 的单位
  SIUnitSymbolAngstrom: '\\text{Å}', SIUnitSymbolDegree: '{}^{\\circ}', SIUnitSymbolCelsius: '{}^{\\circ}\\mathrm{C}', SIUnitSymbolMicro: '\\mu', SIUnitSymbolOhm: '\\Omega',
  SIUnitSymbolArcminute: '{}^{\\prime}', SIUnitSymbolArcsecond: '{}^{\\prime\\prime}',
  // 天文：太阳，和写在小数点上的度分秒
  sun: '\\odot', farcs: '.\\!\\!^{\\prime\\prime}', farcm: '.\\!\\!^{\\prime}', fdg: '.\\!\\!^{\\circ}', arcsec: '^{\\prime\\prime}', arcmin: '^{\\prime}',
  // physics
  gradient: '\\nabla', grad: '\\nabla', differential: '\\mathrm{d}', imaginary: '\\operatorname{Im}', real: '\\operatorname{Re}', divergence: '\\nabla\\cdot', curl: '\\nabla\\times', laplacian: '\\nabla^{2}',
  // 字体和符号
  mathbbl: '\\mathbb', mathbbx: '\\mathbb', '@vec': '\\vec', bigsqcap: '\\mathop{\\sqcap}', iiiint: '\\iint\\!\\!\\iint', idotsint: '\\int\\!\\cdots\\!\\int',
  nonscript: '', linebreak: '', nolinebreak: '', penalty: '',
};
const bare = (tex) => tex.replace(/(?<!\\)\$/g, '').trim();
/** 转了角度的符号：斜箭头表示升降，竖起来的等号是 ∥ */
function turned(angle, tex) {
  const symbol = tex.replace(/^\{(.*)\}$/, '$1').trim();
  if (/^\\(?:long)?rightarrow$/.test(symbol) && Math.abs(angle) >= 10 && Math.abs(angle) <= 80) return angle > 0 ? '\\nearrow ' : '\\searrow ';
  return symbol === '=' && Math.abs(angle) === 90 ? '\\| ' : `{${tex}}`;
}

/** \makebox 里只有一个上标：同位素的质量数（¹⁵N），没写就是空的。别的内容照旧看网页画成什么 */
function raisedOnly(tex) {
  const raised = /^\s*\^\{\\text\{([^{}]*)\}\}\s*$/.exec(tex);
  if (!raised) return null;
  return raised[1].trim() ? `{}^{${/^\d+$/.test(raised[1]) ? raised[1] : `\\text{${raised[1]}}`}}` : '';
}

const WITH_OPTIONS = new Set(['mathmakebox', 'makebox', 'scalebox', 'rotatebox']); // 参数之间可以夹 [选项]
/** 带参数的：第一项是参数个数 */
const WITH_ARGUMENTS = {
  outerproduct: [2, (a, b) => `\\left|${a}\\right\\rangle\\left\\langle ${b}\\right|`],
  innerproduct: [2, (a, b) => `\\left\\langle ${a}\\middle|${b}\\right\\rangle`],
  expectationvalue: [1, (a) => `\\left\\langle ${a}\\right\\rangle`],
  evaluated: [1, (a) => `\\left.${a}\\right|`],
  absolutevalue: [1, (a) => `\\left|${a}\\right|`],
  commutator: [2, (a, b) => `\\left[${a},${b}\\right]`],
  anticommutator: [2, (a, b) => `\\left\\{${a},${b}\\right\\}`],
  quantity: [1, (a) => `\\left\\{${a}\\right\\}`],
  cancelto: [2, (to, a) => `\\cancel{${a}}^{${to}}`],
  underaccent: [2, (under, a) => `\\underset{${under}}{${a}}`],
  textsuperscript: [1, (a) => `^{\\text{${a}}}`],
  mathmakebox: [1, (a) => `{${a}}`],
  makebox: [1, (a) => raisedOnly(a)],
  scalebox: [2, (size, a) => `{${bare(a)}}`],
  rotatebox: [2, (angle, a) => turned(parseFloat(angle), bare(a))],
  ce: [1, (a) => (/[-=<>^]/.test(a.replace(/\^\{[^{}]*\}/g, '')) ? null : `\\mathrm{${a.replace(/([A-Za-z)])(\d+)/g, '$1_{$2}')}}`)],
};

function groupAt(tex, from) {
  let at = from;
  while (tex[at] === ' ' || tex[at] === '\n') at += 1;
  if (tex[at] !== '{') return null;
  let depth = 0;
  for (let i = at; i < tex.length; i += 1) {
    if (tex[i] === '\\') i += 1;
    else if (tex[i] === '{') depth += 1;
    else if (tex[i] === '}' && (depth -= 1) === 0) return { inside: tex.slice(at + 1, i), end: i + 1 };
  }
  return null;
}

/** 宏包的命令换成到处都认的写法 */
export function withCommonCommands(tex) {
  let out = '';
  let last = 0;
  const command = /\\\\|\\([a-zA-Z@]+)/g;
  for (let m = command.exec(tex); m; m = command.exec(tex)) {
    const name = m[1];
    let to = null;
    let end = command.lastIndex;
    if (name && Object.hasOwn(WITH_ARGUMENTS, name)) {
      const [count, write] = WITH_ARGUMENTS[name];
      const args = [];
      while (args.length < count) {
        const option = WITH_OPTIONS.has(name) ? /^(?:\s*\[[^\]]*\])*/.exec(tex.slice(end))[0].length : 0;
        const group = groupAt(tex, end + option);
        if (!group) break;
        args.push(withCommonCommands(group.inside));
        end = group.end;
      }
      if (args.length === count) to = write(...args);
      else if (name === 'quantity' && /^\s*[([|]/.test(tex.slice(end))) to = '';
    } else if (name && Object.hasOwn(SAME, name)) {
      to = SAME[name];
      if (name === 'linebreak' || name === 'nolinebreak') end += /^(?:\s*\[\d\])?/.exec(tex.slice(end))[0].length;
      if (name === 'penalty') end += /^(?:\s*-?\d{3,})?/.exec(tex.slice(end))[0].length;
    } else if (name) {
      const greek = new RegExp(`^(up|Up)(${GREEK})$`).exec(name); // upgreek 的直立希腊字母
      if (greek) to = `\\${greek[1] === 'Up' ? greek[2][0].toUpperCase() + greek[2].slice(1) : greek[2]}`;
    }
    if (to === null) continue;
    out += tex.slice(last, m.index) + to;
    if (/\\[a-zA-Z]+$/.test(out) && /[a-zA-Z]/.test(tex[end] || '')) out += ' ';
    last = end;
    command.lastIndex = end;
  }
  return withCommonShapes(out + tex.slice(last));
}

function withCommonShapes(tex) {
  let out = tex
    .replace(/\\(left|right|[bB]igg?[lr]?)\s*\\(ll|rr)bracket(?![a-zA-Z])/g, (_, size, side) => { // ⟦ ⟧ 不能跟在 \left 后面
      const bracket = side === 'll' ? '[' : ']';
      return `\\${size}${bracket}\\!\\${size}${bracket}`;
    })
    .replace(/\\(?:text|mbox)\{\s*\\boldmath\s*(?:\{\}\s*)?(?:\{\s*\$([^$]+)\$\s*\}|\$([^$]+)\$|([^{}\\$]+))\s*\}/g, (_, grouped, math, text) => `\\boldsymbol{${grouped || math || text}}`)
    .replace(/\\(?:un)?boldmath(?![a-zA-Z])(?:\{\})?\s*/g, '')
    .replace(/\\([a-zA-Z]+)(?=@)/g, (all, name) => (KNOWN.has(name) ? `${all} ` : all))
    .replace(/(\\begin\{array\}\s*(?:\[[^\]]*\]\s*)?)\{((?:[^{}]|\{[^{}]*\})*)\}/g, (_, begin, columns) => `${begin}{${columns.replace(/[@!><]\{[^{}]*\}/g, '')}}`);
  if (/\\aligned(?![a-zA-Z])/.test(out)) out = `${out.replace(/\\aligned(?![a-zA-Z])/g, '\\begin{aligned}').replace(/\\endaligned(?![a-zA-Z])/g, '\\end{aligned}')}${/\\endaligned/.test(out) ? '' : '\\end{aligned}'}`;
  if (!/\\end\{forest\}/.test(out)) out = out.replace(/\\begin\{forest\}/g, STAND_IN); // 树画不出来，网页也没留下内容
  return out;
}

/** 网页自己没排好的：漏出来的内部标记，连着两个上标 */
const BROKEN = /\\backslash|OPEN|CLOSE|\^\{(?:[^{}]|\{[^{}]*\})*\}\^/;

/** 照搬会让整条公式画不出来的命令 */
export function unknownCommands(tex) {
  return [...new Set(Array.from(tex.matchAll(/\\\\|\\([a-zA-Z@]+)/g), (m) => m[1]))].filter((name) => name && !KNOWN.has(name) && !CLEANED_LATER.has(name) && !name.startsWith('lx@'));
}

/** 作者的命令只是一个名字（\rng 显示成 range）：一个不认识的命令，对上一个源码里没写过的词 */
function named(tex, names, mathEl) {
  if (names.length !== 1) return null;
  const at = new RegExp(`\\\\${names[0]}(?![a-zA-Z@])`, 'g');
  const words = Array.from(mathEl.querySelectorAll('mi'), (mi) => mi.textContent.trim().normalize('NFKD')).filter((word) => /^\p{L}{2,}$/u.test(word));
  const written = new Set(tex.replace(at, ' ').match(/[a-zA-Z]+/g));
  const fresh = [...new Set(words)].filter((word) => !written.has(word)).join('\\,');
  if (!/^(?:\p{L}+|arg\\,(?:max|min))$/u.test(fresh) || /^\s*\{/.test(tex.slice(tex.search(at) + names[0].length + 1))) return null;
  const word = `\\operatorname${fresh.includes(',') ? '*' : ''}{${fresh}}`;
  return tex.replace(new RegExp(`([_^]\\s*)?${at.source}`, 'g'), (_, script) => (script ? `${script}{${word}}` : word));
}

/**
 * @param {string} tex 公式源码
 * @param {Element} mathEl 网页上的这条公式
 */
export function withKnownCommands(tex, mathEl) {
  const common = withCommonCommands(tex);
  const names = unknownCommands(common);
  if (!names.length) return common;
  const byName = named(common, names, mathEl);
  if (byName) return byName;
  if (!mathEl.querySelector('merror, mtable') && !/\$/.test(common)) {
    const shown = latexAsShown(mathEl);
    if (shown && !BROKEN.test(shown)) return shown;
  }
  // 网页自己也没认出来：留下命令的名字，别的部分照常显示
  return common.replace(/\\\\|\\([a-zA-Z@]+)/g, (all, name) => (names.includes(name) ? `\\operatorname{${name.replace(/@/g, '')}}` : all));
}
