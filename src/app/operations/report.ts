import { PREPARATION, readinessStatus, Trip } from './season';

export type ReportCell = string | number;
export interface Report {
  title: string;
  context?: string;
  columns: string[];
  rows: ReportCell[][];
}
export type ReportFormat = 'xlsx' | 'pdf';

export function tripReport(title: string, context: string, trips: Trip[]): Report {
  return {
    title, context,
    columns: ['Colegio', 'Curso', 'Código', 'Destino', 'Temporada', 'Salida', 'Regreso', 'Pasajeros', ...PREPARATION.map(p => p.key)],
    rows: trips.map(t => [t.school, t.course, t.code, t.destination, t.season, t.start, t.end, t.passengers ?? 'Por verificar', ...PREPARATION.map(p => readinessStatus(t, p.key))])
  };
}

export async function reportBlob(report: Report, format: ReportFormat, date = new Date()): Promise<Blob> {
  const stamp = new Intl.DateTimeFormat('es-CL', {dateStyle:'medium', timeStyle:'short', timeZone:'America/Santiago'}).format(date);
  if (format === 'xlsx') {
    const xlsx = await import('xlsx');
    const book = xlsx.utils.book_new();
    const sheet = xlsx.utils.aoa_to_sheet([report.columns, ...report.rows]);
    sheet['!autofilter'] = { ref: sheet['!ref'] };
    sheet['!cols'] = report.columns.map((c,i) => ({wch: Math.min(48, report.rows.reduce((n,r) => Math.max(n,String(r[i] ?? '').length), c.length) + 2)}));
    xlsx.utils.book_append_sheet(book, sheet, 'Datos');
    const info = xlsx.utils.aoa_to_sheet([['Informe',report.title],['Vista',report.context || 'Todos los registros'],['Fecha (Chile)',stamp],['Registros',report.rows.length]]);
    info['!cols'] = [{wch:20},{wch:85}];
    xlsx.utils.book_append_sheet(book, info, 'Resumen');
    return new Blob([xlsx.write(book,{type:'array',bookType:'xlsx'})], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  }
  const [{jsPDF}, {autoTable}] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const pdf = new jsPDF({orientation:report.columns.length>5?'landscape':'portrait', format:report.columns.length>10?'a3':'a4', compress:true});
  pdf.setProperties({title:report.title, creator:'Papigiras'});
  pdf.setFont('helvetica','bold');
  pdf.setFontSize(17);
  pdf.setTextColor(16,54,48);
  pdf.text(report.title,14,18);
  pdf.setFont('helvetica','normal');
  pdf.setFontSize(9);
  const width = pdf.internal.pageSize.getWidth();
  const details = pdf.splitTextToSize([report.context, stamp+' (Chile)', report.rows.length+' registros'].filter(Boolean).join('  ·  '),width-28);
  pdf.text(details,14,25);
  autoTable(pdf,{head:[report.columns],body:report.rows,startY:29+details.length*4, margin:{top:15,left:14,right:14,bottom:17},
    styles:{font:'helvetica',fontSize:8,cellPadding:2.1,overflow:'linebreak',textColor:[29,52,48]},headStyles:{fillColor:[24,98,87],textColor:255},
    alternateRowStyles:{fillColor:[244,248,246]}, showHead:'everyPage'});
  const pages = pdf.getNumberOfPages();
  for (let i=1;i<=pages;i++) {
    pdf.setPage(i);
    pdf.setFontSize(8);
    pdf.setTextColor(63,83,77);
    pdf.text('Papigiras  ·  '+i+' / '+pages,width-14,pdf.internal.pageSize.getHeight()-8,{align:'right'});
  }
  return pdf.output('blob');
}
