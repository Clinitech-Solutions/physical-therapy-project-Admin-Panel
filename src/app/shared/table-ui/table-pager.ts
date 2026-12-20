import { Component, ElementRef, EventEmitter, inject, Input, OnChanges, Output, SimpleChanges } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

/** A bounded window derived only from the endpoint's actual total. */
export function pageSegments(page: number, pages: number): (number | string)[] {
  if (pages <= 7) return Array.from({length: pages}, (_, i) => i + 1);
  const selected = new Set([1, pages, page - 1, page, page + 1]);
  if (page <= 3) [2, 3, 4, 5].forEach(n => selected.add(n));
  if (page >= pages - 2) [pages - 4, pages - 3, pages - 2, pages - 1].forEach(n => selected.add(n));
  const result: (number | string)[] = [];
  for (const n of [...selected].filter(n => n >= 1 && n <= pages).sort((a,b) => a-b)) {
    const previous = result.at(-1);
    if (typeof previous === 'number' && n > previous + 1) result.push('gap-' + n);
    result.push(n);
  }
  return result;
}

@Component({
  selector: 'app-table-pager', standalone: true,
  template: `@if(enhanced || total === null || total > 0){
    <footer [class.compact]="compact" [class.enhanced]="enhanced">
      <span class="result-count" role="status">@if(total !== null){ @if(enhanced){ {{ar ? 'عرض' : 'Showing'}} {{start}}–{{end}} {{ar ? 'من' : 'of'}} {{total}} {{recordLabel}} } @else { {{start}}–{{end}} / {{total}} {{recordLabel}} } } @else { {{ar ? 'صفحة' : 'Page'}} {{page}} }</span>
      @if(enhanced){
        <label class="page-size">{{ar ? 'صفوف لكل صفحة' : 'Rows per page'}}
          <select data-page-size [value]="pageSize" [disabled]="disabled || total === 0" (change)="resize(+$any($event.target).value)">
            @for(size of sizes;track size){<option [value]="size" [selected]="size === pageSize">{{size}}</option>}
          </select>
        </label>
      }
      @if(enhanced || total === null || pages > 1){
        <nav [attr.aria-label]="recordLabel + ' · ' + (ar ? 'الصفحات' : 'Pages')">
          @if(enhanced){<button type="button" (click)="select(1)" [disabled]="disabled || page <= 1 || total === 0" [attr.aria-label]="ar ? 'الصفحة الأولى' : 'First page'"><i class="bi bi-chevron-double-left" aria-hidden="true"></i></button>}
          <button type="button" (click)="select(page-1)" [disabled]="disabled || page <= 1" [attr.aria-label]="ar ? 'الصفحة السابقة' : 'Previous page'">@if(enhanced){<i class="bi bi-chevron-left" aria-hidden="true"></i>}@else{ {{ar ? 'السابق' : 'Previous'}} }</button>
          @if(total !== null){
            @for(segment of (enhanced && pages === 0 ? [1] : segments); track segment){
              @if(isNumber(segment)){
                <button type="button" class="number" [class.neighbor]="segment !== 1 && segment !== pages && segment !== page" [attr.aria-current]="segment === page ? 'page' : null" [disabled]="disabled || (enhanced && pages <= 1)" (click)="select(segment)">{{segment}}</button>
              } @else { <span class="ellipsis" aria-hidden="true">…</span> }
            }
          }
          <button type="button" (click)="select(page+1)" [disabled]="disabled || (total === null ? !hasNext : page >= pages)" [attr.aria-label]="ar ? 'الصفحة التالية' : 'Next page'">@if(enhanced){<i class="bi bi-chevron-right" aria-hidden="true"></i>}@else{ {{ar ? 'التالي' : 'Next'}} }</button>
          @if(enhanced){<button type="button" (click)="select(pages)" [disabled]="disabled || total === null || page >= pages" [attr.aria-label]="ar ? 'الصفحة الأخيرة' : 'Last page'"><i class="bi bi-chevron-double-right" aria-hidden="true"></i></button>}
        </nav>
      }
    </footer>
  }`,
  styleUrl: './table-pager.css',
})
export class TablePagerComponent implements OnChanges {
  private readonly translate = inject(TranslateService, {optional: true});
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private restoreFocus = false;
  private restoreSizeFocus = false;
  @Input() total: number | null = 0;
  @Input() page = 1;
  @Input() pageSize = 20;
  @Input() label = '';
  @Input() compact = false;
  @Input() disabled = false;
  @Input() enhanced = false;
  @Input() hasNext = false;
  @Output() pageChange = new EventEmitter<number>();
  @Output() pageSizeChange = new EventEmitter<number>();
  private requested = false;
  get ar() { return this.translate?.currentLang === 'ar'; }
  get recordLabel() { return !this.label || this.label === 'Records' ? (this.ar ? 'سجلات' : 'records') : this.label; }
  get pages() { return Math.ceil((this.total ?? 0) / Math.max(1, this.pageSize)); }
  get start() { return Math.min(this.total ?? 0, (this.page-1) * Math.max(1, this.pageSize) + 1); }
  get end() { return Math.min(this.total ?? 0, this.page * Math.max(1, this.pageSize)); }
  get segments() { return pageSegments(this.page, this.pages); }
  get sizes() { return [...new Set([10,25,50,this.pageSize])].sort((a,b)=>a-b); }
  isNumber(value: number | string): value is number { return typeof value === 'number'; }
  ngOnChanges(changes: SimpleChanges) {
    if(changes['disabled']){
      const host=this.element.nativeElement,doc=host.ownerDocument;
      if(this.disabled && host.contains(doc.activeElement)){this.restoreFocus=true;this.restoreSizeFocus=doc.activeElement?.matches('[data-page-size]') ?? false;}
      if(!this.disabled && this.restoreFocus){
        this.restoreFocus=false;
        const sizeFocus=this.restoreSizeFocus;this.restoreSizeFocus=false;
        setTimeout(()=>{if(!this.disabled && host.isConnected && (doc.activeElement===doc.body || host.contains(doc.activeElement))){((sizeFocus ? host.querySelector<HTMLElement>('[data-page-size]:not(:disabled)') : null) ?? host.querySelector<HTMLButtonElement>('button[aria-current=page]:not(:disabled)') ?? host.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus();}});
      }
    }
    if (changes['page'] || changes['total'] || changes['pageSize'] || changes['disabled']) this.requested = false;
  }
  select(page: number) {
    if (this.disabled || this.requested || page === this.page || page < 1 || (this.total !== null && page > this.pages) || (this.total === null && page > this.page && !this.hasNext)) return;
    this.requested = true;
    this.pageChange.emit(page);
  }
  resize(size: number) {
    if(!this.enhanced || this.disabled || this.requested || this.total === 0 || size === this.pageSize || ![10,25,50].includes(size))return;
    this.requested=true;
    this.pageSizeChange.emit(size);
  }
}
