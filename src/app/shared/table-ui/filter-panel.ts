import { Component, ElementRef, EventEmitter, inject, Input, OnChanges, Output } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { ActionButtonDirective } from '../action-ui/action-button';

/** Projection preserves each screen's form, draft state and query semantics. */
@Component({
  selector:'app-filter-panel', standalone:true, imports:[ActionButtonDirective],
  template:`<div class="ui-filter-basic">
    <ng-content select="[filterBasic]" />
    @if(hasAdvanced){<button appButton="secondary" type="button" class="ui-filter-toggle" [attr.aria-expanded]="open" [attr.aria-controls]="panelId" (click)="setOpen(!open)"><i class="bi bi-funnel" aria-hidden="true"></i> {{ar ? 'الفلاتر' : 'Filters'}} @if(activeCount){<span class="ui-filter-count">{{activeCount}}</span>}</button>}
    <ng-content select="[filterApply]" />
  </div>
  <div class="ui-filter-panel" [id]="panelId" [hidden]="!open || !hasAdvanced" role="region" [attr.aria-label]="ar ? 'فلاتر إضافية' : 'Additional filters'" (keydown.escape)="close($event)"><ng-content select="[filterAdvanced]" /></div>
  <ng-content />`,
})
export class FilterPanelComponent implements OnChanges {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly translate = inject(TranslateService, {optional:true});
  @Input({required:true}) panelId = '';
  @Input() open = false;
  @Input() activeCount = 0;
  @Input() hasAdvanced = true;
  @Output() openChange = new EventEmitter<boolean>();
  get ar() { return this.translate?.currentLang === 'ar'; }
  ngOnChanges() { if (!this.open && this.element.nativeElement.querySelector('.ui-filter-panel')?.contains(this.element.nativeElement.ownerDocument.activeElement)) this.focusToggle(); }
  setOpen(open:boolean) { this.open=open; this.openChange.emit(open); if(!open)this.focusToggle(); }
  close(event:Event) { event.preventDefault(); this.setOpen(false); }
  private focusToggle() { this.element.nativeElement.querySelector<HTMLButtonElement>('.ui-filter-toggle')?.focus(); }
}
