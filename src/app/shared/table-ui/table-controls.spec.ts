import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormsModule } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { describe, expect, it, vi } from 'vitest';
import { pageSegments, TablePagerComponent } from './table-pager';
import { FilterPanelComponent } from './filter-panel';
import { filterScope } from './filter-scope';

@Component({standalone:true, imports:[FilterPanelComponent,FormsModule],template:`<form (ngSubmit)="apply()"><app-filter-panel panelId="test-filters" [(open)]="open" [activeCount]="applied ? 1 : 0"><div filterBasic><label>Search<input name="search" [(ngModel)]="search"></label></div><div filterApply><button type="submit">Apply</button></div><div filterAdvanced><label>Status<input name="status" [(ngModel)]="draft"></label></div></app-filter-panel></form>`})
class FilterHost { open=false; search=''; draft=''; applied=''; requests=0; apply(){this.requests++;this.applied=this.draft;} }

describe('connected table pagination',()=>{
 it('uses a bounded first/middle/last window for very large totals',()=>{
  for(const page of [1,2,3,4,50,98,99,100]){
   const segments=pageSegments(page,100),numbers=segments.filter((n):n is number=>typeof n==='number');
   expect(numbers[0]).toBe(1);expect(numbers.at(-1)).toBe(100);expect(numbers).toContain(page);expect(segments.length).toBeLessThanOrEqual(7);
  }
  expect(pageSegments(3,100)).toEqual([1,2,3,4,5,'gap-100',100]);
  expect(pageSegments(50,100)).toEqual([1,'gap-49',49,50,51,'gap-100',100]);
 });
 it('exposes current page, semantic buttons, real boundaries and passive ellipses',()=>{
  TestBed.configureTestingModule({imports:[TablePagerComponent]});const f=TestBed.createComponent(TablePagerComponent);
  f.componentRef.setInput('total',2000);f.componentRef.setInput('page',50);f.detectChanges();
  expect(f.nativeElement.querySelector('[aria-current=page]').textContent.trim()).toBe('50');
  expect([...f.nativeElement.querySelectorAll('button')].every((b:any)=>b.type==='button')).toBe(true);
  expect(f.nativeElement.querySelectorAll('button.ellipsis')).toHaveLength(0);
  f.componentRef.setInput('page',1);f.detectChanges();expect(f.nativeElement.querySelector('button').disabled).toBe(true);
  f.componentRef.setInput('page',100);f.detectChanges();expect([...f.nativeElement.querySelectorAll('button')].at(-1)?.disabled).toBe(true);
 });
 it('does not emit for current page or duplicate pending navigation and recovers after an error',()=>{
  const f=TestBed.createComponent(TablePagerComponent),c=f.componentInstance,emit=vi.spyOn(c.pageChange,'emit');
  f.componentRef.setInput('total',100);f.detectChanges();c.select(1);expect(emit).not.toHaveBeenCalled();
  c.select(2);c.select(2);c.select(3);expect(emit).toHaveBeenCalledExactlyOnceWith(2);
  f.componentRef.setInput('disabled',true);f.detectChanges();c.select(3);expect(emit).toHaveBeenCalledTimes(1);
  f.componentRef.setInput('disabled',false);f.detectChanges();c.select(2);expect(emit).toHaveBeenCalledTimes(2);
 });
 it('keeps zero and single-page results free of navigation',()=>{
  const f=TestBed.createComponent(TablePagerComponent);f.detectChanges();expect(f.nativeElement.querySelector('nav')).toBeNull();
  f.componentRef.setInput('total',4);f.detectChanges();expect(f.nativeElement.querySelector('nav')).toBeNull();expect(f.nativeElement.textContent).toContain('4');expect(f.nativeElement.textContent).not.toContain('1/0');
 });
 it('restores the current page focus after pending navigation without stealing focus from a draft',async()=>{
  const f=TestBed.createComponent(TablePagerComponent);f.componentRef.setInput('total',100);f.detectChanges();document.body.appendChild(f.nativeElement);
  f.nativeElement.querySelector('button:last-child').focus();f.componentRef.setInput('disabled',true);f.detectChanges();
  f.componentRef.setInput('page',2);f.componentRef.setInput('disabled',false);f.detectChanges();await new Promise(resolve=>setTimeout(resolve,10));
  expect(document.activeElement).toBe(f.nativeElement.querySelector('[aria-current=page]'));
  f.componentRef.setInput('disabled',true);f.detectChanges();const draft=document.createElement('input');document.body.appendChild(draft);draft.focus();
  f.componentRef.setInput('disabled',false);f.detectChanges();await new Promise(resolve=>setTimeout(resolve,10));expect(document.activeElement).toBe(draft);draft.remove();f.nativeElement.remove();
 });
 it('uses honest Previous/Next when the endpoint has no total',()=>{
  const f=TestBed.createComponent(TablePagerComponent);f.componentRef.setInput('total',null);f.componentRef.setInput('hasNext',true);f.detectChanges();
  expect(f.nativeElement.querySelectorAll('button')).toHaveLength(2);expect(f.nativeElement.querySelector('.number')).toBeNull();
  f.componentRef.setInput('hasNext',false);f.detectChanges();expect([...f.nativeElement.querySelectorAll('button')].at(-1)?.disabled).toBe(true);
 });
 it('localizes Arabic navigation without reversing numeric values',()=>{
  TestBed.configureTestingModule({imports:[TranslateModule.forRoot()]});TestBed.inject(TranslateService).use('ar');
  const f=TestBed.createComponent(TablePagerComponent);f.componentRef.setInput('total',45);f.detectChanges();expect(f.nativeElement.textContent).toContain('السابق');expect(f.nativeElement.textContent).toContain('التالي');
 });
});

describe('inline advanced filters',()=>{
 it('starts hidden, preserves drafts, and never applies by opening or closing',async()=>{
  TestBed.configureTestingModule({imports:[FilterHost]});const f=TestBed.createComponent(FilterHost);f.detectChanges();await f.whenStable();
  const panel=f.nativeElement.querySelector('#test-filters'),toggle=f.nativeElement.querySelector('.ui-filter-toggle');
  expect(panel.hidden).toBe(true);expect(toggle.getAttribute('aria-expanded')).toBe('false');
  toggle.click();f.detectChanges();expect(panel.hidden).toBe(false);const input=panel.querySelector('input');input.value='Active';input.dispatchEvent(new Event('input'));f.detectChanges();await f.whenStable();
  toggle.click();f.detectChanges();toggle.click();f.detectChanges();expect(input.value).toBe('Active');expect(f.componentInstance.requests).toBe(0);expect(f.componentInstance.applied).toBe('');
  f.nativeElement.querySelector('form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));f.detectChanges();expect(f.componentInstance.applied).toBe('Active');expect(f.componentInstance.requests).toBe(1);expect(toggle.textContent).toContain('1');
 });
 it('returns keyboard focus on Escape and when the caller closes an active panel',()=>{
  const f=TestBed.createComponent(FilterHost);f.detectChanges();const toggle=f.nativeElement.querySelector('.ui-filter-toggle');toggle.click();f.detectChanges();const panel=f.nativeElement.querySelector('#test-filters');const input=panel.querySelector('input');
  document.body.appendChild(f.nativeElement);input.focus();input.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));f.detectChanges();expect(document.activeElement).toBe(toggle);expect(panel.hidden).toBe(true);
  toggle.click();f.detectChanges();input.focus();f.componentInstance.open=false;f.changeDetectorRef.markForCheck();f.detectChanges();expect(document.activeElement).toBe(toggle);f.nativeElement.remove();
 });
 it('compares applied scopes independently of page, refresh tokens, defaults and ordering',()=>{
  expect(filterScope({search:'abc',active:'',page:2,refresh:1})).toBe(filterScope({page:4,search:'abc'}));
  expect(filterScope({companyIds:[],search:''})).toBe(filterScope({}));
  expect(filterScope({companyId:1})).not.toBe(filterScope({companyId:2}));
 });
});
