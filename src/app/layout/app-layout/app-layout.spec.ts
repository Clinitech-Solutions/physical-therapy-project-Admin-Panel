import '../../../testing/browser-media';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { AppLayoutComponent } from "./app-layout";
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';

describe("AppLayoutComponent", () => {
  let component: AppLayoutComponent;
  let fixture: ComponentFixture<AppLayoutComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppLayoutComponent, TranslateModule.forRoot()],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])]
    }).compileComponents();

    fixture = TestBed.createComponent(AppLayoutComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });

  it('moves skip-link focus to main content without changing the hash-router location', () => {
    const hash = window.location.hash;
    const link: HTMLAnchorElement = fixture.nativeElement.querySelector('.skip-to-content');
    link.click();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('main'));
    expect(window.location.hash).toBe(hash);
  });
});
