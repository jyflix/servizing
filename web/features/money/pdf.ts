import { jsPDF } from 'jspdf'
import { encode } from 'uqr'
import { count, rupees, rupeesInWords, type Paise } from '@shared/money'
import { fmtDate } from '@shared/time'
import { isLatin, RS, tidy, wrap } from './letters'
import { addressOf, lateBasis, lineBasis, methodName, readable, type Invoice, type Receipt } from './words'

/**
 * Bills and receipts on real paper sizes, drawn line by line so the text stays text: it can be searched, copied and read aloud.
 * Only a name in Hindi cannot, because no PDF reader has letters for it: that is set down as a picture. Only loaded when somebody asks
 * for a file.
 */
const INK = '#14201a'
const SOFT = '#55635a'
const LINE = '#cfd7cc'
const ENAMEL = '#1d3ba8'
const GREEN = '#12613a'
const RED = '#a92414'

const en = (text: string) => text
/** `5,801.00` for a column that already says it is in rupees. */
const sum = (paise: Paise) => rupees(paise, { always2: true }).replace('₹', '')
const day = (d: string | Date) => fmtDate(d, { year: true })

/** Pictures of words are as fine as a good printer: 300 dots to the inch, of which a point is the 72nd part. */
const DOTS = 300 / 72
const DOT = 25.4 / 300
let desk: CanvasRenderingContext2D | null = null
/** For measuring and drawing in the app's own letters, which are a little smaller than those of the reader at the same size. */
function pen(size: number, bold: boolean | undefined, on = (desk ??= document.createElement('canvas').getContext('2d')!)) {
  on.font = `${bold ? 700 : 400} ${size * 1.1 * DOTS}px Anek, system-ui, sans-serif`
  return on
}
/** Until its letters are here, a browser measures and draws a name with whatever else it has. */
async function fetchLetters(what: Invoice | Receipt) {
  const text = JSON.stringify(what)
  if (!isLatin(text)) await Promise.all([400, 700].map((weight) => document.fonts.load(`${weight} 40px Anek`, text))).catch(() => {})
}

interface Look {
  size?: number
  bold?: boolean
  colour?: string
  align?: 'right' | 'center'
  max?: number
  /** As a picture. All lines of one text are drawn the same way, as they were measured. */
  drawn?: boolean
}

class Sheet {
  y = 0
  readonly right: number
  constructor(readonly doc: jsPDF, readonly left: number, private readonly foot: string) {
    this.right = doc.internal.pageSize.getWidth() - left
  }
  get width() {
    return this.right - this.left
  }
  get bottom() {
    return this.doc.internal.pageSize.getHeight() - 20
  }
  private type(size: number, bold?: boolean) {
    return this.doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size)
  }
  widthOf(s: string, size: number, bold?: boolean): number {
    return isLatin(s) ? this.type(size, bold).getTextWidth(tidy(s)) : pen(size, bold).measureText(tidy(s)).width * DOT
  }
  lines(s: string, max: number, size = 10, bold?: boolean): string[] {
    if (isLatin(s)) return this.type(size, bold).splitTextToSize(tidy(s), max) as string[]
    const by = pen(size, bold)
    return wrap(tidy(s), max / DOT, (part) => by.measureText(part).width)
  }
  text(s: string, x: number, y: number, { size = 10, bold, colour = INK, align, max, drawn = !isLatin(s) }: Look = {}): number {
    const lines = max ? this.lines(s, max, size, bold) : [tidy(s)]
    const step = size * 0.3528 * 1.25
    if (drawn) lines.forEach((line, i) => this.draw(line, x, y + i * step, { size, bold, colour, align }))
    else this.type(size, bold).setTextColor(colour).text(lines, x, y, { align, lineHeightFactor: 1.25 })
    return lines.length * step
  }
  private draw(line: string, x: number, y: number, { size = 10, bold, colour = INK, align }: Look) {
    const at = pen(size, bold).measureText(line)
    const [up, down, edge] = [Math.ceil(at.actualBoundingBoxAscent) + 2, Math.ceil(at.actualBoundingBoxDescent) + 2, 4]
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(at.width) + 2 * edge
    canvas.height = up + down
    const on = pen(size, bold, canvas.getContext('2d')!)
    on.fillStyle = colour
    on.fillText(line, edge, up)
    const start = x - (align === 'right' ? at.width : align === 'center' ? at.width / 2 : 0) * DOT
    this.doc.addImage(canvas, 'PNG', start - edge * DOT, y - up * DOT, canvas.width * DOT, canvas.height * DOT, undefined, 'FAST')
  }
  rule(y: number, weight = 0.2, colour = LINE) {
    this.doc.setDrawColor(colour).setLineWidth(weight).line(this.left, y, this.right, y)
  }
  /** Starts a new page when the next block would run into the foot. */
  need(height: number) {
    if (this.y + height <= this.bottom) return
    this.doc.addPage()
    this.y = 22
  }
  head(society: Invoice['society'], unit: string) {
    const { doc } = this
    this.text(society.name, this.left, this.y, { size: 18, bold: true })
    this.text(addressOf(society), this.left, this.y + 5.6, { size: 9, colour: SOFT, max: this.width - 46 })
    // The enamel plate from the flat's own door.
    const w = this.widthOf(unit, 15, true) + 9
    const x = this.right - w
    doc.setFillColor(ENAMEL).roundedRect(x, this.y - 6.6, w, 10.4, 1.7, 1.7, 'F')
    doc.setDrawColor('#ffffff').setLineWidth(0.4).roundedRect(x + 0.9, this.y - 5.7, w - 1.8, 8.6, 1.1, 1.1, 'S')
    this.text(unit, x + w / 2, this.y + 0.6, { size: 15, bold: true, colour: '#ffffff', align: 'center' })
    this.y += 11
    this.rule(this.y, 0.7, INK)
    this.rule(this.y + 1.1, 0.2, INK)
    this.y += 10
  }
  facts(items: [string, string][]) {
    const w = this.width / items.length
    let tall = 0
    items.forEach(([k, v], i) => {
      this.text(k, this.left + w * i, this.y, { size: 8, colour: SOFT })
      tall = Math.max(tall, this.text(v, this.left + w * i, this.y + 4.8, { size: 10.5, bold: true, max: w - 4 }))
    })
    this.y += 5 + tall + 4
  }
  /** A rubber stamp, set down by hand and so never quite straight. */
  stamp(word: string, x: number, y: number, colour: string, note?: string) {
    const { doc } = this
    const tilt = 8
    const rad = (tilt * Math.PI) / 180
    doc.setFont('helvetica', 'bold').setFontSize(24)
    const w = doc.getTextWidth(word) + 12
    const h = note ? 17 : 13
    const at = (dx: number, dy: number) => [x + dx * Math.cos(rad) + dy * Math.sin(rad), y - dx * Math.sin(rad) + dy * Math.cos(rad)] as const
    const frame = (inset: number, weight: number) => {
      doc.setLineWidth(weight).setDrawColor(colour)
      const c = [at(-w / 2 + inset, -h / 2 + inset), at(w / 2 - inset, -h / 2 + inset), at(w / 2 - inset, h / 2 - inset), at(-w / 2 + inset, h / 2 - inset)]
      c.forEach(([x1, y1], i) => doc.line(x1, y1, c[(i + 1) % 4]![0], c[(i + 1) % 4]![1]))
    }
    doc.saveGraphicsState()
    doc.setGState(doc.GState({ opacity: 0.82, 'stroke-opacity': 0.82 }))
    frame(0, 1.1)
    frame(1.7, 0.3)
    const wide = doc.getTextWidth(word)
    const [tx, ty] = at(-wide / 2, note ? 1.6 : 3)
    doc.setTextColor(colour).text(word, tx, ty, { angle: tilt })
    if (note) {
      doc.setFontSize(8)
      const [nx, ny] = at(-doc.getTextWidth(note) / 2, 5.9)
      doc.text(note, nx, ny, { angle: tilt })
    }
    doc.restoreGraphicsState()
  }
  qr(text: string, x: number, y: number, size: number) {
    const { data, size: n } = encode(text, { border: 0, ecc: 'M' })
    const cell = size / n
    this.doc.setFillColor('#000000')
    data.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (!row[c]) continue
        let run = 1
        while (row[c + run]) run++
        // A hair wider than the cell, so no white lines show between dots at any zoom.
        this.doc.rect(x + c * cell, y + r * cell, run * cell + 0.02, cell + 0.02, 'F')
        c += run
      }
    })
  }
  /** Written last, when the number of pages is known. */
  end(title: string): Blob {
    const { doc } = this
    const pages = doc.getNumberOfPages()
    const y = doc.internal.pageSize.getHeight() - 11
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p)
      this.rule(y - 4.5)
      this.text(this.foot, this.left, y, { size: 8, colour: SOFT })
      if (pages > 1) this.text(`Page ${p} of ${pages}`, this.right, y, { size: 8, colour: SOFT, align: 'right' })
    }
    doc.setProperties({ title })
    return doc.output('blob')
  }
}

const NO_SIGN = 'Made by computer, so it carries no signature.'

export async function billPdf(b: Invoice): Promise<Blob> {
  await fetchLetters(b)
  const s = new Sheet(new jsPDF({ unit: 'mm', format: 'a4' }), 18, NO_SIGN)
  const { doc, left, right, width } = s
  s.y = 24
  s.head(b.society, b.unit)
  s.text('Maintenance bill', left, s.y, { size: 9, colour: SOFT })
  s.text(b.title, left, s.y + 7.4, { size: 19, bold: true })
  s.text(`Bill ${b.number}`, left, s.y + 13.4, { size: 10, colour: SOFT })
  if (b.status === 'paid') s.stamp('PAID', right - 26, s.y + 4.5, GREEN, day(b.payments.at(-1)?.paidOn ?? b.dueOn))
  if (b.status === 'void') s.stamp('CANCELLED', right - 34, s.y + 4.5, RED)
  s.y += 23
  s.facts([
    ['Billed to', b.billedTo || b.unit],
    ['Flat', [b.flat.layout, b.flat.areaSqft ? `${count(b.flat.areaSqft)} sq ft` : ''].filter(Boolean).join(', ')],
    ['Sent on', day(b.issuedOn)],
    ['Pay by', day(b.dueOn)],
  ])

  const mid = left + width * 0.42
  const heading = (cols: [string, string, string]) => {
    s.rule(s.y, 0.5, INK)
    s.y += 5
    s.text(cols[0], left, s.y, { size: 8.5, colour: SOFT })
    s.text(cols[1], mid, s.y, { size: 8.5, colour: SOFT })
    s.text(cols[2], right, s.y, { size: 8.5, colour: SOFT, align: 'right' })
    s.y += 2.4
    s.rule(s.y)
  }
  const row = (what: string, how: string, amount: string, colour = INK) => {
    const lines = Math.max(s.lines(what, mid - left - 4, 10, true).length, s.lines(how, right - mid - 30, 9.5).length)
    const tall = 3.4 + lines * 4.5
    s.need(tall)
    s.y += 5.2
    s.text(what, left, s.y, { bold: true, max: mid - left - 4 })
    s.text(how, mid, s.y, { size: 9.5, colour: SOFT, max: right - mid - 30 })
    s.text(amount, right, s.y, { bold: true, align: 'right', colour })
    s.y += tall - 5.2
    s.rule(s.y)
  }

  heading(['What for', 'How it was worked out', 'Amount (Rs.)'])
  for (const l of b.lines) row(l.label, lineBasis(l.basis, en), sum(l.amountPaise))
  if (b.gstBasis) row('GST', lineBasis(b.gstBasis, en), sum(b.gstPaise))
  s.need(16)
  s.y += 7
  s.text('This bill', left, s.y, { size: 12, bold: true })
  s.text(`Rs. ${sum(b.totalPaise)}`, right, s.y, { size: 15, bold: true, align: 'right' })
  s.y += 3.4
  s.rule(s.y, 0.5, INK)
  s.y += 5
  s.y += s.text(rupeesInWords(b.totalPaise), left, s.y, { size: 9.5, colour: SOFT, max: width })

  const late = b.late.filter((x) => x.amountPaise > 0)
  if (late.length) {
    s.need(24)
    s.y += 7
    s.text('Late charge', left, s.y, { size: 12, bold: true })
    s.y += 4.6
    s.text(`Because the bill was not fully paid by ${day(b.dueOn)}. It stops the day the bill is paid.`, left, s.y, { size: 9, colour: SOFT })
    s.y += 2.4
    for (const x of late) row(`${day(x.from)} to ${day(x.to)}`, lateBasis(x.basis, en), sum(x.amountPaise))
  }
  if (b.payments.length) {
    s.need(24)
    s.y += 9
    s.text('What was paid', left, s.y, { size: 12, bold: true })
    s.y += 3
    for (const p of b.payments) row(`${day(p.paidOn)}, ${p.fromAdvance ? 'from the advance' : methodName(p.method, en)}`, [p.reference && readable(p.reference), p.receiptNo && `receipt ${p.receiptNo}`].filter(Boolean).join(', '), sum(p.amountPaise), GREEN)
  }
  if (b.cancelled) {
    s.need(16)
    s.y += 9
    s.y += s.text(`Cancelled${b.cancelled.on ? ` on ${day(b.cancelled.on)}` : ''}${b.cancelled.by ? ` by ${b.cancelled.by}` : ''}. ${b.cancelled.reason}`, left, s.y, { colour: RED, max: width })
    return s.end(`Bill ${b.number}`)
  }

  s.need(20)
  s.y += 7
  doc.setFillColor('#eef1ec').roundedRect(left, s.y, width, 12, 2, 2, 'F')
  s.text(b.outstandingPaise > 0 ? 'Left to pay' : 'Nothing left to pay', left + 5, s.y + 7.6, { size: 11, bold: true })
  s.text(`Rs. ${sum(b.outstandingPaise)}`, right - 5, s.y + 7.7, { size: 13, bold: true, align: 'right' })
  s.y += 12

  if (b.outstandingPaise > 0 && b.upi?.link) {
    s.need(34)
    s.y += 6
    s.qr(b.upi.link, left, s.y, 28)
    const x = left + 34
    s.text('Pay with any UPI app', x, s.y + 4.4, { size: 12, bold: true })
    s.text('Scan this code. The amount and your flat number are filled in.', x, s.y + 9.8, { colour: SOFT })
    s.text(`UPI ID: ${b.upi.upiId}`, x, s.y + 16.4, { bold: true })
    s.text(`Paid to: ${b.upi.payee || b.society.name}`, x, s.y + 21.4, { colour: SOFT })
    s.text('Then tell the office the 12-digit UPI reference, in the app or at the desk.', x, s.y + 26.8, { colour: SOFT })
    s.y += 28
  }
  return s.end(`Bill ${b.number}`)
}

export async function receiptPdf(r: Receipt): Promise<Blob> {
  await fetchLetters(r)
  const s = new Sheet(new jsPDF({ unit: 'mm', format: 'a5', orientation: 'landscape' }), 15, NO_SIGN)
  const { doc, left, right, width } = s
  // The frame every receipt book has.
  doc.setDrawColor(INK).setLineWidth(0.6).rect(7, 7, 196, 134)
  doc.setLineWidth(0.2).rect(8.3, 8.3, 193.4, 131.4)
  s.y = 22
  s.head(r.society, r.unit)
  s.y -= 2
  s.text('RECEIPT', left + width / 2, s.y, { size: 13, bold: true, align: 'center' })
  s.text(`No. ${r.receiptNo}`, left, s.y, { size: 10.5, bold: true })
  s.text(day(r.paidOn), right, s.y, { size: 10.5, bold: true, align: 'right' })
  s.y += 9
  const written = (label: string, value: string, bold = true) => {
    doc.setFont('helvetica', 'normal').setFontSize(9.5)
    const x = left + doc.getTextWidth(label) + 3
    s.text(label, left, s.y, { size: 9.5, colour: SOFT })
    const lines = s.lines(value, right - x, 11, bold)
    for (const [i, line] of lines.entries()) {
      s.text(line, x, s.y, { size: 11, bold, drawn: !isLatin(value) })
      doc.setDrawColor(SOFT).setLineWidth(0.15).setLineDashPattern([0.4, 0.7], 0).line(x, s.y + 1.4, right, s.y + 1.4).setLineDashPattern([], 0)
      if (i < lines.length - 1) s.y += 6.4
    }
    s.y += 8.2
  }
  written('Received with thanks from', `${r.from || r.unit}, ${r.unit}`)
  written('the sum of', r.inWords)
  written('by', [methodName(r.method, en), r.reference && `reference ${readable(r.reference)}`].filter(Boolean).join(', '))
  const towards = [...r.appliedTo.map((a) => `${a.title} (${a.number}) ${RS}${sum(a.amountPaise)}`), ...(r.advancePaise > 0 ? [`advance ${RS}${sum(r.advancePaise)}`] : [])]
  // A long payment can clear many months. The rest are named on the bills themselves.
  written('towards', towards.length > 4 ? `${towards.slice(0, 3).join('; ')}; and ${towards.length - 3} more` : towards.join('; '), false)
  if (r.note) written('Note', r.note, false)

  const box = 112
  doc.setFont('helvetica', 'bold').setFontSize(18)
  const amount = `Rs. ${sum(r.amountPaise)}`
  doc.setDrawColor(INK).setLineWidth(0.7).roundedRect(left, box, doc.getTextWidth(amount) + 12, 14, 1.5, 1.5, 'S')
  s.text(amount, left + 6, box + 9.4, { size: 18, bold: true })
  s.stamp('PAID', right - 70, box + 6.5, GREEN)
  if (r.confirmedBy) {
    s.text(r.confirmedBy, right, box + 7, { bold: true, align: 'right' })
    s.text(`Accounts, ${r.confirmedAt ? day(r.confirmedAt) : ''}`, right, box + 12, { size: 8.5, colour: SOFT, align: 'right' })
  }
  return s.end(`Receipt ${r.receiptNo}`)
}

const safe = (s: string) => s.replace(/[/\\:*?"<>|]+/g, '-')
export const billFile = (b: Pick<Invoice, 'number' | 'unit' | 'title'>) => safe(`${b.unit} ${b.title} bill ${b.number}.pdf`)
export const receiptFile = (r: Pick<Receipt, 'receiptNo' | 'unit'>) => safe(`${r.unit} receipt ${r.receiptNo}.pdf`)
