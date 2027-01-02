# Changelog

This file records release notes and documentation-visible changes to the repository.

For current product behavior, prefer `README.md` (中文), `README_en.md` (English), and the files under `docs/`, because historical release notes may describe older workflows.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/), and this project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Popup: with “More” unfolded, the questions and the box for your own question stay in view without scrolling, also when a long result is shown. The Tab key goes from “More” to what it unfolded, and only then to “Recent”. If you left it open last time and there is no room for it now, it waits folded.
- Preview page: with text selected, one press of Tab reaches “Ask about this”; Shift+Tab goes back with the selection kept, Esc puts it away. It used to stand behind every link in the rest of the text, more than 150 presses in a long paper.
- The quote of what you are asking about shows formulas as they read, with real subscripts, instead of `$d_{k}$`. What goes to the AI still has the TeX.
- The guide after installing shows what a question copies, before you ask one: the question, a few real lines of the example page with a formula or a figure from it, and the note about what was left out. The README shows the same.
- Closing the AI tab the moment it opens no longer stops the copy button of the preview page from saying “Copy again”.
- Ask again about the same note without sending it twice. While the AI tab you were taken to is still open, the next question goes back to that tab and brings only the parts it has not been given; “Bring all again” starts a new chat with the full text. Works from the popup, the page button and the preview page, for the ready questions, your own, and a selected passage. The browser remembers numbers standing for the parts, never the text, and forgets them when it closes.
- Notes say where the authors work. arXiv pages list it, but exports dropped it without a word. Now a line under the authors reads “Affiliations: ¹ NVIDIA; ² Tsinghua University”, with the same numbers behind the names, so you and the AI know who is from where. When the page does not say whose affiliation it is, they are listed without numbers. Who contributed equally and who is the corresponding author is written there too. Papers exported again differ in these lines.
- Names no longer run into what follows them: “Alexander Uhl1” is “Alexander Uhl” with a raised 1, “Gabriel Synnaeve†Meta AI” is the name and the affiliation apart, and what the marks after the names mean stands under the authors instead of in the middle of the introduction.
- The guide that opens after installing now has a step for asking an AI: pick the AI you use, ask once, and the step is ticked off. Before, it only taught saving. The popup, the page button and the preview also mention, five times at most and never after you have done it, that you can ask about one passage by selecting it.
- Ask about one passage from two more places. Open the popup while text is selected on the page and it asks about that passage; in the preview page, select text and click “Ask about this” next to it. “Ask about all” goes back. Formulas in the passage reach the AI as their source.
- Preview page: far fewer long formulas have to be slid sideways. Rows aligned at “=” that are wider than the page become lines that wrap, a factor or a sentence inside a formula can go on below, and the number beside a formula is no longer covered. Formulas that fit look as before, and exported notes do not change.
- Preview page: addresses in the references are quiet now. “https://doi.org/10.1016/…” was underlined in colour in every entry; now it is one small grey line without “https://”, very long ones end in “…”. It still opens with a click, shows in full when you point at it, and is copied whole. Long lists of affiliations or authors at the top are folded behind “Show all 10”, so the abstract is on the first screen. Exported notes do not change.
- Ask about one passage. Select text in an arXiv HTML paper or abstract, then “Ask AI” on the page button or “Ask AI about the selection” in the right-click menu. The AI gets the passage, its source, the whole section it stands in, the abstract and the references it cites, not the entire paper. “Ask about all” goes back to the paper.
- PDFs: every figure says where it stands, “**Figure 2** (PDF p. 7)”, as tables and formulas already did, so you and the AI know where to look. In the preview these pages are links that open the PDF right there.
- The facts on the first page of a paper are written out under the authors: conference, journal, DOI (as a link), code and homepage, affiliations, funding. They used to hide behind a bare row of marks (“[^note-1][^note-2]…”) that did not say what each one was. Page headers, ISBNs and template text nobody filled in are left out.
- Author names read as printed: no “GiannoneMichele Lenza”, “SimonJohansson” or “Tao Li , Jiaxing Xu” any more, people set side by side are separated by commas, a list printed twice appears once, and a paper name drawn as a logo is written in the title.
- Diagrams say what points where. The words of a flow chart or commutative diagram used to be a plain list; now they read “A —f→ B —g→ C”, so an AI that gets the note can follow the arrows. Names that occur twice are numbered, dashed arrows say so. Where even one arrow of a diagram is not clear, the words stay a list. Words broken over several lines stay on one line.
- Preview page: “Smith et al., 2020” can be clicked too. In papers whose references have no numbers, the reference is found by its first author and year and opens right there. Exported notes do not change.
- PDFs: links laid over words keep working. Appendix downloads, model and code repositories, “online supplemental file” open from the note instead of being plain words.
- PDFs: references get the links the PDF carries. “[CrossRef]” and “[PubMed]” open the article, and a reference with no address printed ends with its DOI. Addresses that were set with gaps (“h t t ps : // d o i. org/…”) are whole again.
- Preview page: click “[12]” in the text to read that reference right there; Esc or a click elsewhere closes it. Works for footnotes, [1–3], raised numbers and (1, 2). Footnotes that are only an address or one word no longer vanish from the preview. Exported notes do not change.
- PDFs: “Author affiliations”, “Author details”, “ORCID iDs” and a few more statements at the end of BMJ and BMC papers are sections of their own, no longer the tail of the conclusion or of “Competing interests”. Exported notes of such PDFs gain these headings; the text is the same.
- Preview page: acknowledgements, funding, ethics and similar statements at the end of a paper share one row in the outline. One click leaves them all out; open the row to choose among them. “Main text only” no longer leaves out chapters such as Conclusions or Data collection that happen to stand under a statement, and recognises more kinds of statements.
- Preview page: references are easier to look up. Numbers stand in a column of their own, entries sit closer together, and the addresses printed in them open with a click. Short numbers in tables (“42 (36.8)”) stay on one line where there is room. Exported notes do not change.
- Text read from a PDF: fewer tables with their rows mixed up. Groups with their name halfway between the rows (“Gender”: Female, Male; before and after) used to be squeezed into one row, so a number no longer matched its name. Tables that stopped halfway are read to their end, a cell that goes on in the next line (“875/1307 vs.”, “0.41,”) stays one cell, and page footers no longer end up as table rows.
- Text read from a PDF: more of the section headings are found, so the outline is closer to the paper's own. Headings over two or three lines, numbered ones on the same line as their text (“2.2.1 …”, PLOS) and the statements after the text (author contributions, data availability; BMJ, MDPI) used to end up inside a paragraph. The statements no longer count as part of the conclusion.
- Preview page: one click keeps a single section. Point at a row in the outline and its length turns into “Only”; a second click brings everything back. Works for answers and list items too, and from the keyboard.
- Text read from a PDF: references keep their numbers (“[12] Li E, …”), so a citation in the text can be matched to its entry; they used to be a list without numbers. In lists sorted by name every reference is its own entry, where a whole column could end up as one paragraph (Wiley, Frontiers). Reference lists from BMJ journals are split the same way.
- Text read from a PDF: web addresses and DOIs are in one piece again, so they work as links in your notes and can be searched. Journals from BioMed Central, Wiley and others cut them up (“h t t ps : // d o i. org /1 0…”, “https:// doi. org”), or break them at the end of a line. A reference no longer loses part of its address when the next line starts with a number.
- Text read from a PDF: no stray space after a hyphen (“Model- based”, “COVID- 19”, “LDL- C”), in the text and in tables; “pre- and post-treatment” keeps its space. Where a word breaks at the end of a line, a hyphen that belongs to it stays more often: “peer-reviewed” no longer becomes “peerreviewed”.
- Text read from a PDF: headings that look alike get the same level, so “Methods and analysis” no longer sits under “Introduction”. A large heading in the right column no longer ends up inside a sentence of the left column, and a section title is no longer joined to the first subheading under it.
- Text read from a PDF: the parts of an abstract (Background, Methods, Results…) each start their own paragraph in journals from Wiley, Frontiers and BMJ, whose bold fonts were not recognised. On the first page of BMJ Open, the two columns beside the margin are read one after the other; they used to be mixed line by line, and some of the abstract was missing.
- Preview page: a table wider than the text uses the empty margin beside it, then slightly smaller type. One that still does not fit fades at the side where more columns wait, keeps its first column in view, and slides with the arrow keys. Before, the columns on the right were cut off without a sign.
- On the preview page a group that covers several columns is written once above them, as in the paper. The saved note keeps the full name in every column, for the AI.
- A title across the whole table (“Panel A: …”) stands above the table, so the names of the columns are the header. Blank rows that only add space are left out; they used to separate a group from the columns under it.
- Tables in PDFs lose and mix up less. Columns on the right no longer fall out of a table that spans both columns of the page; a p value written once for several rows has its own column instead of sticking to the number beside it; cells marked with a box no longer squeeze the other columns into one cell; two-column tables of participants and quotes are tables. Running text below a table, or on the page after it, no longer ends up inside the table.
- Headings in PDFs are found more reliably. In papers with a long reference list the first line of every paragraph could become a heading; that is fixed. Numbered headings with a bar (“2.1 | Study Sites”, used by Wiley) are headings now, and so are the small sections after the text, such as data availability, ethics and supporting information, which used to run into the paragraph or the reference above them. A list of authors printed as large as the text stays out of the text.
- On the preview page, tables with merged cells are easier to read: lines no longer stop halfway or change shade, rows of one group stand together, and groups in the header are underlined.
- Underlined text stays underlined (`<u>`), in tables too: papers underline the second best result, and the caption says so, but the note had lost the lines. Struck-out text stays struck out. Letters underlined inside a word to spell an acronym are left plain, so the word can still be searched.
- Tables with grouped headers say in every column which group it belongs to (“Total energy / Period 5”). Before, the group stood over its first column only and the second header row was an ordinary row of the table, so two columns called “Period 5” could not be told apart.
- A table in a PDF that runs on to the next page is one table, with its header once. Before, the rows on the next page became loose text unless the page repeated the caption. Tables and figure captions placed after the references (an appendix without a heading) are kept; before, such tables were lost and their captions ended up in the last reference.
- Merged tables (kept as HTML) now keep bold, italics, code, superscripts, subscripts and outside links; bold is how papers mark the best result.
- Logos in front of a name in a table or its caption are left out. The page shows them one line high; in a note they came out at full size (often 640×640) in every row. Small pictures with a cell of their own, in front of a number or after a name stay.
- Citations in supplementary material that has a reference list of its own are footnotes too, instead of bare numbers such as `[1]`. Doubled commas in author–year citations (“Manski,, 2004”, “Yang et al., (2024)”) are gone.
- Links the authors wrote stay in the note: code, data and model pages in the text, in footnotes and in table cells, and the DOI and links of every reference. Before, only their text was kept, so a reference ended in “External Links: Link” with nothing to open. A link that shows its own address is written once, as `<https://…>`, without backslashes before underscores. Links to sections and figures of the same paper are still plain text.
- Tables in a PDF are split into rows and columns by the lines the publisher drew, so tables with long texts in their cells, definition lists in two columns and tables with merged cells come out right. Counts such as `27 (22.9%)` under each other are separate rows; before, several of them could end up in one cell.
- Tables in a PDF whose cells run over several lines come out with one row per entry, also when names are centred in their row, when the first column wraps too, and when the last column holds long sentences. Before, a row fell apart into two or three, or the long column ended up in the text below the table.
- A question brings what it needs more often: papers of up to about 60,000 characters go along whole, a question of your own also brings data availability, funding and similar notes, the core idea of a paper whose headings are its findings brings those findings, and more Chinese words find their section in an English paper.
- Formulas with `\nicefrac` display: it is written as `\tfrac`, which KaTeX and MathJax know. “32×32” displays in Obsidian, which does not take `32$\times$32` for a formula.
- Text read out of a PDF keeps superscripts and subscripts: `R<sup>e</sup>`, `10<sup>−3</sup>` and `x<sub>i</sub>` instead of Re, 10−3 and xi, and footnote or reference numbers no longer stick to the word before them (`^` and `_` in displayed formulas). Words with the letters ff or fi stored under the font's own numbers are whole again (“effects”, not “e▯ects”). Tables in small type a little below their caption are no longer missed, headers run together over several columns are split, and sentences cut by figures or pages of tables are joined.
- On the preview page, a text without sections no longer says that the sections it needs get ticked.
- Papers from the 1990s written in plain TeX have sections again: lines such as “**1. Introduction**” and “*2.1. Bosonic Strings*” become headings, so picking sections and asking about parts work for them. A footnote no longer cuts the sentence it belongs to in two.
- Pages with nothing to export no longer end at a dead end: an arXiv number that does not exist links to arXiv's search, and the last line stops saying that the right-click menu can export it.
- On the preview page, the big button turns into “Copy again” once the AI site is open, and no longer opens another tab.
- “No HTML version” is now “This paper only has a PDF”, and the popup shows the author's reason on a withdrawn paper. In the note, the Chinese word for withdrawn is now 已撤回 instead of 已撤稿, which means retracted by a journal.
- Withdrawn papers are marked: the popup says so before you export, and the note opens with a line giving the author's reason (plus `status: withdrawn` in the properties). Before, an earlier version was exported as if it still stood. An address with a version number (`…v1`) is checked against the latest version.
- A number arXiv does not know is now named as such, instead of “no HTML version and the PDF could not be read”.
- Text read out of a PDF now holds its tables as tables: they are rebuilt from where the words stand, sit under their caption and give their PDF page. Displayed formulas are kept in one piece and marked `[Formula, PDF p. N]`. Whole-page tables printed sideways, which used to be dropped without a word, are read too.
- Plainer words throughout: lengths are given in words instead of tokens, the steps say where to drag the PDF, “Re-read page and copy” and “Error details” say what they do, and a second copy explains its “(1)”.
- Batch export: click a saved file to show it in its folder (a note in your notes folder opens in a tab). A file that was moved or deleted says so and can be exported again, papers saved before are announced before they make a second copy, and “Add open paper tabs” skips them.
- After a save the popup offers “Show in folder”, which was missing here, and gives the name the file really got, such as “Title (1).md” for a second copy.
- Asking about a PDF picks the right sections more often: author lists are no longer taken for headings, subheadings such as “3.3 fMRI-NF …” are recognised, references laid out below a two-column page stay under References with one line per reference, and an abstract without a heading counts as the abstract.
- On the preview page, the big button now brings what the text lacks by itself: with a question chosen it reads “Copy and open ChatGPT and the PDF” (or the images), so the PDF is no longer easy to miss. Going with the text only is one click in the message below.
- Text read out of a PDF keeps its shape: paragraphs start where the paper starts them and continue across pages, columns, figures and footnotes; bold subheadings are recognised again; hyphens that belong to a word (`pre-trained`, `state-of-the-art`) stay; a narrow sidebar on the first page no longer lands inside the abstract; bullets become lists; the appendix after the references is no longer swallowed by them.
- When something is missing, the preview page lists what to do with the PDF or the images, as the popup does. With a question chosen, one click copies it and opens the AI site together with them, and the offer stays after copying. In a question about several tabs, the steps name the paper whose PDF is meant.
- After a save that lost something, the button beside the result says whether another try can bring it: “Try again for the rest” when it can, “Save another copy” when it would only make a second file. The option “Obsidian properties” is now “Obsidian tags at top”, which says what it adds and where.
- Batch export: the retry button counts and retries only the papers a retry can help. For the others (a scan, a damaged or missing PDF) each row says why and links to the PDF and the paper page. The progress bar shows what was saved in green and what was not in red, and papers that were not saved come first once the batch is over.
- After a question about several tabs, the popup says how many of them are incomplete, and the buttons for exporting, copying and picking parts say that they are about this tab only.
- “PDF to Markdown” (“Parse the PDF into Markdown” in the context menu) is now “Convert PDF with PaddleOCR” (or MinerU), and the popup says beside it when to use it: if the export lacks formulas or tables. Without a key it says that one is needed. It no longer reads like a second “Export Markdown”.
- `pdf-parse-core`: `layoutPdfText()` also returns the title and the author lines it leaves out of the text, for callers that have no other source for them. The Markdown is unchanged.
- Plainer words in the popup, the page card and notifications. “Parse PDF” is now “PDF to Markdown”, “Is it solid?” is “Is it reliable?”, the images option says it is for exports only, and the page card names the question it is preparing.
- The popup shows a progress bar while it copies or asks, not only while it saves. When the pace is steady, the popup and the page also say about how long it will still take; when nobody can tell, they say nothing.
- The popup and the page now say before the AI site opens that pasting is up to you. When a PDF or images go along, the steps are listed in order (paste, save the PDF, drag it in) together with what the file adds.
- Papers without an HTML version can be saved as Markdown too, one by one or in a batch. The text is read from the PDF on your device; the note, the popup and the page say that it comes from the PDF and that formulas and tables may be incomplete. “Parse the PDF for full formulas” is one click away. A scan has no text to read, and the reason is given. In Firefox nothing changes.
- A question that did not get asked is still there when you come back: after closing the popup, signing in, reloading the page, or moving from the abstract page to the PDF. One click, or Enter for your own words, goes on with it. It is kept in memory only, for half an hour.
- The result card no longer covers the questions beside the round button.
- When sections may be missing from the text, the popup, the page and the preview offer what helps: open the PDF, or the AI site and the PDF together. Saving from the popup says so too; it used to say just “Saved”.
- Saving, copying and asking an AI can be cancelled while they run, in the popup and on the page. It stops at once, nothing is saved or copied, and you can start again straight away. Once the file is being written, or the browser is asking where to save it, there is no Cancel.
- Ask an AI from the page itself, without opening the popup. Point at the round button, then at “Ask AI”: the questions appear, and one click copies the question with the sections it needs and opens the AI site you chose. You can also type your own question. If the text is incomplete, the page says what is missing before opening anything. No new permission is needed. On abstract pages the questions sit right under the Save button.
- While a paper downloads, the popup says how much has arrived, for example “Downloading 0.8 / 2.1 MB”, whether you save, copy or ask. Close the popup and open it again, and the number is still there. The card on the page shows the same with a bar.
- Papers open in other tabs of the window can be asked about together: tick one box in the popup, then choose a question such as “Compare” or “Which first?”. You get one text with every paper numbered and named, holding only the sections the question needs. The abstract, HTML and PDF pages of one paper count once. A paper that could not be read is named, with the reason, before anything opens.
- The popup has questions to ask an AI. One click copies the question with the sections it needs and opens the AI site you chose (ChatGPT, Claude, Gemini, DeepSeek, Kimi, Doubao, or none). You paste and send; the extension puts nothing into that site. If the text is incomplete, the popup says what is missing before opening anything.
- The preview page has questions to ask an AI. Choose one or write your own: the sections it needs get ticked, and “Copy for AI” copies the question, those sections and a list of what was left out. Everything happens in the browser. Copying and saving without a question work as before.

### Changed
- The popup is calmer: it shows exporting and asking an AI. Images, Obsidian tags, BibTeX, PDF and batch export are under “More” at the bottom, which says what is in there and which options are on, and stays open once you open it.
- Your own question to an AI brings the authors and where they work along with the excerpt.
- Preview page in a narrow window: asking about a passage no longer jumps to the top. The question box comes up from the bottom, next to the passage, and a cross or Esc puts it away where you were. Tables that slide sideways say so and how many columns there are, tables with long web addresses fit more often, and the card with a reference has a close button.
- Long papers are converted up to three times as fast: the slowest of 209 took 2.5 seconds and now takes 0.8; on a slow computer 7.8 and now 3.2. Saving, copying and asking an AI all wait for this. Notes are the same to the letter.
- The introduction and the short description now say what the extension does today: save a page, or take it to your AI with a question. The screenshots show the current interface.
- Diagrams drawn in the paper's own page (TikZ, xy-pic) are shown as pictures in the preview instead of a link and a list of words. Copied and saved notes are unchanged.
- While a question is being prepared, the popup and the card on the page say which site opens next. Links that would close the popup and lose the question or copy are off until it is done. On the page only the card turns, not the round button as well.
- The preview page no longer strikes through what you left out. Open a left-out part to read it without ticking it, then include it with one click. The line at the top says what is picked and what the whole is, for example “52 of 86 parts · ~31k of ~53k tokens”. In English, the popup now says “View & pick parts” and “Save images”.
- The extension is about half the size it was: the background script went from 919 to 405 KB, and the script added to arXiv pages from 200 to 119 KB. It is built for the browsers it supports instead of ones from 2015, and a CSS parser it never used is left out. Exported Markdown is unchanged.
- Asking about several open tabs is said plainly: “Include 2 other tabs”, with a link that shows which ones before you tick anything. When there is only one, its title is shown.
- The popup is rearranged. Each question for an AI has its own line that says what you will get, and all of them fit without scrolling. Export options sit under the export button, and links you rarely need moved to the end.
- While something runs, it is shown on the button or question you clicked, and the popup says whether you may close it.
- “Compare”, “Which first?” and “Conflicts?” bring the sections the question is about. The introduction always comes along, and the results are no longer missing from a comparison. The fewer papers you ask about, the more of each one is included.
- Exporting, copying and asking about a paper no longer download it a second time. The abstract page already loads the HTML version to see whether there is one; that copy is now used, also after you choose another question. PDF pages start loading when you open the popup.
- A derivation written over several lines is one aligned formula with its equation number, instead of a separate block for each line.

### Fixed
- The row of buttons on the abstract page no longer says that a passage can be asked about by selecting it: that works in the popup, the right-click menu and the preview, not in that row.
- Preview page: a long formula broken into lines no longer looks as if its parts were in the wrong order, and its number no longer covers it. The button to ask about a passage is no longer hidden under the bar at the bottom of a narrow window. Saved notes do not change.
- Superscripts and subscripts in the text are kept: 10<sup>-5</sup> no longer turns into 10-5, cm<sup>-2</sup> into cm*-2*, or CO<sub>2</sub> into CO2. Mass numbers in formulas (<sup>15</sup>NH<sub>3</sub>) stay raised.
- Formulas lose layout commands that change nothing: the invisible spacers around every number in a chemical formula, and a `\displaystyle` in front of plain symbols.
- Preview page: the message after copying, and the warning about missing content, no longer cover the top of the “Ask AI” panel.
- Preview page: formulas in the outline and the page title can be read, “1/√d_k” instead of “1dk”.
- PDFs: every reference ends the same way, with a full DOI address and the PMID. It was “[FREE Full text](…) [doi: 10.…] [Medline: 123](…)” or “[CrossRef](…) [PubMed](…)”, as printed, and a DOI printed as text could not be opened in most note apps. The last reference of MDPI papers no longer runs into the publisher's disclaimer, and references that start with “van den …” or an organisation stand on their own.
- Preview page: what stands between the title and the abstract is set to be looked up. Authors, affiliations, dates and remarks are smaller than the text, and conference, DOI and subject classes have a line each. Exported notes do not change.
- arXiv papers: the two levels of an ACM subject class are told apart (“Information systems → Question answering”); they ran together.
- arXiv tables: a value that spans several columns is written in each of them, instead of only the first with the rest left blank (“Optimizer: AdamW” for eight datasets). Labels between rows start at the first column, and a header folded over several lines becomes one header row.
- PDFs: the line with the words of a figure is short enough to read. The numbers along the axes, stray marks and words printed in every panel are left out; values on bars, counts in flow charts and years stay. Two thirds of its former length, and no word is lost.
- PDFs, preview: numbers in square brackets that are printed inside a figure (“KAN [2,10,1]”) are no longer taken for references.
- Preview page: formulas are set the way the paper sets them. The lines of a derivation stand under each other at their “=”; an arrow is as long as what is written on it, and the writing no longer runs into the next one; “−x” is no longer spaced like a subtraction; “log N” is not “logN”; two fractions side by side have two lines; frames, struck-out terms and the lines of an array are drawn. Exported notes do not change.
- Diagrams: labels sit where the paper puts them. Arrows no longer run through their labels, rows of a commutative diagram line up with their arrows, and legends stay in their box. In the preview and in saved pictures.
- Saving with images: a formula with several diagrams no longer gets every diagram at each of its links.
- The panels of one figure stand side by side, in the rows they have in the paper, with their description underneath. They used to be one long column, up to 96 pictures high. In notes they are a small table of pictures; on the preview page a click opens a picture in full size.
- Tables that arXiv builds without real table markup are tables again. When their rows had a header or body wrapper, the whole table became one run-on paragraph of numbers; scaled-down and bold tables were hit most.
- Every picture says which figure it is. Panels are “Figure 3 (a)” instead of only “(a)”, and pictures inside tables or above their caption have their number instead of the word “figure”. Logos without a number go by their file name. Only these descriptions change in exported notes.
- Preview page: formulas look as they do in the paper. Script, bold and blackboard letters (𝒞, 𝐏, ℝ) used to come out as plain italics, an arrow or equals sign with a label was missing, and the arrow of a vector stood left of its letter. Hats and bars no longer touch what they stand on. Exported notes do not change.
- arXiv pages: formulas inside a sentence stay there. A small matrix, or any letter in a framed paragraph, used to be set on a line of its own and cut the sentence into pieces that began with “. Hence” or a comma. A full stop alone is no longer a paragraph, “∎” ends the last sentence of its proof, and the labels of a diagram stay on one line.
- Titles and headings read cleanly. A formula in the title is written once in the note's properties and file name (“GL_3”, not “GL3\mathrm{GL}_{3}”), the preview bar draws it and no longer shows “[^note-2]”, and headings lose the full stop or colon they had at the start of a line (“Abstract.”, “Keywords:”).
- arXiv pages: papers whose template arXiv could not convert read properly. Where a figure is missing from the web version, the note says so and links the PDF, instead of showing “[width=]figures/fig1.pdf”. Author names, affiliations and the footnote are on lines of their own (“Zelin Li (1, \*, †)”), and theorems, proofs, assumptions and keywords have their name back.
- arXiv HTML: formulas with commands that only their own paper knows are drawn. Commands of packages (physics, siunitx, upgreek, astronomy) are written in the common way, names the author defined read as they do on the page, and other custom commands are rewritten from what the page shows. Before, one such command left the whole formula as red source. A “$” or a line break inside a formula no longer cuts it in two. On 209 papers, 756 formulas in 32 of them could not be drawn, now none.
- arXiv HTML: words after a formula in a list stay in the list. They used to turn into grey code blocks with the formulas in them shown as source, and lists lost their shape. Also for paragraphs in a list that start with a formula, and for footnotes with a formula; such a footnote now goes to the AI whole when only some sections are sent.
- Formulas no longer carry drawing code. A symbol or a small picture that the authors had put together from boxes and rules came out as hundreds of characters each; now the symbol itself stays, a Young tableau is a small table, and a picture inside a formula is its label in a frame or a link to the drawing. Settings of LaTeX packages no longer land in the sentences. Five of 209 papers were affected, one shrinks from 508,000 to 78,000 characters.
- The title is always the first line of the note. In some papers the authors, or what an unknown LaTeX command had left behind (“001”, “bibarxiv”, a screenful of settings), stood above it; the leftovers are gone. Without arXiv's own record (offline, MCP), authors are read from the page even when they stand in plain text under the title, and cities, employers and “Code” no longer count as authors.
- Text read from a PDF: in papers set in two columns, the last page (and the foot of the first) is read column by column even when it holds only a few lines, so references no longer mix with the publisher's note, nor the authors' addresses with the introduction. “Eÿcacy” and “diÿculty” are “Efficacy” and “difficulty” again.
- Text read from a PDF: in many MDPI papers every sentence around a figure came out twice, mixed together, because the figure carries hidden text of the draft. The hidden copy is left out now. Captions are whole: “FIGURE 1” stands with its caption (Frontiers), and a caption at the foot of a column no longer swallows the text of the next one.
- Text read from a PDF: words keep their own hyphen when the line breaks there (“expert-moderated”, “semi-urban”, “anti-inflammatory”). Papers that never cut words at the end of a line are recognised, and every hyphen there is kept.
- Formulas read from a PDF: the number of an equation, “(17)”, stands at its end, no longer between its lines where it read like a factor. On the preview page it stands at the right edge.
- Preview page: a formula longer than its line goes on below instead of being cut off at the right edge, both on a line of its own and inside a sentence; its number stays at the right. What still does not fit slides, and shows that it does.
- PDFs: accents stored apart from their letter are put back on it: “Sch¨olkopf” is “Schölkopf”, “Kami ´nski” is “Kamiński”, “w˜” is “w̃”. Author names can be searched and cited again, and formulas no longer have stray “˜” and “¯” in them.
- PDFs: fractions inside a sentence are read as fractions: “ω = <sup>ckM</sup><sub>H</sub>” is now “ω = ckM/H”, with brackets where they are needed. Bars only one letter wide, as in “1/2”, are read too, which also completes formulas on a line of their own (“η = η_{min} + 1/2 (…)”). A fraction with a part that cannot be placed is left as it was.
- PDFs: formulas are put together from where their symbols stand. Fraction bars, roots and the limits of sums are read from the page, so “Vi Qi = × 100 Si” is now “Qi = Vi/Si × 100”, and each equation has its own line. The preview page draws them as formulas. What cannot be placed is still written out as it is.
- PDFs: more formulas on a line of their own are recognised — set flush left, set with little indent, worded ones with a number (“Germination index (%) = … (4)”) — and the fraction parts, limits and equation number around them join the same “[Formula, PDF p. N]” line instead of standing in the text as tiny paragraphs. A tall bracket drawn in several pieces is written as one bracket.
- Preview page: an outline too long for one screen starts with the chapters; an arrow shows the subsections of one. A question opens the chapters it picked only part of. Long headings take two lines instead of being cut off. What is picked does not change.
- arXiv notes carry the paper’s own title. Papers that lay out their first page themselves were saved, file name included, as “1 Introduction” or “Abstract”; the title of the abstract page is used, or the large line at the top, and every note starts with it. Headings set in bold or italic are headings again, so sections show up in the outline and can be picked. Without data from arXiv, authors written in one box are told apart.
- Preview page: in lists inside a table cell (“•”, “-”, “1.”, “(a)”), wrapped words stand below the first word instead of below the mark. Copied text and the exported note are not changed.
- Preview page: formulas right next to a letter or digit (“0.80$\pm0.005$”, “the $i$th”, “1.5e$-3$”) are shown as formulas; prices stay as they are. The exported note is not changed.
- References of arXiv’s web pages keep the year when the page prints it only in the label (“Deser (1970)”); arXiv numbers and DOIs are shown and can be clicked instead of “External Links: 2409.17866, Document”, each paper once; the page’s own “Cited by: §1” is left out.
- Preview page: a reference without a link of its own (books, old papers) can be looked up on Google Scholar with one click, in the list and in the card that opens from the text. The exported note is not changed.
- Preview page: notes below a table are set smaller, one lettered note to a line; so is the line with the words of a figure. The exported note is not changed.
- Preview page: a table gives long sentences more room and short words less, so rows are lower; tall rows start at the top, and a table with very long cells may use the empty margin or slide. The exported note is not changed.
- PDFs: words printed inside a figure (axis numbers, legends, boxes of a flow chart) are gathered in one line under its caption, “(In the figure: …)”, instead of standing in the text as paragraphs, headings or formulas.
- PDFs: notes under a table are whole and stand below it. The letter of a note no longer becomes a paragraph of its own, and notes are no longer the last row of the table. Table headers with raised letters are read in one row, and author lists in BMJ papers no longer run into the text.
- PDFs: the letters of table notes in JMIR papers are superscripts and no longer part of the word or number (“LSMc” → “LSM<sup>c</sup>”, “0.840e” → “0.840<sup>e</sup>”). The number after an author’s name stays outside the link.
- PDFs: a page range broken over two lines (“29:667–” / “85. doi: …”) no longer starts a false reference [85]; the entry keeps its last page and its DOI.
- Preview page: DOIs, arXiv numbers, PubMed and PMC numbers and addresses without https can be opened, in the references, in the text and in the card a citation opens. The exported note is not changed.
- PDFs: tables whose cells are sentences over several lines, with no lines drawn between the rows, are read one row per row instead of one row per line of text.
- PDFs: the received, accepted and published dates stand in one line at the top of the note. Copyright, citation, editors and correspondence from the first page no longer interrupt the introduction; they are under “Article information” before the references.
- Preview page: more mentions open their reference: raised ones in square brackets such as [4,7–9], those right after a year or a two-letter name, and both ends of “[11]–[16]”.
- PDF text: a raised or lowered opening bracket stays with what it opens, so notes read `<sup>[1]</sup>` instead of `[<sup>1]</sup>`, and likewise in formulas.
- PDFs: pages that hold a full-width abstract or table above two columns are read column by column. The lines of the two columns no longer alternate.
- Drawings saved with a note look like they do on the web page: labels of several lines no longer run together over the next one, and bold and coloured words are kept.
- Figures drawn on the web page itself (TikZ, commutative diagrams, circuits) are no longer lost. The note links to the drawing on arXiv and lists the text in it. When you save with images, the drawing is saved as an SVG file. Formulas that contain such a drawing display again.
- Equations numbered with a symbol, such as (⋆), no longer show an internal code.
- Formulas that use the author's own commands (such as `\codim`) showed as an error in Obsidian. They now use the name the paper displays.
- Three formulas next to each other were broken apart, the middle one became a block of its own. Spaces between two neighbouring formulas or pieces of code were removed.

## [1.10.0] - 2026-12-30

### Changed
- Every screen is new: popup, abstract page buttons and result card, corner button, settings, preview, batch export, welcome page, notifications and toolbar badge. Your settings, export records and tasks carry over, and exported Markdown is unchanged.
- The popup has one large button. It turns into the progress, and then into the result, in the same place. Copy, preview, images and BibTeX sit right below it, no deeper than before.
- The corner button can be dragged and remembers where you put it. Right-click copies. Hiding it offers an undo.
- Parsing the same PDF twice asks in a card on the page instead of a browser dialog.
- The preview page saves with Ctrl/⌘+S.

## [1.9.2] - 2026-12-28

### Fixed
- Algorithm boxes keep every line when they mix steps with code, or hold more than one code listing.
- Formulas that put math inside `\mbox{…}` (`\mbox{\boldsymbol{\theta}}`, `\mbox{\cal A}`) keep their symbols instead of showing command names as words.
- An export whose save dialog is still open is no longer listed as failed when it was started from the preview page or with the shortcut.
- Citations written as author plus number no longer show the number twice: `Rabe and Staats [66][^66]` is now `Rabe and Staats[^66]`. On ar5iv pages the leftover brackets in `Rabe and Staats [[^66]]` are gone too.
- While the browser’s save dialog is open, the page and the popup say so; they used to stay on “Looking for the HTML version…”. If the dialog is left open for four minutes, the message is no longer titled “Failed” and offers no Retry, which would have saved a second copy.
- “Saved” appears only once the file is really on disk. With “Ask where to save each file” on, it used to appear while the save dialog was still open, and also when you canceled or the disk was full. Each of these now has its own message.
- Theorem, lemma, remark and proof titles read `**Theorem 1.**` instead of `**Theorem**: ###### (**Theorem 1**)**.**`, and remarks or definitions are no longer labelled "Theorem".
- Bold or italic text that ends in punctuation and runs straight into the next word (`**Setup.**We`) no longer shows its asterisks; a space is added so it renders.
- Papers whose arXiv source only wraps a finished PDF (such as 1412.6980, Adam) no longer save an empty note as a success. You are told there is no text to convert and can download or parse the PDF.
- An export no longer waits forever when arXiv accepts the connection but never answers. After 25 seconds it tries ar5iv, and if that is silent too it says so.
- Settings keep what you typed when you close the tab straight away. A text field (API key, vault name, tags, file name…) used to be saved only after you clicked somewhere else, or after a short pause. Pasted values are saved at once.
- Code listings keep their lines and indentation in a code block. They were squeezed into one line of inline code, with `⬇`, `␣` and line numbers mixed in. Code inside algorithm boxes (PyTorch-style pseudocode) keeps its indentation too.
- Firefox: the extension can connect to the local MCP server. Firefox's default policy turned the `ws://127.0.0.1` address into `wss://`, so it never connected, and an idle background page was closed after 30 seconds.
- File names no longer keep invisible characters from a title (zero-width spaces, soft hyphens). Firefox refuses such names, so the file was saved as `arxiv-<id>` instead. Joined emoji and Persian joiners are only dropped for Firefox downloads.
- Index order in tensor formulas is kept: `T^{a}{}_{b}` used to become `T^{a}_{b}`, which reads differently, and longer ones failed with "Double subscript".
- Words inside formulas (`\mbox{ if }`) stay upright text with their spaces instead of turning into italic letters run together, and commands no longer stick to the next word (`\nablaf`, `\cdotRic`).
- More formulas render in KaTeX viewers: `\matrix` and `\cases` with `\cr`, `\qed`, section signs, and formulas ending in `\ `.
- Papers with thousands of formulas convert faster; equations are no longer recounted for every equation group.
- Pasting text that ends in a space into a settings field (`My `, then typing `Vault`) no longer drops the space.
- The words "subscript" and "superscript" are no longer deleted from the text ("the i superscript indicates…" lost the word, which changed the sentence).
- A paragraph that starts with a number in brackets, such as "(1) is unbiased, because…", stays a paragraph. It used to become a heading and lose its brackets.
- Indicator functions written with `\mathds{1}` or `\mathbbm{1}` render in Obsidian, GitHub and other viewers.
- Tables whose cells contain line breaks (`\makecell`, as in the Mixtral, Mistral, LoRA and Llama 2 papers) become Markdown tables. They used to be saved as one long line of HTML in which formulas and citations did not render.
- Words in the remaining HTML tables no longer stick together (`SignificantlyBetter`, `PowerConsumption`).
- Batch export waits while the browser's save dialog is open. After four minutes it used to pause, and continuing exported the same paper a second time.

## [1.9.1] - 2026-12-25

### Fixed
- Settings tabs respond as soon as the page appears. A click in the first moments used to be ignored.

## [1.9.0] - 2026-12-24

### Added
- **Look before you save**: "Preview & pick" in the popup opens the whole paper on one page, with formulas, tables and images. Untick the sections you don't need, or select "Main text only" to leave out references and appendices; the token count updates as you go. Copy, download or save just that selection. Citations whose entry was left out become plain `[12]` instead of broken footnotes.
- **Pick papers from a listing or search page**: On arXiv listing, search and author pages the popup now offers "Pick papers" instead of four disabled buttons. Tick the papers you want and they go to the batch export queue. "Select all" skips papers listed without an HTML version; you can still tick them. If the queue is nearly full, the page says how many more it can take.
- **The export button is always within reach**: arXiv's HTML reading pages now have the floating button too, and abstract pages show it whenever the page buttons are off screen, which on phones was more than a screen down. A bubble next to it names the saved file, offers "Copy Markdown", or says why the export failed. Exports started with the shortcut show the same feedback.

### Security
- The formula renderer behind the preview (`katex`) moves to 0.19, clear of a low-severity advisory. Formulas look the same.

## [1.8.1] - 2026-12-23

### 安全
- 升级扩展内置的 HTML 解析依赖（`htmlparser2` 12、`domutils` 4.1），修复 6 个已公开的安全漏洞。功能没有变化。

## [1.8.0] - 2026-12-23

### 新增
- **一键存进笔记文件夹**：在设置里选一次文件夹，之后弹窗、页面按钮和快捷键都把 `.md` 和图片直接写进去，PDF 解析结果也一样。权限被浏览器收回时，弹窗里点一下恢复；写不进去会说明原因，不会悄悄改成下载。
- **图片存到本地**：论文图片可以和正文一起保存；直接下载时打成 ZIP，正文用论文标题命名。存文件夹时默认带图，复制始终保留在线链接。
- **关掉弹窗也会继续**：导出在后台进行，重新打开弹窗能看到进度和结果。
- **首次使用引导**：安装后打开一页，带你打开示例论文、导出一次、选好保存去处；之后可以从「设置 › 关于」再打开。
- **最近导出**：弹窗列出最近存下的论文，下载的文件可以直接在文件夹中显示。
- **复制诊断信息**：导出失败时可以复制一段文字用来反馈，只有扩展版本、页面类型、错误码、路径和耗时，不含标题、链接、正文或密钥。
- **批量导出**：弹窗底部打开「批量导出」，粘贴一组论文编号或链接，或加入已打开的论文标签页，后台按 arXiv 的要求排队执行。单篇失败不影响其他；断网、限流或存不进去时停下来，修好后接着做。

### 改进
- **设置页重新分组**：保存、格式、页面与外观、PDF 与 Key、高级、关于，三款扩展一致；MCP 等专业选项移到「高级」，没启用 MCP 时弹窗不再显示它。界面语言可以跟随浏览器。
- **恢复默认不再删除 API Key**：只重置选项，不动 Key、笔记文件夹、Obsidian 库、配对密钥和导出记录。
- **作者字段统一成 `authors` 列表**：原来是 `author` 文本。用 Dataview 等按 `author` 查询的，要改成 `authors`；已导出的文件不受影响。
- **默认文件名改为「标题 (年份)」并保留空格**：不再换成下划线。以前导出过的论文再次导出会生成新名字的文件，不会覆盖旧文件；自己填过的模板继续使用。
- 弹窗里只改文件属性的「Obsidian」改名「Obsidian 属性」；PDF 解析 ZIP 里的正文也用论文标题命名。
- **没有 HTML 版时先说清楚**：arXiv 和 ar5iv 都没有 HTML 版的论文，不再静默下载 PDF 并当成导出成功，而是说明「没有 Markdown」，由你选下载 PDF 或解析 PDF。
- **MCP 配对一次就够**：设置页不再自己生成一把对不上的密钥。第一个扩展粘贴 `npx to-md-mcp init` 给出的密钥，另外两个会显示 6 位配对代码，在已连接的扩展里核对后点「允许」即可（需要 to-md-mcp 0.3 以上；旧版仍可手动粘贴）。密钥不一致时明确提示「服务在运行，但密钥不一致」，并给出修复按钮。
- **正文引用改成脚注**：引用写成 `[^12]`，在 Obsidian 里悬停就能看到参考文献；作者自己的脚注写成 `[^note-1]`，不会和引用编号混淆。
- **表格、图注和标题更好读**：有合并单元格又含公式或引用的表格摊开成 Markdown 表格，公式在 Obsidian 里能显示；图注、表注写成「**Figure 1:** …」；摘要、致谢和附录有正常的二级标题；正文里的美元符号会转义，不再被当成公式。
- **Agent 导出不再打开标签页**：MCP 按 ID 导出论文时直接在后台取 HTML 并转换。

### 修复
- `arxiv_id` 加了引号，Obsidian 不再把它当成数字而丢掉末尾的 0（如 `2301.10000`）。
- 导出失败后主按钮变成「重试」，点它就重做刚才的操作；复制失败时只重试写剪贴板，不再同时出现「已转换」和「失败」两种说法。
- arXiv 限流或服务器繁忙时明确说稍后再试，不再误报成没有 HTML 版或断网。
- 「直存知识库」遇到没有正文的论文不再把摘要当成功保存。
- 弹窗成功提示的第二行（文件名、保存路径、token 数）开头不再多一个「·」。

### 内部
- 删除仓库内的 `mcp/`，由 `to-md-mcp` 取代，迁移方法见 README。论文转换从页面脚本移到后台，`to-md-mcp` 离线读取直接打包这份代码；`tests/gateway-parity.test.js` 核对两边产出一致。
- **单向分层与共享基础设施归一**：消除 `core -> background` 动态反向依赖，抽出后台任务编排（`task-handlers.js`）、弹窗复制/交接动作（`copy-actions.js`）与异步工具（`async.js`），与 `zhihu-md` / `journal-md` 统一共享基础设施并通过 `eslint` 分层规则与 AST 架构边界测试（`tests/architecture-boundaries.test.js`）防回归。

## [1.7.0] - 2026-12-22

### 新增
- **不开本地服务也能存入 Obsidian**：设置页「PDF 与输出格式」新增「Obsidian 库名 / 库内文件夹」。填好后，本地 MCP 直存不可用时弹窗会出现「存入 Obsidian」：先把 Markdown 复制到剪贴板，再通过 `obsidian://new?…&clipboard` 让 Obsidian 新建笔记（走剪贴板是为了绕开长论文的 URL 长度上限）。本地直存可用时仍优先走直存。正文转换可能不完整时，会和「复制 Markdown」一样提示对照原文。

### 改进
- **直存优先**：本地 Vault 可用（或已填 Obsidian 库名）时，「直存知识库 / 存入 Obsidian」成为弹窗主按钮，「导出 Markdown」降为次按钮。按钮是真实移动 DOM 节点，键盘 Tab 与读屏顺序和视觉一致。

### 内部
- MCP 桥接的连接、握手、心跳、重连与 Vault 直存逻辑抽到与 zhihu-md / journal-md 字节一致的 `src/utils/mcp-connection.js`、`mcp-protocol.js`，站点差异集中在 `mcp-identity.js`；由 to-md-mcp 的 `npm run check:parity` 校验三份一致。直存请求统一带上 `subdir`、`imageDir`（默认 `images`）和 `overwrite`，等待上限为 60 秒。

## [1.6.3] - 2026-12-17

### 改进与清理
- **弹窗视觉与交互打磨**：快捷栏将「复制 BibTeX」一次性动作按钮与「Obsidian」开关胶囊做形状与位置区分；`PDF 解析`、`下载 PDF` 次按钮补齐图标并压回单行等高（解析服务名保留在 tooltip 与 `aria-describedby` 中）；无 PDF 任务时自动收起任务区。
- **无障碍与窄屏优化**：三仓共享的 `ui-v3.css` 扩大开关点击热区至 `46×34px`（满足 WCAG 2.2 AA `≥24×24px`）；对齐中文设置页侧栏与主标题「通用与行为」；窄屏（≤760px / 320px）横向导航栏增加右侧渐隐滑动提示并隐藏原生滚动条；移除静态设置卡片冗余阴影。
- **工程清理与商店素材刷新**：删除不再引用的废弃样式 `ui-v2.css`、`series.css` 与旧测试；刷新 README 与 Chrome Web Store 截图至当前 v3 界面。

## [1.6.2] - 2026-12-15

### 修复与改进
- **配对 Token 可粘贴**：设置页的 Pairing Token 不再只读，可以直接粘贴 `npx to-md-mcp init` 生成的共享 Token；格式不对（需 16–128 位字母、数字、`-` 或 `_`）时保留原 Token 并就地提示。修复了按 `to-md-mcp` 文档操作却无法完成配对的问题。
- **接入说明改为统一 MCP**：设置页的 MCP 说明、错误提示与「复制配置」改为 `npx -y to-md-mcp`（共享 `TO_MD_TOKEN`），不再引导克隆仓库运行 `mcp/bin.js`。
- **设置页重复字段**：「知识库子目录」此前在「导出」面板里多渲染了几份、且共用同一个元素 id，在某些位置填写不会被保存。现在只保留 Agent / MCP 面板中的一份，并加了禁止重复 id 的测试。
- **文档截图更新**：README 的弹窗与设置页截图换成当前 v1.6 界面。

## [1.6.1] - 2026-12-14

### 修复与改进
- **MCP 完整性报告透传与桥接加固**：`exportPaperForMcp` 透传 `integrity` 质量诊断报告给 `to-md-mcp`；为 `tabs.query` 增加异常兜底并将首次重连退避由 `2000ms` 降至 `500ms`，加速 Broker 故障转移恢复。
- **依赖安全与测试工具链**：修复 `css-what` / `linkedom` 安全告警（`npm audit` 零漏洞）并完善 Jest ESM 转换配置。

## [1.6.0] - 2026-12-12

### 新增
- **弹窗 BibTeX 快捷栏与批量 MCP 工具**：弹窗新增一键复制 BibTeX、导出附带 BibTeX（`appendBibtex`）、知识库子目录（`vaultSubdir`）、Token 预估统计与 `arxiv_batch_save` 批量导出工具。
- **统一路由接入**：支持通过零依赖统一包 `npx -y to-md-mcp`（[Tendo33/to-md-mcp](https://github.com/Tendo33/to-md-mcp)）一条配置同时接管 arXiv、知乎与期刊三款扩展。

### 改进与修复
- **工程质量**：将 `mcp/**/*.js` 纳入 ESLint 检查范围，清理弹窗 BibTeX 定时器引用，修复 MCP 离线兜底透传 `append_bibtex` 与 Vault Token 统计，支持 WCAG 320px 回流布局。
- **桥接健壮性与隐私说明**：加固 `mcp/ws-bridge.js` 超时与优雅停机连接清理，并在 `PRIVACY.md` 补充可选 `127.0.0.1:17390` 本地桥接说明。

## [1.5.1] - 2026-12-07

### 维护与安全

- 升级开发依赖 `eslint` 至 `10.x`（迁移为 flat config `eslint.config.js`）与 `jest` / `babel-jest` 至 `30.x`，并将传递依赖 `glob` 统一至 `14.0.8`、`minimatch` 覆写至 `11.0.10`，彻底消除 Dependabot `#73`（`glob <= 14.0.5`）告警，`npm audit` 归零。
- 清理 ESLint 10 `no-useless-assignment` 检出的 4 处冗余初始赋值。

## [1.5.0] - 2026-12-07

### 新增

- **v3 界面重构与苹果级统一动效体系**：全新共享 `ui-v3.css` 设计语言，支持浅色 / 深色 / 跟随系统手动切换、弹窗顶部 Obsidian 快捷切换胶囊与 MCP 状态胶囊、双栏侧边导航设置页，统一按压/回弹曲线、开关按压拉伸、分段控件滑动弹簧指示条、确认框缩放上浮与 `prefers-reduced-motion` 适配。
- **Agent / MCP 本地桥接与直存知识库（Direct Vault Save）**：零额外浏览器权限，通过本机 `ws://127.0.0.1` + 32 位 Pairing Token 供 Claude Code / Cursor / Claude Desktop 读取或保存 arXiv 论文；配置 `--vault-dir`（`ARXIV_MD_VAULT_DIR` / `TO_MD_VAULT_DIR`）后，弹窗一键直存 Markdown 到知识库目录（严格防路径穿越）。
- **自定义输出格式与 Zotero 兼容**：支持文件名模板（新增 `{citekey}`、`{year}` 占位符）、Obsidian YAML Front Matter 与自定义标签。

### 改进

- **核心转换与通信提速**：`mcp/html-converter.js` 改用 `DocumentFragment` 原位迁移消除双重 `parseHTML`；`ar5iv-math.js` 合并 29 次 MathML `querySelectorAll` 扫描并预编译静态正则；`mcp/ws-frame.js` 升级为零拷贝 $O(N)$ 分片队列 + 32-bit 字级 XOR（8 MB 负载提速 ~89×）。
- 清理无引用遗留文件 `scripts/generate_icons.html` 及设置页重复样式规则，更新双主题 README 展示。

## [1.4.2] - 2026-12-04

### 修复

- 修复 Chrome / Edge 下当浏览器中安装了其他监听 `downloads.onDeterminingFilename` 的扩展时，PDF 解析结果与本地 Blob 导出文件名被重置为 `下载.md`（或 `download.md`）的问题：改用本地离屏页 Blob 下载保留完整文件名。
- 修复弹窗与设置页交互细节，统一卡片与对话框样式。

### 改进

- 优化图片与脚注规范化性能，收拢设置页冗余 CSS。

## [1.4.1] - 2026-11-29

### 修复

- 弹窗页脚在英文下保持一行。快捷键一段不再被压缩，放不下时只截右侧菜单提示，版本号保持完整。英文提示改为 “Right-click menu”。
- 成功提示里的「打开」跟随提示的绿色，不再用 arXiv 红，避免在绿色卡片里被看成危险操作。

## [1.4.0] - 2026-11-29

### 改进

- 弹窗新增「复制 Markdown」：与 Zhihu to Markdown、Journal to Markdown 对齐，直接把 HTML 版正文写进剪贴板，不下载文件。没有 HTML 版的论文会说明「没有可复制的正文」，不再悄悄改存 PDF；正文可能不完整时也会在弹窗里提示。
- 新增 `clipboardWrite` 权限，用于弹窗里的复制。

## [1.3.2] - 2026-11-16

### 修复

- 公式在 Obsidian、GitHub 等 MathJax 渲染器里整条报错：ar5iv 原文里的 `\bm{…}` 换成 `\boldsymbol{…}`，`\textnormal` / `\textsc` 换成 `\text`。`\bm` 是 Springer 宏包的命令，KaTeX 认识但 MathJax 默认没有，一条公式里出现就会让整条公式渲染失败——一篇论文里常见几百处，表现为「好多公式显示不出来」，而本地 KaTeX 校验却是全过的。
- 多行公式被拆成多个独立公式块：arXiv HTML 把一个方程行的左右两半放在两个单元格里，之前按单元格摊平成 4 个 `$$…$$`。现在按行合并成一条 display 公式，多行用 `\begin{aligned}` 对齐，编号还原成 `\tag{6}`，正文里的「Eq. 6」重新指得到东西。
- 公式编号丢失：原文的 `(1)…(31)` 之前整列被丢弃，现在以 `\tag` 保留。
- 表格里的公式不渲染：单元格内的块级公式降级成行内（分式改 `\dfrac` 避免变小号），表格不再因此回退成原始 HTML。GitHub / Obsidian 不在 HTML 块里解析 `$…$`，回退之后整张表的公式都会变成源码。
- 带 `colspan` 的表格之前一律回退 HTML，现在拆成「内容 + 空格子」走 GFM 表格；只有 `rowspan` 无法用空格子表达，仍然保留 HTML。
- 作者行混入单位、邮箱和「Equal contribution / Corresponding author」条目，输出成 `Xuan Ouyang , Zefan Cai , … Affiliation: UW-Madison  \*Equal contribution`。现在只保留作者姓名，逗号正常，被 `<span>` 包住的姓名不会误删，同一作者条目里用 `&` 并列的两个人会正确分开。
- 正文残留：Turndown 转义的连字符（`$d$\-dimensional`、表格里的 `\-0.60`）还原为 `-`；`&#160;` 等数字实体解码，控制字符实体不再打断表格行；拆分公式后只含空格的孤行被清掉。
- 公式和代码块内部不再被实体解码、空格清理等后处理改写。

### 改进

- 新增 LaTeX 兼容性回归测试（`tests/ar5iv-latex-compat.test.js`）与 MathJax 兼容断言：每个夹具的每条公式都检查不含 `\bm`、`\textnormal`、`\textsc`。之前只校验 KaTeX 能否解析，这类问题发现不了。
- 架构文档补上两条硬约束：colspan 走 GFM、只有 rowspan 回退 HTML；公式必须能在 MathJax 渲染，不只是 KaTeX。

## [1.3.1] - 2026-11-13

### 改进

- 界面刷新（与 Journal to Markdown、Zhihu to Markdown 同一套视觉）：弹窗改成一张白纸，当前论文是一块浅色面板，任务列表是细线容器；次按钮改为无边浅色块，主按钮纯色，开关、分段选择、输入框统一为 8–14px 圆角。设置页分组改为细线容器，单选卡片选中态只留选中色描边。arXiv 页面上的导出按钮同步换成新样式（8px 圆角、次按钮浅色块）。浅色 / 深色都重新校对了文字与控件对比度（正文次级色 ≥4.5:1，关闭态开关 ≥3:1）。
- Chrome / Edge 包不再带 `browser_specific_settings`；Firefox 包只留 `background.scripts`。与 Journal to Markdown、Zhihu to Markdown 相同。
- `npm run package` 同时打出 Chrome / Edge 与 Firefox 两个 zip（`build/arxiv-md-v<version>-chrome.zip`、`-firefox.zip`）和 `build/SHA256SUMS.txt`。发版只在 `v*` 标签上运行，并核对标签与 `package.json`、`src/manifest.json` 的版本。

## [1.3.0] - 2026-11-03

### 变更

- 视觉：开关、单选卡片的选中态改用中性深色（红色只留给主按钮和错误提示），选中卡片去掉粉底、红图标和红徽标；主按钮改为纯色；关闭态开关更轻；说明文字 13px；统计改为一行四个小数据块。
- 界面语言从页头按钮移到「选项」分组，改为分段选择（与 Journal to Markdown 相同）。
- 弹窗：不是论文页且没有任务时不再显示「PDF 解析任务 / 还没有任务」；空状态图标改为「此页不可用」。
- 设置页改用「to Markdown」系列统一外壳（与 Zhihu to Markdown、Journal to Markdown 相同）：页头为图标、产品名、「设置」和版本号，各分组是同一种卡片；四个选项从复选框改为开关；页脚加上隐私说明、更新日志链接和同系列入口。颜色、字号、焦点环全部改用共用的 `ui-v2.css` tokens，新增三仓库同源的 `series.css`。
- 弹窗「不支持的页面」空状态与另外两款同一写法（图标、标题、去哪里）。
- 商店简短说明改写；新增 `docs/store-listing.md`（中英文名称、简短说明、详细说明、单一用途说明）。
- README 改为 `README.md`（中文）+ `README.en.md`（英文），与另外两款相同；加上同系列一节；设置页截图更新。

## [1.2.2] - 2026-11-01

### 变更

- 权限改为安装 / 更新时一次授予：PaddleOCR 的域名（`paddleocr.aistudio-app.com`、`*.bj.bcebos.com`）和 `declarativeNetRequestWithHostAccess` 从可选权限移入必需权限，Chrome 和 Firefox 包权限相同。使用时不再弹出授权请求，设置页去掉「授权访问」「撤销授权」按钮和「需要授权访问」状态行。没有新增其他域名。
- 使用时零确认：选好后端、填好 Key 就直接解析。去掉首次使用后端前的数据说明确认，以及非 arXiv PDF 发送前的「确认解析」弹窗；旧版本留下的待确认任务改为显示「需重试」（Needs retry），点「重试」直接解析。设置页 PDF 解析分组下方列出 PaddleOCR、MinerU 的隐私政策链接。
- 隐私政策（PRIVACY.md）和 README 的权限说明同步更新。

### 改进

- 界面文案统一精简：统一用「导出」（不再混用「转换」）、「解析服务」（不再写「后端」）；设置页改为「导出方式」「选项」「恢复默认」「测试 Key」等更短的说法；确认框不再以「确定要…吗」开头；页面加载中的状态标签由「不可用」改为「正在加载」。
- 「恢复默认」的确认框写明会同时删除已保存的 API Key（实际行为一直如此）。
- 删除约 20 条已不再使用的界面文案。

## [1.2.1] - 2026-10-30

### 改进

- 界面视觉精修：弹窗主按钮、卡片、提示条、快捷键标签的阴影和描边更细致；当前页面卡片带品牌色浅底和状态圆点；任务列表的删除按钮平时为灰色，悬停才变红；确认框背景轻度模糊。
- 深色模式下主按钮改为深红底白字（原来是浅红底深色字）。
- 设置页改为分组卡片：页眉吸顶；转换模式卡片右上角显示单选指示，选中态改为浅底；高级选项收成紧凑的分隔列表；使用统计改为更轻的数据块。

## [1.2.0] - 2026-10-29

### 新增

- 快捷键没注册上（被别的扩展占用或浏览器保留）时，弹窗底部提示「快捷键未设置 · 去设置」，一键打开浏览器的快捷键页面（Chrome / Brave / Opera 为 `chrome://extensions/shortcuts`，Edge 为 `edge://extensions/shortcuts`，Firefox 显示文字说明）。不需要新权限。
- 下载 PDF 时，如果服务器给出文件大小，进度条显示真实进度；不知道大小时不再显示假的 0%。

### 改进

- 新图标：保留原有造型，换成品牌色，小尺寸下更清晰；工具栏补上 32px 图标。
- 下载失败的原因分得更细：文件不存在、服务器拒绝、服务器出错分别提示。
- 弹窗任务列表：窄窗口下标题单独一行；失败原因最多两行，鼠标悬停看全文；PDF 解析提交后显示「已提交」，不再误显示「已保存」。
- 设置页：提示条不再被底部操作栏挡住；链接的焦点框和点击区域更明显；页脚版权年份自动更新。
- 中文进度文案统一为「正在…」「导出」，按钮名用「」标出；英文 PDF 按钮写作 “by title”，并为读屏软件提供完整说明。
- 语言跟随规则统一：没选语言时一律跟随浏览器。
- 快捷键说明（扩展快捷键页面里看到的那句）跟随中英文界面。
- PaddleOCR 输出质量向 MinerU 看齐：被误识别成表格的图改为从页图裁出图片并保留图注；表格单元格里的裸 LaTeX 补上 `$…$`（`\cite`、`\textbf` 这类文字命令不包）；公式编号写成 `\tag{n}`；被拆成两段的行内公式合并；`\mathrm{}` / `\text{}` 里被拆开的字母拼回去；去掉居中 `div` 和表格的展示属性；被当成页眉丢掉的致谢和编号节标题恢复，层级按编号深度，跨页重复的页眉不算标题。
- 其中三条规则在通用的整理流程里：表格单元格补 `$…$`、行内公式合并、拆开字母拼回。MinerU 结果开启整理（`normalizeMinerU`，默认关）时也会经过这三条；其余几条只作用于 PaddleOCR。

### 修复

- PaddleOCR 解析修好，交付结构和 MinerU 一致：arXiv PDF 先下载再上传（星河拒收 arXiv 链接，错误码 10004），结果改读 JSONL，图片一起下载，打包成 ZIP（`full.md` + `images/`）。上传超时放宽到 5 分钟。
- PaddleOCR 请求规则没就绪时最多等 5 秒并重装，仍不行就提示，不再卡住。
- 弹窗任务列表：认不出的错误显示通用文案，原文只放在悬停提示里；页面卡片新增中性的「已取消」样式（可关闭，10 秒后自动隐藏；带操作按钮的卡片保留到手动关闭，其他已完成卡片 10 秒后收起）；PDF 下载成功卡片不再重复标题。
- ar5iv 返回「No content available」空页面或转换结果为空时，自动改用 PDF，不再保存空的 Markdown。
- 旧式 arXiv 编号（如 `math/0211159`）的 `/html/` 页面也能用快捷键转换。
- 取消下载后，如果页面上已经显示了下载卡片，就不再额外弹系统通知；卡片按下载任务对应，不会串号。
- Chrome / Edge 包不再带 `background.scripts`，Chrome 扩展页不再提示「'background.scripts' requires manifest version of 2 or lower」；Firefox 包用 `npm run build:firefox` 单独构建到 `dist-firefox/`，保留后台脚本。

### 其他

- 可以提交到 Firefox 附加组件商店：加入 Firefox 扩展 ID，后台脚本兼容 Firefox；页面里不再用 `innerHTML` 写入内容。最低 Chrome 版本为 121。
- 安装包更小：去掉约 200KB 的 `icon.svg` 和零散的许可证文件，第三方许可证合并为 `THIRD_PARTY_NOTICES.txt`。

### 依赖

- 依赖：npm audit fix 升级了 webpack 5.112 等传递 dev 依赖；其中 ajv-formats 2→3、es-module-lexer 1→2、commander 8→15 是跨大版本的传递 dev 依赖（node 22 满足）；katex 升到 0.19.1（仅测试使用）。

## [1.1.12] - 2026-10-10

### Added

- Standard mode tries official arXiv HTML at `https://arxiv.org/html/{id}` before ar5iv. PDF remains the fallback when neither HTML source has a convertible paper.

### Changed

- Images resolve against the HTML page that was actually fetched. Official figure paths stay on `arxiv.org`; ar5iv root-relative assets stay on `ar5iv.labs.arxiv.org`.
- The standard-mode button label is `HTML`. The unavailable hint appears only when both HTML sources fail.
- Frontmatter `source` is `arxiv-html` or `ar5iv`. A title broken by a line break stays on one YAML line and one Markdown heading.

## [1.1.11] - 2026-09-28

### Fixed

- The action popup stays 360 by 500 pixels. Viewport units made Chrome collapse it into a strip, so the title, stats, and footer wrapped.

## [1.1.10] - 2026-09-28

### Changed

- `npm run build` writes the unpacked extension to `dist/`. `npm run package` writes `build/arxiv-md-v<version>.zip`.
- Guides now point at the split content-script modules and the shared documentation order.

## [1.1.9] - 2026-09-28

### Added

- Copy BibTeX from the abstract page. The extension prefers arXiv's `/bibtex` record and falls back to the title, authors, and year on the page.
- Abstract tabs now use the paper title, so tab search and bookmarks are readable.

### Fixed

- Block formulas are kept as `$$...$$`. `String.replace` was treating `$$` as a single dollar.
- A deleted MinerU task stays deleted after the service worker restarts.

### Changed

- Split the content script, popup, and MinerU background worker into smaller modules, and added fixture tests for conversion, filenames, ar5iv availability, and MinerU responses.

## [Unreleased]

### Changed
- Every screen is new: popup, abstract page buttons and result card, corner button, settings, preview, batch export, welcome page, notifications and toolbar badge. Your settings, export records and tasks carry over, and exported Markdown is unchanged.
- The popup has one large button. It turns into the progress, and then into the result, in the same place. Copy, preview, images and BibTeX sit right below it, no deeper than before.
- The corner button can be dragged and remembers where you put it. Right-click copies. Hiding it offers an undo.
- Parsing the same PDF twice asks in a card on the page instead of a browser dialog.
- The preview page saves with Ctrl/⌘+S.

### Documentation

- Rewrote the main README, Chinese README, FAQ, architecture guide, development guide, contributing guide, and privacy policy to match the current codebase.
- Added a new `docs/mentor/` maintainer documentation pack for codebase onboarding.
- Clarified the real runtime model:
  - standard mode is `ar5iv -> PDF fallback`
  - MinerU is a separate token-based background workflow
  - the popup is a MinerU task center, not a universal conversion history

## [1.1.7] - 2026-04-26

### Fixes

- Fixed YAML frontmatter corruption when paper titles contain `:`, `#`, or other YAML special characters — values are now safely quoted.
- Fixed PDF button filename format to match Markdown output: now uses `Title (Year).pdf` via `generateFilename()` instead of the raw page title.
- Replaced `setInterval` keep-alive with `chrome.alarms` (`alarms` permission added to manifest), which is the correct MV3 approach.
- Fixed PDF download error propagation: content script now correctly detects and surfaces failures returned by the background handler.
- Fixed incorrect progress indicator showing "Completed" on PDF download failure.

### Improvements

- Unified PDF download path through the background `DOWNLOAD_PDF` handler, removing an in-memory `fetch + createObjectURL` that loaded the entire PDF into the renderer process.
- Merged duplicate `handleStartMinerUTask` / `handleStartMinerUTaskForce` into a shared internal implementation.
- Added `SHOW_NOTIFICATIONS` and `LANGUAGE` to the `STORAGE_KEYS` constant object, eliminating hardcoded storage key strings in `storage.js` and `helpers.js`.
- Removed two dead private methods (`_downloadBlobViaContentScript`, `_downloadMarkdown`) from the main converter.
- Fixed year parenthesis spacing in generated filenames: `Title(Year)` → `Title (Year)`.
- Replaced deprecated `String.prototype.substr` with `substring`.
- Upgraded Babel target from Chrome 88 to Chrome 109, reducing generated polyfill code.
- Webpack config now explicitly controls `process.env.NODE_ENV` injection via `DefinePlugin` with `optimization.nodeEnv: false`, removing reliance on Webpack's implicit behavior.
- MinerU: explicitly set `language: 'en'` in API requests to improve OCR accuracy on English arXiv papers.
- MinerU: added handling for the `converting` task state (format-export phase) with debug logging; updated full state enum in comments.
- MinerU: updated free-tier quota text to reflect current limits (1000 pages/day, priority queue).

## [1.1.6] - 2026-03-14

### Improvements

- Refined popup and settings spacing, typography, focus states, and responsive behavior.
- Added `:focus-visible` treatments and reduced-motion support across the UI.
- Reduced offscreen rendering cost with `content-visibility` and debounced task reloads.

## [1.1.1] - 2026-01-04

### New Features

- Improved math element processing and abstract extraction logic in the converter.
- Added an automated packaging script for generating release ZIP files.

### Fixes

- Minor stability improvements.

## [1.1.0] - 2025-12-24

### New Features

- Added the MinerU task center popup for task status, progress, and follow-up actions.
- Added the background service worker and MinerU task management flow.
- Added persistent task tracking for asynchronous MinerU processing.
- Expanded internationalization across popup and settings.

### Changes

- Refined popup and settings structure and styling.
- Improved MinerU API integration and error handling.

## [1.0.3] - 2025-12-23

### Release

- Prepared the first production-ready packaging flow.

## [1.0.2] - 2025-12-10

### Fixes

- Fixed extension-context invalidation after reload.
- Fixed algorithm block conversion issues.
- Fixed table header rendering problems.
- Improved arXiv button injection stability.

## [1.0.1] - 2025-12-10

### New Features

- Added smarter ar5iv availability checks.
- Added English and Chinese UI switching.
- Simplified popup and settings information architecture.

## [1.0.0] - 2025-12-02

### Initial Release

- Added arXiv abstract-page actions for Markdown and PDF export.
- Added ar5iv-based Markdown conversion.
- Added PDF fallback behavior.
- Added settings, statistics, and browser-extension packaging.

[1.1.6]: https://github.com/Tendo33/arxiv-md/releases/tag/v1.1.6
[1.1.1]: https://github.com/Tendo33/arxiv-md/releases/tag/v1.1.1
[1.1.0]: https://github.com/Tendo33/arxiv-md/releases/tag/v1.1.0
[1.0.3]: https://github.com/Tendo33/arxiv-md/releases/tag/v1.0.3
[1.0.2]: https://github.com/Tendo33/arxiv-md/releases/tag/v1.0.2
[1.0.1]: https://github.com/Tendo33/arxiv-md/releases/tag/v1.0.1
[1.0.0]: https://github.com/Tendo33/arxiv-md/releases/tag/v1.0.0
