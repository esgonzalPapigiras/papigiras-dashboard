import { CFB } from 'xlsx';

const hiddenFields = new Set(['coordinatorOficina', 'coordinatorEmpresa']);
const hiddenLabels = new Set(['Oficina', 'Empresa']);
const officeRelationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

export function isHiddenCoordinatorField(key: string): boolean {
  return hiddenFields.has(key);
}

function hiddenHeading(text: string): boolean {
  return hiddenLabels.has(text) || hiddenFields.has(text);
}

function elements(parent: Document | Element, name: string): Element[] {
  return Array.from(parent.getElementsByTagNameNS('*', name));
}

function hideColumn(sheet: Document, index: number): void {
  const data = elements(sheet, 'sheetData')[0];
  let cols = elements(sheet, 'cols')[0];
  if (!cols) {
    cols = sheet.createElementNS(data.namespaceURI, 'cols');
    data.parentNode.insertBefore(cols, data);
  }
  const next = elements(cols, 'col').find(col => Number(col.getAttribute('max')) >= index);
  const entry = sheet.createElementNS(cols.namespaceURI, 'col');
  // Split a shared width/style range so neighbouring columns keep their formatting.
  if (next && Number(next.getAttribute('min')) <= index) {
    const first = Number(next.getAttribute('min')), last = Number(next.getAttribute('max'));
    for (const attr of Array.from(next.attributes)) entry.setAttribute(attr.name, attr.value);
    if (first < index) {
      const left = next.cloneNode(false) as Element;
      left.setAttribute('max', String(index - 1));
      cols.insertBefore(left, next);
    }
    cols.insertBefore(entry, next);
    if (index < last) next.setAttribute('min', String(index + 1));
    else cols.removeChild(next);
  } else {
    cols.insertBefore(entry, next || null);
  }
  entry.setAttribute('min', String(index));
  entry.setAttribute('max', String(index));
  entry.setAttribute('hidden', '1');
}

// Change worksheet visibility only. The signed snapshot, identifiers, original
// values, Excel table, comments and validation must survive a round trip.
export async function coordinatorWorkbook(source: Blob): Promise<Blob> {
  const zip = CFB.read(new Uint8Array(await source.arrayBuffer()), {type:'array'});
  const entry = (path: string) => CFB.find(zip, '/' + path);
  const parser = new DOMParser();
  const decoder = new TextDecoder();
  const xml = (path: string) => {
    const doc = parser.parseFromString(decoder.decode(new Uint8Array(entry(path).content)), 'application/xml');
    if (elements(doc, 'parsererror').length) throw new Error('Planilla de coordinadores inválida');
    return doc;
  };
  const parts = elements(xml('xl/_rels/workbook.xml.rels'), 'Relationship');
  const shared = entry('xl/sharedStrings.xml')
    ? elements(xml('xl/sharedStrings.xml'), 'si').map(si => si.textContent) : [];
  function cellText(cell: Element): string {
    if (!cell) return '';
    const value = cell.textContent || '';
    return (cell.getAttribute('t') === 's' ? shared[Number(value)] || '' : value).trim();
  }
  let changed = false;
  for (const sheet of elements(xml('xl/workbook.xml'), 'sheet')) {
    const name = sheet.getAttribute('name');
    const guide = name === 'Instrucciones' || name === 'Referencias';
    if (!guide && !['Datos', 'Coordinators', 'Coordinadores'].includes(name)) continue;
    const id = sheet.getAttributeNS(officeRelationships, 'id');
    const part = parts.find(rel => rel.getAttribute('Id') === id);
    const target = part.getAttribute('Target');
    const path = target.startsWith('/') ? target.slice(1) : 'xl/' + target;
    const doc = xml(path);
    const rows = elements(doc, 'row');
    let updated = false;
    if (guide) {
      for (const row of rows) {
        if (hiddenHeading(cellText(row.firstElementChild))) {
          row.setAttribute('hidden', '1');
          updated = true;
        }
      }
    } else if (rows.length) {
      for (const cell of elements(rows[0], 'c')) {
        if (!hiddenHeading(cellText(cell))) continue;
        const letters = cell.getAttribute('r').match(/^[A-Z]+/)[0];
        const column = Array.from(letters).reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
        hideColumn(doc, column);
        updated = true;
      }
    }
    if (updated) {
      CFB.utils.cfb_add(zip, '/' + path, new TextEncoder().encode(new XMLSerializer().serializeToString(doc)));
      changed = true;
    }
  }
  return changed ? new Blob([new Uint8Array(CFB.write(zip, {fileType:'zip', type:'array', compression:true}))], {
    type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  }) : source;
}
