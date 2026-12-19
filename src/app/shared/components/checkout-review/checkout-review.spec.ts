import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { CheckoutReviewComponent } from './checkout-review';
import { environment } from '../../../../environments/environment';

describe('Daily checkout review',()=>{
  let component: CheckoutReviewComponent;
  let http: HttpTestingController;
  beforeEach(()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting()]});
    component=TestBed.runInInjectionContext(()=>new CheckoutReviewComponent());
    http=TestBed.inject(HttpTestingController);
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
