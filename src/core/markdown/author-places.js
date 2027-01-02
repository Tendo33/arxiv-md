/**
 * 作者的单位。网页把它们收在每位作者名下，或者和名字排在同一格里；以前整个删掉，AI 和以后翻笔记的人都不知道作者是哪里的。
 * 这里写成作者下面的一行「Affiliations: 1 …; 2 …」，编号跟在名字后面。对不上人的时候只列单位，不编号：宁可少说，不说错。
 */
import { PLACE, looksLikeName } from '../converter/paper-authors.js';

const flat = (text) => text.replace(/\s+/g, ' ').trim();
const UP = '\ue001'; // 上标的两头
const DOWN = '\ue002';
const MARKED = /\ue001([^\ue002]*)\ue002/g;
const MARKS = '*∗⋆†‡§¶⋄♦♠♣♯#';
const EMAIL = /[({[]*[^\s@{}<>]*\{[^{}]*\}\s*@\s*[\w.-]+\w|[^\s@,;:(){}<>]+\s?@\s?[\w-]+(?:\.[\w-]+)+[)}\]]*/g;
const MATH_MARKS = { dagger: '†', ddagger: '‡', ast: '∗', star: '⋆', diamond: '⋄', S: '§', P: '¶', sharp: '♯', clubsuit: '♣', spadesuit: '♠' };
const ORGANISATION = /\b(?:Group|Labs?|Inc|Team|Company|Health|Systems|Hospital|Technolog\w+|Cloud|Robotics|Kong|York|City|Province|States|Kingdom|Korea|Arabia|Africa|Zealand|Francisco|Angeles|Republic)\b/;
/** 混在单位里、其实不是单位的：代码地址、ORCID、通讯作者的字样、模板没填的字 */
const LINK = /(?:(?:[\p{L}&]+ ){0,3}\p{L}+\s*:\s*)?https?:\/\/[^\s,;]+/gu;
const ASIDES = [/[,.]?\s*\bORCID(?: iD)?:?\s*[\dX-]{19}/gi, /^Corresponding author address:\s*/i, /,?\s*(?:Correspondence|Corresponding author|E-?mails?)\b\s*(?:to|:)?[^,]*$/i, /\b(?:organization|addressline|city|postcode|state|country)=/g];
const UNFILLED = /^(?:affiliations?|(?:corresponding author )?e-?mail address|\(?version \d+\)?)$/i;
/** 「Seattle, WA, USA」「5 av. Le Chatelier, …」：是上一条单位的地址 */
const TOWN = /^\p{Lu}[\p{L} .]+, [A-Z]{2}(?: \d{5}(?:-\d+)?)?(?:,|$)/u;
const STREET = /^\d+ \p{L}/u;
const REMARK = /\b(?:equal(?:ly)?\b.*contribut|contribut\w*\b.*equal|core contributor|correspond|project lead|co-?first|work (?:was )?done|internship|alphabetical)/i;

/** 「1\dagger」「{}^{*}1」这样只装着编号的公式，写成「1†」「*1」 */
const plainMark = (tex) => {
  const text = tex.replace(/\\([A-Za-z]+)/g, (whole, name) => MATH_MARKS[name] || whole).replace(/[{}^\s]|\\[,;]/g, '');
  return new RegExp(`^[\\d,a-z${MARKS}]{1,8}$`).test(text) ? text : '';
};

/** 作者栏里的上标只当记号用：斜体、粗体、公式都拿掉 */
function plainMarks(doc, box) {
  box.querySelectorAll('math').forEach((math) => {
    const text = plainMark(math.getAttribute('alttext') || '');
    if (!text) return;
    if (math.closest('sup')) { math.replaceWith(text); return; }
    const sup = doc.createElement('sup');
    sup.textContent = text;
    math.replaceWith(sup);
  });
  box.querySelectorAll('sup:not(.ltx_note_mark)').forEach((sup) => {
    if (sup.querySelector('a, math, img')) return;
    sup.textContent = flat(sup.textContent);
    let before = sup.previousSibling;
    if (before?.nodeType === 3 && /^\d/.test(sup.textContent)) before.data = before.data.trimEnd();
    if (before?.nodeType === 3 && !before.data) { before.remove(); before = sup.previousSibling; }
    if (before?.nodeName === 'SUP' && !before.querySelector('*') && /\w$/.test(before.textContent) && /^\w/.test(sup.textContent)) {
      sup.textContent = `${before.textContent},${sup.textContent}`;
      before.remove();
    }
  });
}

/** 一格内容变成一行一行的字，上标两头留着记号 */
function linesOf(el) {
  const copy = el.cloneNode(true);
  copy.querySelectorAll('.ltx_contact_name, .ltx_note, svg, img, .ltx_role_orcid, annotation, annotation-xml').forEach((x) => x.remove());
  copy.querySelectorAll('math').forEach((x) => x.replaceWith(plainMark(x.getAttribute('alttext') || '') || x.textContent));
  copy.querySelectorAll('sup').forEach((x) => x.replaceWith(`${UP}${flat(x.textContent)}${DOWN}`));
  copy.querySelectorAll('br, .ltx_break').forEach((x) => x.replaceWith('\n'));
  copy.querySelectorAll('.ltx_p, .ltx_tr').forEach((x) => { x.prepend('\n'); x.append('\n'); });
  return copy.textContent.split('\n');
}
const wordsOf = (el) => linesOf(el).map(flat).filter(Boolean);

const joined = (lines) => lines.reduce((all, line) => (all ? `${all}${/(?:[,;:–-]|(?:^|\s)\p{Ll}+)$/u.test(all) ? '' : ','} ${line}` : line), '');
const isMark = (mark) => new RegExp(`^[\\d,a-z${MARKS}\\s]{0,8}$`).test(mark);
const commas = (text) => text.split(',').length - 1;

/** 单位的几行：多数是一个地址折了行；每行都是完整的一条时，各算各的 */
function joinedPlaces(lines) {
  const entries = [];
  for (const line of lines) {
    const last = entries.at(-1);
    const fresh = last && commas(last) >= 2 && commas(line) >= 2 && !/,$/.test(last) && PLACE.test(line.split(' ').slice(0, 4).join(' '));
    if (!last || fresh) entries.push(line); else entries[entries.length - 1] = joined([last, line]);
  }
  return entries.join(`${UP}${DOWN}`);
}

/** 没有排成上标的编号：「*甲大学, †乙大学」「1. 甲大学 2. 乙大学」 */
const raised = (text) => (/^1\. \p{Lu}/u.test(text) ? text.replace(/(?:^|(?<=[\p{L}.)]\s?))(\d)\. (?=\p{Lu})/gu, `${UP}$1${DOWN}`) : text)
  .replace(/([*∗†‡§¶]+)\s*(?=(?:Indicates|Denotes|Equal|Corresponding|These|Work)\b)/g, `${UP}$1${DOWN}`)
  .replace(/(^|[\s,;])([*∗†‡§¶]+)\s*(?=\p{Lu})/gu, `$1${UP}$2${DOWN}`);
const clean = (text) => flat(text.replace(MARKED, ' ').replace(/;/g, ',').replace(/ · /g, ', ').replace(/&[\\&]+&/g, '&')).replace(/(?:\s*,)+(?=\s*(?:,|$))/g, '').replace(/^[\s,.:]+|[\s,.:]+$/g, '').replace(/ ,/g, ',');

/** 「¹甲大学, ²乙大学」拆成一条一条，各带自己的编号；没有编号就是一条 */
function entriesOf(text) {
  const entries = [];
  let mark = '';
  let from = 0;
  const push = (to) => {
    const words = clean(text.slice(from, to));
    if (/\p{L}{2}/u.test(words)) entries.push({ mark, words });
  };
  for (const found of text.matchAll(MARKED)) {
    if (!isMark(found[1])) continue;
    push(found.index);
    mark = found[1].replace(/\s+/g, '');
    from = found.index + found[0].length;
  }
  push(text.length);
  return entries;
}

const notNames = (line) => /^(?:\ue001|\d\.?\s?\p{Lu})/u.test(line) || PLACE.test(line) || line.replace(EMAIL, '').trim() === '' || /^https?:/.test(line);
const allNames = (line) => {
  const parts = line.replace(MARKED, ',').split(/,|;|&|\band\b/).map(flat).filter(Boolean);
  return parts.length > 0 && parts.every(looksLikeName);
};

/** 同一行里名字在前、单位在后：「Gabriel Synnaeve†Meta AI」「Daya Guo¹ ¹DeepSeek-AI, ²…」「Xun TangRice University」 */
function splitLine(line) {
  const cuts = [
    /^(.*?\ue002)\s*(\ue001\d[^\ue002]*\ue002\s*\p{Lu}.*)$/u,
    /^(.*\p{Ll}\ue001[^\ue002]*\ue002)(\p{Lu}[^,\ue001]*)$/u,
    /^(\p{Lu}\p{Ll}+ \p{Lu}\p{Ll}+)(\p{Lu}\p{Ll}+ .*)$/u,
    /^(\D*\p{Ll})(\d\. ?\p{Lu}.*)$/u,
  ];
  for (const cut of cuts) {
    const found = cut.exec(line);
    if (found && PLACE.test(found[2])) return [found[1], found[2]];
  }
  return [line, ''];
}

/** 名字那一格里混着单位：把名字留下，其余的拿出来。认不准就一个字不动 */
function takeFromName(doc, person) {
  const lines = wordsOf(person);
  if (!lines.length) return [];
  const names = [];
  const rest = [];
  for (const line of lines) {
    if (rest.length) {
      if (allNames(line) && !PLACE.test(line)) return []; // 一格里并排几个人，各带各的单位
      rest.push(line);
    } else if (!notNames(line) || (splitLine(line)[1] && (!names.length || allNames(splitLine(line)[0])))) {
      const [name, place] = splitLine(line);
      // 一个人，下一行不是人名：多半是单位，只是名字里没有「大学」这样的字
      if (names.length === 1 && allNames(names[0]) && !/[,&\ue001]/.test(names[0]) && !allNames(line)) { rest.push(line); continue; }
      names.push(name);
      if (place) rest.push(place);
    } else rest.push(line);
  }
  const startsWithNote = Array.from(person.childNodes).find((node) => node.textContent.trim())?.nodeType === 1 && person.querySelector('.ltx_note') && rest.every((line) => PLACE.test(line)); // 角标后面只有单位
  const blocks = person.querySelector('.ltx_p') && names.length === 1; // 名字单独成段，会把作者行断开
  if ((!rest.length && !blocks) || (!names.length && !/^\ue001/.test(rest[0]) && !startsWithNote)) return [];
  const notes = Array.from(person.querySelectorAll('.ltx_note'));
  const nodes = joined(names.map((line) => line.replace(/^[\s,]+|[\s,]+$/g, '')).filter(Boolean)).split(/(\ue001[^\ue002]*\ue002)/).filter(Boolean).map((part) => {
    if (!part.startsWith(UP)) return doc.createTextNode(part);
    const sup = doc.createElement('sup');
    sup.textContent = part.slice(1, -1);
    return sup;
  });
  person.replaceChildren(...nodes, ...notes);
  return rest;
}

const key = (words) => words.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** 在作者栏里的单位、邮箱被删掉之前调用 */
export function gatherPlaces(doc) {
  const box = doc.querySelector('.ltx_authors');
  if (!box) return;
  plainMarks(doc, box);
  const people = []; // { el, places: [单位的序号] }
  const places = []; // { mark, words }
  const remarks = new Map(); // 说明 → 说的是谁
  const emails = [];
  const links = new Set();
  let unsure = false; // 说不准哪个单位是谁的
  const remark = (words, who = '') => {
    if (!remarks.has(words)) remarks.set(words, []);
    if (who && !remarks.get(words).includes(who)) remarks.get(words).push(who);
  };
  /** 一段单位文字 → 这位作者名下的几条；地址并进上一条 */
  const everyone = Array.from(box.querySelectorAll('.ltx_personname'), (el) => flat(el.textContent)).join('\n');
  const read = (text, own) => {
    for (const { mark, words: raw } of entriesOf(raised(text))) {
      if (UNFILLED.test(raw)) continue;
      if (REMARK.test(raw) && !PLACE.test(raw)) { remark(`${UP}${mark}${DOWN}${raw}`); continue; }
      (raw.match(LINK) || []).forEach((link) => links.add(link));
      const words = clean(ASIDES.reduce((all, aside) => all.replace(aside, ''), raw.replace(LINK, ' ')))
        .replace(/^([^,]{4,40}),\s*/, (whole, who) => (looksLikeName(who) && everyone.includes(who) ? '' : whole)); // 「Ada Lovelace, Department of …」
      if (!/\p{L}{2}/u.test(words) || /[{}]/.test(words) || UNFILLED.test(words) || (looksLikeName(words) && everyone.includes(words))) continue; // 邮箱的半截、模板里没填的、又写了一遍的名字
      if (/^[\w-]+(?:\.[\w-]+)+\/\S+$/.test(words)) links.add(words);
      else if (own.length && !mark && (TOWN.test(words) || (STREET.test(words) && !PLACE.test(words)))) own.at(-1).words += `, ${words}`;
      else own.push({ mark, words });
    }
  };
  const numberOf = ({ mark, words }) => {
    const at = places.findIndex((place) => key(place.words) === key(words) && place.mark === mark);
    return at < 0 ? places.push({ mark, words }) - 1 : at;
  };
  const drop = (creator) => {
    if (creator.previousElementSibling?.matches('.ltx_author_before')) creator.previousElementSibling.remove();
    creator.remove();
  };

  for (const creator of box.querySelectorAll('.ltx_creator')) {
    const person = creator.querySelector('.ltx_personname');
    const own = [];
    const rest = person ? takeFromName(doc, person) : [];
    if (rest.length) {
      emails.push(...(rest.join(' ').match(EMAIL) || []));
      read(joinedPlaces(rest.map((line) => flat(line.replace(/\bE-?mails?:\s*/gi, '').replace(EMAIL, ' '))).filter((line) => /[\p{L}\d]/u.test(line))), own);
    }
    const name = person ? flat(linesOf(person).join(' ').replace(MARKED, '')) : '';
    if (people.at(-1)?.own.length && /^(?:&\s*)?[A-Z]{3,}$/.test(name)) { read(name.replace('&', ''), people.at(-1).own); drop(creator); continue; } // 单位的缩写排成了一位作者
    if (name && !name.replace(EMAIL, '').trim()) { emails.push(...name.match(EMAIL)); drop(creator); continue; } // 邮箱排成了一位作者
    if (/[,;&·⋅]|\\cdot|\band\b/.test(name.replace(/^and\s+/, ''))) unsure = true;
    const contacts = Array.from(creator.querySelectorAll('.ltx_author_notes .ltx_contact'));
    contacts.forEach((contact, at) => {
      const role = /\bltx_role_([\w-]+)/.exec(contact.getAttribute('class') || '')?.[1] || '';
      if (!/^(?:affiliation|address|correspondent|note|contribution)$/.test(role)) return;
      // 几个单位排在一行，中间只空了一大格
      const lines = linesOf(contact).map((line) => flat(line.replace(/[\u2002\u2003]+|\u00a0{3,}/g, `${UP}${DOWN}`))).filter((line) => line && line !== `${UP}${DOWN}`);
      const text = joined(lines);
      if (!text) return;
      if (role === 'affiliation' || role === 'address') {
        const bare = clean(text);
        const between = own.length && contacts[at + 1] && PLACE.test(own.at(-1).words) && PLACE.test(contacts[at + 1].textContent) && !ORGANISATION.test(bare);
        if ((contact.querySelector('.ltx_font_bold') || between) && /^\p{Lu}\p{Ll}+(?: \p{Lu}\.)? \p{Lu}[\p{L}-]+$/u.test(bare) && looksLikeName(bare)) { // 又一位作者，模板把他排成了单位
          person.normalize();
          if (person.lastChild?.nodeType === 3) person.lastChild.data = person.lastChild.data.trimEnd();
          person.append(`, ${bare}`);
          unsure = true;
          return;
        }
        const listed = bare.split(', ');
        if (listed.length > 1 && listed.every((one) => looksLikeName(one) && !ORGANISATION.test(one))) return; // 一串人名排成了单位：说不准是谁，不写成单位
        read(joinedPlaces(lines.map((line) => flat(line.replace(EMAIL, ' ').replace(/^[\s,;]+$/, ''))).filter((line) => /[\p{L}\d]/u.test(line))), own);
        return;
      }
      if (text.startsWith(UP)) { read(text, own); return; }
      const words = clean(text);
      if (!words) return;
      if (PLACE.test(words) && !REMARK.test(words)) { read(text.replace(EMAIL, ' '), own); return; }
      if (role !== 'correspondent') remark(words, name);
      else if (/^corresponding author/i.test(words) || words === name) remark('Corresponding author', name);
      else remark(`Corresponding author: ${words}`);
    });
    if (!name && people.length) { // 单位另起一格，没说是哪几位的
      people.at(-1).own.push(...own);
      unsure = true;
    }
    if (name || !people.length) people.push({ person: person || creator, name, own });
    if (!name && rest.length) drop(creator);
  }
  people.forEach((one) => { one.places = [...new Set(one.own.map(numberOf))]; });

  // 有的作者没写单位：多半是几个人共用一个，网页只记在最后一位名下。这时不说谁是哪里的
  const marked = places.some(({ mark }) => mark) || people.some(({ person }) => Array.from(person.querySelectorAll('sup:not(.ltx_note_mark)')).some((sup) => /\d/.test(sup.textContent)));
  const digits = new Set(people.flatMap(({ person }) => Array.from(person.querySelectorAll('sup:not(.ltx_note_mark)'))).flatMap((sup) => sup.textContent.match(/\d+/g) || []));
  // 作者自己编了号，单位按顺序排着、只是没写号
  if (digits.size > 1 && digits.size === places.length && places.every(({ mark }, i) => !mark && digits.has(String(i + 1)))) places.forEach((place, i) => { place.mark = String(i + 1); });
  const numbered = !unsure && !marked && places.length > 1 && people.length > 1 && people.every((one) => one.places.length);
  if (numbered) {
    people.forEach((one) => {
      const sup = doc.createElement('sup');
      sup.textContent = one.places.map((at) => at + 1).sort((a, b) => a - b).join(',');
      const note = one.person.querySelector('.ltx_note');
      while (one.person.lastChild?.nodeType === 3 && !one.person.lastChild.data.trim()) one.person.lastChild.remove();
      if (one.person.lastChild?.nodeType === 3) one.person.lastChild.data = one.person.lastChild.data.trimEnd();
      if (note) note.before(sup); else one.person.append(sup);
    });
  }

  const raise = (p, text) => text.split(/(\ue001[^\ue002]*\ue002)/).filter(Boolean).forEach((part) => {
    if (!part.startsWith(UP)) { p.append(part); return; }
    const mark = part.slice(1, -1);
    if (!/[\da-z]/.test(mark)) { p.append(mark ? `${mark} ` : ''); return; }
    const sup = doc.createElement('sup');
    sup.textContent = mark;
    p.append(sup, ' ');
  });
  const row = (fill) => {
    const p = doc.createElement('p');
    p.className = 'ltx_p arxivmd-places';
    fill(p);
    return p;
  };
  const rows = [];
  if (places.length) {
    rows.push(row((p) => {
      p.append('Affiliations: ');
      places.forEach(({ mark, words }, i) => {
        if (i) p.append('; ');
        const label = mark || (numbered ? String(i + 1) : '');
        raise(p, `${label ? `${UP}${label}${DOWN}` : ''}${words}`);
      });
    }));
  }
  const said = Array.from(remarks, ([words, who]) => (who.length && who.length < people.length ? (words === 'Corresponding author' ? `${words}: ${who.join(', ')}` : `${words} (${who.join(', ')})`) : words));
  if (emails.length) said.push(`Email: ${[...new Set(emails)].join(', ')}`);
  if (said.length || links.size) {
    rows.push(row((p) => {
      raise(p, said.join(' · '));
      [...links].forEach((link, i) => {
        const [, label = '', href] = /^(.*?)(\S+)$/.exec(link);
        p.append(i || said.length ? ' · ' : '', label);
        if (!/^https?:/.test(href)) { p.append(href); return; }
        const a = doc.createElement('a');
        a.setAttribute('href', href);
        a.textContent = href;
        p.append(a);
      });
    }));
  }
  rows.push(...marksExplained(doc, box));
  box.after(...rows);
}

/** 「† Core contributors. ∗ Meta AI」写成了没有引用点的脚注，网页把它放进了引言里 */
function marksExplained(doc, box) {
  const used = new Set(Array.from(box.querySelectorAll('sup')).flatMap((sup) => Array.from(sup.textContent)).filter((mark) => MARKS.includes(mark)));
  const first = doc.querySelector('.ltx_section');
  const found = [];
  for (const note of doc.querySelectorAll('.ltx_role_footnotetext')) {
    const section = note.closest('.ltx_section, .ltx_appendix, .ltx_bibliography');
    if (section && section !== first) break;
    const copy = (note.querySelector('.ltx_note_content') || note).cloneNode(true);
    copy.querySelectorAll('.ltx_note_mark, .ltx_note_type, .ltx_tag_note').forEach((x) => x.remove());
    copy.querySelectorAll('math').forEach((math) => { math.replaceWith(plainMark(math.getAttribute('alttext') || '') || math.textContent); });
    copy.querySelectorAll('sup, .ltx_text').forEach((x) => { if (Array.from(flat(x.textContent)).every((mark) => MARKS.includes(mark))) x.replaceWith(flat(x.textContent)); });
    const text = flat(copy.textContent);
    if (!text || !MARKS.includes(text[0]) || !used.has(text[0])) continue;
    const p = doc.createElement('p');
    p.className = 'ltx_p arxivmd-places';
    p.append(...copy.childNodes);
    note.remove();
    found.push(p);
  }
  return found;
}
