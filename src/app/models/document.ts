export class DocumentDTO {
  documentId: string | null;
  documentType: string;   // human readable: Programa, Seguro...
  typeKey: string;        // internal key: gira, poliza, contract, manifiesto
  documentName: string | null;
  tourId: string;
  visibleToAll: boolean;
  
  constructor(
    documentId: string | null,
    documentType: string,
    typeKey: string,
    documentName: string | null,
    tourId: string,
    visibleToAll: boolean
  ) {
    this.documentId = documentId
    this.documentType = documentType;
    this.typeKey = typeKey;
    this.documentName = documentName;
    this.tourId = tourId;
    this.visibleToAll = visibleToAll;
  }
}

export const tripDocumentTypes = new Map<string, string>([
  ['gira','Programa'], ['poliza','Seguro'], ['contract','Contrato'], ['manifiesto','Manifiesto']
]);
export function documentLabel(type: string): string {
  if (type === 'extra') return 'Documento extra';
  return tripDocumentTypes.get(type) || type || 'Documento';
}

export function teamOnlyDocument(doc: DocumentDTO): boolean {
  return [doc.documentName, doc.documentType].some(value => ['nomina alumnos', 'nominaalumnos.pdf'].includes((value || '').toLowerCase()));
}

export function documentAudience(doc: DocumentDTO): string {
  return doc.visibleToAll === true && !teamOnlyDocument(doc) ? 'Visible para apoderados y alumnos' : 'Solo el equipo de la gira';
}
