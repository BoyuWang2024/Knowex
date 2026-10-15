/** Minimal generated PDF fixture for real reader/capture tests. The drawing and
 * text are synthetic; byte offsets are computed so no external files are needed. */
import { writeFile } from 'node:fs/promises'

export async function writeSamplePdf(path, pages = 1, { outline = false } = {}) {
  const stream = 'BT /F1 24 Tf 50 730 Td (Knowex test document) Tj ET\n0.15 0.45 0.75 rg 50 480 500 180 re f\n0.9 0.65 0.15 rg 360 620 180 60 re f\nBT /F1 16 Tf 50 440 Td (Synthetic evidence for annotation tests.) Tj ET\n'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [3 0 R ${Array.from({ length: pages - 1 }, (_, index) => `${index + 6} 0 R`).join(' ')}] /Count ${pages} >>`,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}endstream`
  ]
  for (let page = 1; page < pages; page++) objects.push(objects[2])
  // Integer destinations exercise PDF.js's zero-based bookmark contract,
  // including the first page. Existing callers retain the same plain fixture.
  if (outline) {
    const root = objects.length + 1, first = root + 1, last = root + 2
    objects[0] = `<< /Type /Catalog /Pages 2 0 R /Outlines ${root} 0 R >>`
    objects.push(`<< /Type /Outlines /First ${first} 0 R /Last ${last} 0 R /Count 2 >>`)
    objects.push(`<< /Title (First page) /Parent ${root} 0 R /Dest [0 /Fit] /Next ${last} 0 R >>`)
    objects.push(`<< /Title (Last page) /Parent ${root} 0 R /Dest [${pages - 1} /Fit] /Prev ${first} 0 R >>`)
  }
  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  for (const [index, value] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf))
    pdf += `${index + 1} 0 obj\n${value}\nendobj\n`
  }
  const start = Buffer.byteLength(pdf)
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`
  await writeFile(path, pdf)
}
