import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { CheckoutReviewComponent } from './checkout-review';
import { environment } from '../../../../environments/environment';
import { TranslateModule } from '@ngx-translate/core';

describe('Daily checkout review',()=>{
  let component: CheckoutReviewComponent;
  let http: HttpTestingController;
  beforeEach(()=>{
    TestBed.configureTestingModule({imports:[TranslateModule.forRoot()],providers:[provideHttpClient(),provideHttpClientTesting()]});
    component=TestBed.runInInjectionContext(()=>new CheckoutReviewComponent());
    http=TestBed.inject(HttpTestingController);
  });
  it('shows the review in a modal with items expanded and cannot close during an operation', async()=>{
    const fixture=TestBed.createComponent(CheckoutReviewComponent);
    const instance=fixture.componentInstance;
    const review={date:'2026-12-19',items:[],canCloseDay:true,isClosed:false,reviewedAt:null};
    fixture.detectChanges();http.expectOne(`${environment.apiUrl}/Bookings/checkout-review`).flush(review);
    await fixture.whenStable();
    const dialog:HTMLDialogElement=fixture.nativeElement.querySelector('dialog');
    dialog.showModal=()=>dialog.setAttribute('open','');
    dialog.close=()=>dialog.removeAttribute('open');
    expect(dialog.open).toBe(false);
    instance.openDialog();http.expectOne(`${environment.apiUrl}/Bookings/checkout-review`).flush(review);
    await fixture.whenStable();
    expect(dialog.open).toBe(true);expect(instance.isOpen()).toBe(true);expect(instance.expanded()).toBe(true);
    instance.busy.set(true);instance.closeDialog();expect(dialog.open).toBe(true);
    instance.busy.set(false);instance.closeDialog();expect(dialog.open).toBe(false);expect(instance.isOpen()).toBe(false);
    fixture.destroy();http.verify();
  });
  it('does not submit a daily completion with unresolved visits',async()=>{
    component.review.set({date:'2026-12-19',items:[{appointmentId:42} as never],canCloseDay:false,isClosed:false,reviewedAt:null});
    await component.complete();http.expectNone(r=>r.method==='POST');http.verify();
  });
  it('fails closed when the authoritative checkout review is unavailable',async()=>{
    component.review.set({date:'2026-12-19',items:[],canCloseDay:true,isClosed:false,reviewedAt:null});
    const read=component.refresh();http.expectOne(`${environment.apiUrl}/Bookings/checkout-review`).flush({}, {status:503,statusText:'Unavailable'});
    await read;expect(component.review()).toBe(null);expect(component.error()).toBeTruthy();
    await component.complete();http.expectNone(r=>r.method==='POST');http.verify();
  });
  it('cannot manufacture checkout while treatment or clinical workflow is unresolved',async()=>{
    await component.checkout({appointmentId:42,canCheckout:false} as never);
    http.expectNone(r=>r.method==='PUT');http.verify();
  });
});
