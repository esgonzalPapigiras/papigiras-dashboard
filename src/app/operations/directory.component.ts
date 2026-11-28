import { Report } from './report';
import { Component, ContentChild, EventEmitter, Output, ElementRef, Input, OnChanges, TemplateRef, ViewChild } from '@angular/core';
import { coordinatorBirthDate, directories, DirectorySection, DirectoryField, DirectoryFilter, directoryFilterOptions, directoryTitle, fieldValue, selectRecords } from './directory';
import { initials } from './season';
import { DirectoryPortraits } from './directory-portraits';

@Component({selector:'app-directory', templateUrl:'./directory.component.html', styleUrls:['./directory.component.scss'], providers:[DirectoryPortraits]})
export class DirectoryComponent implements OnChanges {
  @Input() loading = false;
  @Input() failed = false;
  @Output() retry = new EventEmitter<void>();
  @Input() kind: string;
  @Input() records: any[] = [];
  @Input() rowActions?: TemplateRef<any>;
  @ContentChild(TemplateRef) actions: TemplateRef<any>;
  @ViewChild('detailHeading') detailHeading: ElementRef<HTMLElement>;
  spec: DirectorySection;
  sortedBy: DirectoryField;
  fields: DirectoryField[] = [];
  rows: any[] = [];
  filters: DirectoryFilter[] = [];
  filterOptions: Record<string, string[]> = {};
  selectedFilters: Record<string, string> = {};
  filtersOpen = window.matchMedia('(min-width:761px)').matches;
  selected: any;
  query = '';
  reverse = false;
  page = 0;
  pageSize = 10;
  compactDetail = false;
  initials = initials;
  value = fieldValue;
  private trigger: HTMLElement;
  constructor(public portraits: DirectoryPortraits) {}

  ngOnChanges() {
    const current = directories[this.kind];
    if (this.spec !== current) {
      this.spec = current;
      this.sortedBy = current.title;
      this.fields = [current.title, ...current.detail];
      this.filters = current.filters || [];
      this.selectedFilters = {};
    }
    this.portraits.index(this.kind, this.records || []);
    this.refreshOptions();
    if (this.filters.length === 1) {
      const key = this.filters[0].key;
      if (!this.filterOptions[key].includes(this.selectedFilters[key])) delete this.selectedFilters[key];
    }
    this.update(false);
  }
  exportRows = (): Report => ({
    title: this.spec.plural,
    context: [this.query && 'Búsqueda: '+this.query,
      ...this.filters.filter(f => this.selectedFilters[f.key]).map(f => f.name+': '+this.selectedFilters[f.key]),
      'Orden: '+this.sortedBy.name+' '+(this.reverse?'descendente':'ascendente')].filter(Boolean).join(' · '),
    columns: this.fields.map(f=>f.name),
    rows: this.rows.map(row=>[this.title(row), ...this.spec.detail.map(f=>fieldValue(row,f))])
  });
  title(r: any) { return directoryTitle(r,this.spec); }
  subtitle(r: any) {
    if (this.kind === 'coordinator') {
      const date = coordinatorBirthDate(r.coordinatorFechaNacimiento);
      return date ? 'Nacimiento · ' + date : '';
    }
    return this.spec.subtitle.map(k=>r[k]).filter(Boolean).join(' · ');
  }
  key(r: any) { return r[this.spec.id] ?? this.title(r); }
  get filterCount() { return Object.keys(this.selectedFilters).length; }
  setFilter(key: string, value: string) {
    if (value) this.selectedFilters[key] = value;
    else delete this.selectedFilters[key];
    this.refreshOptions();
    this.update();
  }
  private refreshOptions() {
    this.filterOptions = directoryFilterOptions(this.filters, this.records || [], this.selectedFilters);
  }
  update(reset = true) {
    this.rows = selectRecords(this.spec,this.records,this.query,this.selectedFilters,this.sortedBy,this.reverse);
    this.page = reset ? 0 : Math.min(this.page,this.pageCount-1);
    this.selectVisible();
  }
  private selectVisible() {
    const visible = this.rows.slice(this.page*this.pageSize,(this.page+1)*this.pageSize);
    const retained = this.selected && visible.find(r=>this.key(r)===this.key(this.selected));
    this.selected = retained || visible[0];
    if (!retained) this.compactDetail = false;
    this.portraits.page(this.loading || this.failed ? [] : visible, this.selected);
  }
  get pageCount() { return Math.max(1,Math.ceil(this.rows.length/this.pageSize)); }
  select(row: any, button: HTMLElement) {
    this.selected = row; this.compactDetail=true; this.trigger=button;
    this.portraits.page(this.rows.slice(this.page*this.pageSize,(this.page+1)*this.pageSize), row);
    if (window.matchMedia('(max-width:760px)').matches) setTimeout(()=>this.detailHeading?.nativeElement.focus());
  }
  back() { this.compactDetail=false; setTimeout(()=>this.trigger?.focus()); }
  turn(delta: number) { this.page+=delta; this.selected=undefined; this.selectVisible(); }
  clearFilters() { this.selectedFilters={}; this.refreshOptions(); this.update(); }
  clear() { this.query=''; this.clearFilters(); }
}
