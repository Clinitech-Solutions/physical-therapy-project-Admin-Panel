import { ElementRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { InsuranceManagementComponent } from '../insurance-management/insurance-management.component';
import { Reports } from '../reports/reports';
import { StaffListComponent } from '../staff-management/staff-list/staff-list.component';

describe('Merged CEO query refresh', () => {
  for (const screen of [
    { component: StaffListComponent, path: '/ceo/staff', name: 'staff' },
    { component: InsuranceManagementComponent, path: '/InsuranceCompanies/Search', name: 'companies' },
    { component: Reports, path: '/ceo/reports/patient-collections', name: 'reports' },
  ]) {
    it(`resets ${screen.name} to page one when resizing without dropping applied filters`,()=>{
      const params=new BehaviorSubject(convertToParamMap({search:'Applied',page:'3',pageSize:'10'}));
      const router={navigate:vi.fn().mockResolvedValue(true)};
      TestBed.configureTestingModule({imports:[TranslateModule.forRoot()],providers:[provideHttpClient(),provideHttpClientTesting(),{provide:ActivatedRoute,useValue:{queryParamMap:params}},{provide:Router,useValue:router},{provide:ElementRef,useValue:new ElementRef(document.createElement('div'))}]});
      const c=TestBed.runInInjectionContext(()=>new screen.component()),http=TestBed.inject(HttpTestingController);
      if(c instanceof Reports)http.expectOne(r=>r.url.endsWith('/ceo/report-options')).flush({companies:[],clinicians:[]});
      const read=http.expectOne(r=>r.url.endsWith(screen.path));expect(read.request.params.get('pageSize')).toBe('10');read.flush({items:[],total:60,page:3,pageSize:10});
      c.resize(25);expect(router.navigate).toHaveBeenCalled();
      expect(router.navigate.mock.calls.at(-1)![1].queryParams).toMatchObject({search:'Applied',page:1,pageSize:25});
      params.next(convertToParamMap({search:'Applied',page:'1',pageSize:'25'}));
      const resized=http.expectOne(r=>r.url.endsWith(screen.path));expect(resized.request.params.get('pageSize')).toBe('25');expect(resized.request.params.get('page')).toBe('1');
      resized.flush({items:[],total:60,page:1,pageSize:25});expect(c.chips.some(chip=>chip[0]==='pageSize')).toBe(false);http.verify();
    });
    it(`preserves ${screen.name} drafts during refresh and paging, and resets them for a new scope`, () => {
      const params = new BehaviorSubject(convertToParamMap({search:'Applied',page:'2'}));
      TestBed.configureTestingModule({imports:[TranslateModule.forRoot()],providers:[
        provideHttpClient(),provideHttpClientTesting(),
        {provide:ActivatedRoute,useValue:{queryParamMap:params}},
        {provide:Router,useValue:{navigate:vi.fn().mockResolvedValue(true)}},
        {provide:ElementRef,useValue:new ElementRef(document.createElement('div'))},
      ]});
      const component=TestBed.runInInjectionContext(()=>new screen.component());
      const http=TestBed.inject(HttpTestingController);
      if(component instanceof Reports)http.expectOne(r=>r.url.endsWith('/ceo/report-options')).flush({companies:[],clinicians:[]});
      const data={items:[],rows:[],total:60,page:2,pageSize:20};
      http.expectOne(r=>r.url.endsWith(screen.path)).flush(data);
      component.draft['search']='Unsaved draft';
      if(component instanceof Reports)component.retry();else component.refresh();
      const refresh=http.expectOne(r=>r.url.endsWith(screen.path));
      expect(refresh.request.params.get('search')).toBe('Applied');
      expect(refresh.request.params.get('page')).toBe('2');
      expect(component.data()).toEqual(data);
      refresh.flush(data);
      expect(component.draft['search']).toBe('Unsaved draft');
      params.next(convertToParamMap({search:'Applied',page:'3'}));
      const next=http.expectOne(r=>r.url.endsWith(screen.path));
      expect(next.request.params.get('page')).toBe('3');
      expect(component.draft['search']).toBe('Unsaved draft');next.flush({...data,page:3});
      params.next(convertToParamMap({search:'New scope',page:'1'}));
      const changed=http.expectOne(r=>r.url.endsWith(screen.path));
      expect(component.data()).toBeNull();expect(component.draft['search']).toBe('New scope');
      changed.flush({...data,page:1});http.verify();
    });
  }
});
