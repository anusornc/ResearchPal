/** Create a bilingual image-only paper for practicing OCR. No hidden PDF text. */
import { writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'

const pdf = await PDFDocument.create()
pdf.setTitle('Reading a small study')
pdf.setAuthor('ResearchPal')
pdf.setCreationDate(new Date('2026-01-01T00:00:00Z'))
pdf.setModificationDate(new Date('2026-01-01T00:00:00Z'))
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH })
try {
  const tab = await browser.newPage()
  for (const number of [1, 2]) {
    const png = await tab.evaluate(page => {
      const canvas = document.createElement('canvas')
      canvas.width = 1530
      canvas.height = 1980
      const ctx = canvas.getContext('2d')!
      ctx.scale(2.5, 2.5)
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, 612, 792)
      function line(value: string, y: number, style = '15px Arial', color = '#232d2a', x = 57) {
        ctx.fillStyle = color
        ctx.font = style
        ctx.fillText(value, x, y, 497)
      }
      function rule(y: number) {
        ctx.fillStyle = '#b3c7bf'
        ctx.fillRect(57, y, 498, 1)
      }
      const green = '#196754'
      line('RESEARCH METHODS', 56, 'bold 11px Arial', green)
      line('Practice paper', 56, '12px Arial', green, 472)
      rule(69)
      line(page === 1 ? 'Reading a small study' : 'Checking the evidence', 126, 'bold 34px Georgia', '#152d28')
      line(page === 1 ? 'การอ่านงานวิจัยขนาดเล็ก' : 'การตรวจสอบหลักฐาน', 163, '22px Tahoma', green)
      const heading = (s: string, y: number) => line(s, y, 'bold 20px Georgia')
      const thai = (s: string, y: number) => line(s, y, '16px Tahoma')
      if (page === 1) {
        heading('Abstract', 231)
        line('Does a short walk help students remember new words?', 264)
        line('In this fictional study, twelve students learned ten words.', 289)
        line('Six went for a walk. The other six stayed in the classroom.', 314)
        line('Both groups took the same test the next morning.', 339)
        heading('Methods', 403)
        line('Students chose their own group before reading the list.', 436)
        line('Each student had five minutes to study the same words.', 461)
        line('The teacher recorded the number of correct answers.', 486)
        rule(534)
        line('บทคัดย่อ', 581, 'bold 19px Tahoma', green)
        thai('นักเรียนสิบสองคนเรียนคำศัพท์ใหม่จำนวนสิบคำ', 617)
        thai('นักเรียนหกคนออกไปเดินเล่น อีกหกคนอยู่ในห้องเรียน', 648)
        thai('ทั้งสองกลุ่มทำแบบทดสอบเดียวกันในเช้าวันถัดมา', 679)
      } else {
        heading('Results', 231)
        line('The walking group recalled seven words on average.', 264)
        line('The classroom group recalled six words on average.', 289)
        heading('Limitations', 353)
        line('A small sample limits the conclusions.', 386)
        line('Students who chose to walk may have been more motivated.', 411)
        line('The difference alone does not show that walking helped.', 436)
        heading('Discussion', 499)
        line('How could you design a fairer comparison?', 532)
        line('Which details would you want before trusting the result?', 557)
        rule(596)
        line('ข้อจำกัดของการวิจัย', 639, 'bold 19px Tahoma', green)
        thai('กลุ่มตัวอย่างมีขนาดเล็ก และนักเรียนเลือกกลุ่มด้วยตนเอง', 676)
      }
      rule(726)
      line('ResearchPal    /    Fictional data for reading practice', 751, '12px Arial', green)
      line(String(page), 751, '12px Arial', green, 545)
      return canvas.toDataURL('image/png')
    }, number)
    const image = await pdf.embedPng(png)
    pdf.addPage([612, 792]).drawImage(image, { x: 0, y: 0, width: 612, height: 792 })
  }
  await writeFile('public/scanned-reading.pdf', await pdf.save())
} finally {
  await browser.close()
}
