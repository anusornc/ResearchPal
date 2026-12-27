/** Build the original reading sample and its removable example highlights together. */
import { writeFile } from 'node:fs/promises'
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib'

const pdf = await PDFDocument.create()
const title = 'The Spacing Effect in Human Memory'
pdf.setTitle(title)
pdf.setAuthor('ResearchPal')
pdf.setCreator('ResearchPal')
pdf.setProducer('ResearchPal • pdf-lib')
pdf.setCreationDate(new Date('2026-01-01T00:00:00Z'))
pdf.setModificationDate(new Date('2026-01-01T00:00:00Z'))
const roman = await pdf.embedFont(StandardFonts.TimesRoman)
const italic = await pdf.embedFont(StandardFonts.TimesRomanItalic)
const bold = await pdf.embedFont(StandardFonts.TimesRomanBold)
const sans = await pdf.embedFont(StandardFonts.Helvetica)
const heavy = await pdf.embedFont(StandardFonts.HelveticaBold)
const color = (hex: string) => rgb(...[0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number])
const ink = color('202526'), muted = color('5D676A'), line = color('CBD4D4'), green = color('16725D')
const width = 612, height = 792, margin = 56, end = width - margin, measure = end - margin
const size = 13, leading = 18
let page: PDFPage
let y = 0
const highlights: object[] = []

function print(text: string, x: number, top: number, font: PDFFont = roman, pt = size, fill = ink) {
  page.drawText(text, { x, y: height - top, size: pt, font, color: fill })
}
function right(text: string, x: number, top: number, font = sans, pt = 9, fill = muted) {
  print(text, x - font.widthOfTextAtSize(text, pt), top, font, pt, fill)
}
function rule(x: number, top: number, stop: number, bottom = top, thickness = .7, fill = line, dash?: number[]) {
  page.drawLine({ start: { x, y: height - top }, end: { x: stop, y: height - bottom }, thickness, color: fill, dashArray: dash })
}
function start() {
  page = pdf.addPage([width, height])
  const n = pdf.getPageCount()
  print('COGNITIVE SCIENCE', margin, 42, heavy, 8.7, green)
  rule(margin + 99, 35, margin + 99, 43)
  print('Research brief', margin + 111, 42, sans, 9.3, muted)
  right(n === 1 ? 'ResearchPal   /   Reading sample' : title, end, 42)
  rule(margin, 54, end)
  rule(margin, 737, end)
  print('ResearchPal     •     Learning and Memory', margin, 755, sans, 9, muted)
  right(String(n), end, 755, heavy, 9)
  y = 88
}
function section(text: string) {
  print(text, margin, y, bold, 17)
  y += 23
}
function paragraph(copy: string, annotation?: { color: string, answer: string }) {
  const text = copy.replaceAll('|', '')
  const selection = copy.split('|')[1]
  const from = selection ? text.indexOf(selection) : -1
  const rows: string[] = []
  let row = ''
  for (const word of text.split(' ')) {
    const test = row ? row + ' ' + word : word
    if (roman.widthOfTextAtSize(test, size) > measure) {
      rows.push(row)
      row = word
    } else row = test
  }
  rows.push(row)
  let cursor = 0
  const rects = []
  for (const ln of rows) {
    print(ln, margin, y)
    const a = Math.max(0, from - cursor), b = Math.min(ln.length, from + (selection?.length ?? 0) - cursor)
    if (selection && b > a) {
      const x = margin + roman.widthOfTextAtSize(ln.slice(0, a), size)
      rects.push({ x: x / width, y: (y - size * .83) / height,
        w: roman.widthOfTextAtSize(ln.slice(a, b), size) / width, h: (size * 1.08) / height })
    }
    y += leading
    cursor += ln.length + 1
  }
  if (selection && annotation) {
    highlights.push({ id: 'example-' + pdf.getPageCount(), page: pdf.getPageCount(),
      text: selection, rects, ...annotation, source: 'Example', followUps: [] })
  }
  y += 9
}
function checkSpace() {
  if (y > 740) throw new Error('Content overflows page ' + pdf.getPageCount() + ' at ' + y)
}

function figure() {
  const top = y + 12, left = margin + 42, w = measure - 58, h = 122
  const orange = color('D28246'), teal = color('16836D')
  const legend = (x: number, label: string, c: typeof ink, broken = false) => {
    rule(x, top - 21, x + 22, top - 21, 1.8, c, broken ? [4, 2] : undefined)
    print(label, x + 28, top - 18, sans, 9.3, muted)
  }
  legend(end - 230, 'Spaced practice', teal)
  legend(end - 112, 'Massed practice', orange, true)
  print('Recall (%)', margin, top - 18, heavy, 9.3, muted)
  for (let n = 0; n <= 4; n++) {
    const ty = top + n * h / 4
    rule(left, ty, left + w, ty, .6, color('DCE3E3'))
    right(String(100 - 25 * n), left - 9, ty + 3)
  }
  for (let day = 0; day <= 8; day += 2) {
    const x = left + day * w / 8
    if (day === 2 || day === 4) rule(x, top, x, top + h, .8, line, [2, 3])
    print(String(day), x - 2.5, top + h + 14, sans, 9, muted)
  }
  const point = (day: number, value: number) => ({ x: left + w * day / 8, y: height - top - (1 - value) * h })
  const curve = (a: number, b: number, initial: number, rate: number, c: typeof ink, dashed = false) => {
    let last = point(a, initial)
    for (let i = 1; i <= (b - a) * 12; i++) {
      const next = point(a + i / 12, .1 + (initial - .1) * Math.exp(-rate * i / 12))
      if (!dashed || i % 3 !== 0) page.drawLine({ start: last, end: next, thickness: 1.9, color: c })
      last = next
    }
    return last
  }
  curve(0, 8, 1, .38, orange, true)
  for (const [a, b, rate] of [[0, 2, .46], [2, 4, .23], [4, 8, .11]] as const) {
    const last = curve(a, b, .96, rate, teal)
    if (b < 8) page.drawLine({ start: last, end: point(b, .96), thickness: 1.8, color: teal })
    page.drawCircle({ ...point(a, .96), size: 3.1, color: teal })
  }
  print('Days since first study', left + w / 2 - 43, top + h + 30, sans, 9.3, muted)
  y = top + h + 53
  print('Figure 1.', margin, y, bold, 11)
  print('Illustrative recall curves for two study schedules. The values are hypothetical.', margin + 46, y, italic, 11)
  y += 34
}

start()
print(title, margin, 99, bold, 28.5)
print('How the timing of practice shapes long-term recall', margin, 124, italic, 15, muted)
y = 166
section('Abstract')
paragraph('How much of what we learn today will we remember next week? Research on the spacing effect suggests that timing matters. |Distributing study sessions over time leads to better long-term retention than concentrating the same amount of study into a single session.| This brief examines how the interval between sessions interacts with the delay before a final test.', {
  color: 'yellow',
  answer: 'You remember more in the long run when you spread your studying across several days. The total amount of study time stays the same. What changes is when you use it.',
})
y += 4
section('1   Introduction')
paragraph('A student who spends an hour reviewing a chapter may feel fluent by the end of the session. That feeling says little about what the student will recall a week later. A second student could divide the hour into three shorter sessions, returning to the same material after a delay.')
paragraph('This comparison separates two schedules of practice. In massed practice, repeated encounters follow one another closely. In spaced practice, time passes between encounters. Figure 1 illustrates how a return to the material can change the pattern of forgetting.')
y += 12
figure()
checkSpace()

start()
section('2   What changes between study sessions?')
paragraph('Reading the same sentence twice in a row can be deceptively easy. Its meaning and wording may still be active in memory. On a later day, the reader has to reconstruct more of the idea from the cues on the page.')
paragraph('One account of spacing focuses on that act of retrieval. A second encounter may bring back a memory of the first one. Another account emphasizes the different contexts in which a learner encounters an idea. A later encounter may add cues that help the learner find the idea again.')
paragraph('Neither account predicts that every delay will help. |A gap must be long enough to make retrieval effortful, yet short enough for the learner to recover the earlier material.| Beyond that point, learners may need feedback or an opportunity to relearn what they have forgotten.', {
  color: 'mint',
  answer: 'A useful review takes a little work. Reviewing immediately can feel easy because the answer is still fresh. Waiting too long may leave you with no memory to retrieve.',
})
y += 8
section('3   Two intervals, two different questions')
paragraph('An experiment on spacing has at least two clocks. The first measures the time from the initial study session to the review. This is the interstudy interval. The second measures the time between the last review and the test. This is the retention interval.')
paragraph('Suppose a reader studies a paper on Monday, reviews it on Thursday and answers questions the following Thursday. The interstudy interval is three days, and the retention interval is seven days. Moving only the test changes the second interval while keeping the first fixed.')
paragraph('A quantitative review by Cepeda and colleagues (2006) found that the interval associated with the best later recall depended on the delay before the test. Comparing two schedules without reporting both intervals can therefore obscure an important part of the result.')
y += 8
section('3.1   What should be held constant?')
paragraph('A comparison is easiest to interpret when both groups work with the same material, have equal study time and take the same final test. Extra quizzes or feedback in one condition introduce other possible reasons for a difference in recall.')
checkSpace()

start()
section('4   Finding a useful interval')
paragraph('A fixed schedule is appealing because it is easy to follow. Yet the useful delay before a review can depend on how far into the future the learner wants to remember the material. The best schedule for a quiz on Friday may differ from the best schedule for an exam next term.')
paragraph('Cepeda and colleagues (2008) varied the time between study sessions and the time before the final test. |As the delay before the final test increased, the gap associated with the best recall also grew.| At a given test delay, however, making the gap longer eventually reduced recall.', {
  color: 'blue',
  answer: 'If you need to remember something for longer, a longer gap between reviews may help. That does not mean an unlimited delay is better. The best interval depends on the goal.',
})
y += 7
section('4.1   Comparing schedules')
paragraph('Consider three schedules for the same sixty minutes of review. Each row describes a different placement of study time. The entries are examples of an experimental design, rather than observed test scores.')
const rows = [
  ['Schedule', 'Day 1', 'Day 3', 'Day 5', 'Total'],
  ['Massed', '60 min', '—', '—', '60 min'],
  ['Two sessions', '30 min', '—', '30 min', '60 min'],
  ['Three sessions', '20 min', '20 min', '20 min', '60 min'],
]
rule(margin, y - 6, end, y - 6, 1, muted)
for (const [index, cells] of rows.entries()) {
  for (const [i, cell] of cells.entries()) print(cell, margin + [9, 166, 255, 344, 432][i]!, y + 12, index ? roman : heavy, 11)
  y += 27
  rule(margin, y - 6, end)
}
print('Table 1.', margin, y + 13, bold, 11)
print('Three ways to distribute one hour of review across five days.', margin + 42, y + 13, italic, 11)
y += 54
section('4.2   Reading the comparison critically')
paragraph('If all three groups take a test on Day 6, the massed group has waited longer since its last study session. The other groups have studied more recently. A fair test of the gap alone would also control the time between the last session and the assessment.')
paragraph('The example shows why the date of the final review deserves attention. Two studies can report the same amount of practice and still answer quite different questions about memory.')
checkSpace()

start()
section('5   Implications for reading research')
paragraph('Researchers can apply the idea of spacing to their own reading by returning to an argument after a break. A first pass might identify the main claim. A later pass could reconstruct the logic of a figure or examine the assumptions behind a result.')
paragraph('A practical exercise is to write down a question alongside a difficult passage. When returning to the paper, try to answer it before looking back at the original wording. Then compare the answer with the passage and correct any discrepancy.')
y += 8
section('5.1   Limits of the evidence')
paragraph('Learning a set of facts and understanding a complex theory place different demands on a reader. Evidence about the timing of verbal recall cannot by itself specify an ideal timetable for understanding every kind of research paper.')
paragraph('The curves on the first page illustrate a possible trajectory. Their slopes and heights were chosen to show the difference between schedules. They do not estimate an effect size or reproduce a dataset from either of the studies below.')
y += 8
section('6   Conclusion')
paragraph('When people study for the same total time, the placement of that time can influence what they remember later. The relevant question for a reader is how the interval between encounters relates to the point at which the knowledge will be needed again.')
y += 10
section('References')
paragraph('Cepeda, N. J., Pashler, H., Vul, E., Wixted, J. T., & Rohrer, D. (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. Psychological Bulletin, 132(3), 354–380. https://doi.org/10.1037/0033-2909.132.3.354')
paragraph('Cepeda, N. J., Vul, E., Rohrer, D., Wixted, J. T., & Pashler, H. (2008). Spacing effects in learning: A temporal ridgeline of optimal retention. Psychological Science, 19(11), 1095–1102. https://doi.org/10.1111/j.1467-9280.2008.02209.x')
checkSpace()
await writeFile('public/spacing-effect.pdf', await pdf.save())
await writeFile('src/reader/sample.json', JSON.stringify(highlights, null, 2) + '\n')
