import { TablePagerComponent } from './table-pager';
export { TablePagerComponent } from './table-pager';
import { ActionButtonDirective } from '../action-ui/action-button';
import { afterNextRender, Component, Directive, ElementRef, EventEmitter, inject, Input, OnDestroy, Output } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

@Component({imports:[ActionButtonDirective],selector:'app-table-empty',standalone:true,template:`<div class="table-empty" [class.compact]="compact" role="status"><i class="bi bi-inbox" aria-hidden="true"></i><strong>{{hint || (ar?(canClear?'لا توجد نتائج مطابقة':'لا توجد سجلات'):(canClear?'No matching results':'No records found'))}}</strong>@if(canClear){<button appButton="secondary" type="button" (click)="clear.emit()">{{ar?'مسح الفلاتر':'Clear filters'}}</button>}<ng-content /></div>`,styles:[`:host{display:block;min-width:0}.table-empty{min-height:170px;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:10px;padding:24px 16px;color:var(--text-secondary);text-align:center}.table-empty.compact{min-height:112px;padding:18px 12px}.table-empty>i{font-size:36px;line-height:1;color:var(--text-secondary);opacity:.7}.table-empty strong{font-size:var(--table-empty-title-size,15px);font-weight:600;color:var(--text-primary)}p{font-size:13px;max-width:48ch;margin:0;overflow-wrap:anywhere}button{font:inherit;padding:8px 12px;min-height:40px;border:1px solid var(--border-color);border-radius:7px;background:var(--bg-card);color:var(--text-primary)}`]})
export class TableEmptyComponent {
  private readonly translate=inject(TranslateService,{optional:true});
  get ar(){return this.translate?.currentLang==='ar';}
  @Input() compact=false; @Input() hint=''; @Input() canClear=false;
  @Output() clear=new EventEmitter<void>();
}

@Component({selector:'app-table-loading',standalone:true,template:`<div class="table-loading" role="status" aria-live="polite" [attr.aria-label]="ar?'جارٍ تحميل السجلات':'Loading records'"><span>{{ar?'جارٍ تحميل السجلات':'Loading records'}}…</span><div aria-hidden="true"></div><div aria-hidden="true"></div><div aria-hidden="true"></div></div>`,styles:[`:host{display:block}.table-loading{padding:16px;display:grid;gap:10px;color:var(--text-secondary);font-size:13px}.table-loading div{height:12px;border-radius:4px;background:var(--border-color);opacity:.55;max-width:100%;animation:table-pulse 1.4s ease-in-out infinite}.table-loading div:nth-child(3){width:83%}.table-loading div:nth-child(4){width:91%}@keyframes table-pulse{50%{opacity:.25}}@media(prefers-reduced-motion:reduce){.table-loading div{animation:none}}`]})
export class TableLoadingComponent {private readonly translate=inject(TranslateService,{optional:true});get ar(){return this.translate?.currentLang==='ar';}}

/** Opt-in presentation only: the table keeps Angular ownership and native columns. */
@Directive({selector:'table[appTable]',standalone:true,host:{class:'ui-data-table','[attr.data-ui-table]':'appTable','[attr.data-card-size]':'cardSize'}})
export class TablePresentationDirective implements OnDestroy {
  @Input() appTable:'scroll'|'cards'='scroll';
  @Input() cardSize:'wide'|'medium'|'narrow'='medium';
  private readonly element=inject<ElementRef<HTMLTableElement>>(ElementRef);
  private observer?:MutationObserver;
  constructor(){afterNextRender(()=>{this.enhance();this.observer=new MutationObserver(()=>this.enhance());this.observer.observe(this.element.nativeElement,{childList:true,subtree:true,characterData:true});});}
  private enhance(){
    const table=this.element.nativeElement,headers=Array.from(table.tHead?.rows[0]?.cells??[]);
    headers.forEach(h=>h.setAttribute('scope','col'));
    const rows=Array.from(table.tBodies).flatMap(b=>Array.from(b.rows));
    for(const row of rows){
      if(row.cells.length!==headers.length)continue;
      Array.from(row.cells).forEach((cell,i)=>{
        if(cell.colSpan>1)return;
        const label=headers[i]?.textContent?.trim()??'';
        for(const kind of (cell.getAttribute('data-ui-columns')??'').split(' ').filter(Boolean))cell.classList.remove(kind);
        const columnClasses=['ui-identity','ui-money','ui-count','ui-status','ui-reference','ui-actions'].filter(kind=>headers[i]?.classList.contains(kind));
        cell.classList.add(...columnClasses);cell.setAttribute('data-ui-columns',columnClasses.join(' '));
        if(!cell.hasAttribute('data-label') || cell.hasAttribute('data-ui-label')){cell.setAttribute('data-label',label);cell.setAttribute('data-ui-label','');}
      });
    }
  }
  ngOnDestroy(){this.observer?.disconnect();}
}

@Directive({selector:'[appTableRegion]',standalone:true,host:{class:'ui-table-scroll',role:'region',tabindex:'0','[attr.aria-label]':'label'}})
export class TableRegionDirective {
  private readonly translate=inject(TranslateService,{optional:true});
  get label(){return this.translate?.currentLang==='ar'?'السجلات — تمرير أفقي عند الحاجة':'Records — scroll horizontally when needed';}
}

export const TABLE_UI=[TableEmptyComponent,TableLoadingComponent,TablePagerComponent,TablePresentationDirective,TableRegionDirective] as const;
