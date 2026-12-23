import { TestBed } from '@angular/core/testing';
import { TablePagerComponent } from './table-pager';

describe('CEO opt-in table pagination',()=>{
  function create(total=42,page=1,size=10){
    const f=TestBed.createComponent(TablePagerComponent);
    f.componentRef.setInput('enhanced',true);f.componentRef.setInput('total',total);
    f.componentRef.setInput('page',page);f.componentRef.setInput('pageSize',size);f.componentRef.setInput('label','companies');f.detectChanges();return f;
  }
  it('shows the full range and page sizes with previous/next arrows only',()=>{
    const f=create(),host:HTMLElement=f.nativeElement;
    expect(host.textContent).toContain('Showing 1–10 of 42 companies');
    expect(Array.from(host.querySelectorAll('option')).map(o=>o.value)).toEqual(['10','25','50']);
    expect(host.querySelector('[aria-label="First page"]')).toBeNull();
    expect(host.querySelector('[aria-label="Last page"]')).toBeNull();
    expect((host.querySelector('[aria-label="Previous page"]') as HTMLButtonElement).disabled).toBe(true);
    const emit=vi.spyOn(f.componentInstance.pageChange,'emit');
    (host.querySelector('[aria-label="Next page"]') as HTMLButtonElement).click();expect(emit).toHaveBeenCalledWith(2);
    f.componentRef.setInput('page',5);f.detectChanges();
    expect(host.textContent).toContain('Showing 41–42 of 42 companies');
    expect((host.querySelector('[aria-label="Next page"]') as HTMLButtonElement).disabled).toBe(true);
  });
  it.each([0,1,10])('keeps real totals and disabled boundaries for %s records',total=>{
    const f=create(total),host:HTMLElement=f.nativeElement;
    expect(host.textContent).toContain(`Showing ${total?1:0}–${total} of ${total} companies`);
    expect(Array.from(host.querySelectorAll('nav button')).every(b=>(b as HTMLButtonElement).disabled)).toBe(true);
    expect((host.querySelector('select') as HTMLSelectElement).disabled).toBe(total===0);
  });
  it('emits one size request and leaves resetting/refetching to the data owner',()=>{
    const f=create(90,4,20),c=f.componentInstance,emit=vi.spyOn(c.pageSizeChange,'emit');
    expect(c.sizes).toEqual([10,20,25,50]);c.resize(7);expect(emit).not.toHaveBeenCalled();
    c.resize(25);c.resize(50);expect(emit).toHaveBeenCalledExactlyOnceWith(25);
    expect(c.page).toBe(4);expect(c.pageSize).toBe(20);
    f.componentRef.setInput('disabled',true);f.detectChanges();
    f.componentRef.setInput('pageSize',25);f.componentRef.setInput('page',1);f.componentRef.setInput('disabled',false);f.detectChanges();
    expect((f.nativeElement.querySelector('select') as HTMLSelectElement).value).toBe('25');
    c.resize(50);expect(emit).toHaveBeenLastCalledWith(50);
  });
});
