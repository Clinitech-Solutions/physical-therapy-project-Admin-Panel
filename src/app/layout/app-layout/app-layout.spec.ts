import '../../../testing/browser-media';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { By } from '@angular/platform-browser';
import { Sidebar } from '../sidebar/sidebar';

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

  it('places the drawer outside the clipped shell and makes background content inert while open', () => {
    const sidebar = fixture.debugElement.query(By.directive(Sidebar)).componentInstance as Sidebar;
    sidebar.isOverlayMode.set(true);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.mobile-menu-toggle').click();
    fixture.detectChanges();
    const drawer: HTMLElement = fixture.nativeElement.querySelector('#main-navigation');
    expect(drawer.closest('.app-layout')).toBeNull();
    expect(fixture.nativeElement.querySelector('.app-layout').inert).toBe(true);
    fixture.nativeElement.querySelector('.navigation-backdrop').click();
    fixture.detectChanges();
    expect(sidebar.isMobileOpen()).toBe(false);
    expect(fixture.nativeElement.querySelector('.app-layout').inert).toBe(false);
  });

  it('moves skip-link focus to main content without changing the hash-router location', () => {
    const hash = window.location.hash;
    const link: HTMLAnchorElement = fixture.nativeElement.querySelector('.skip-to-content');
    link.click();
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('main'));
    expect(window.location.hash).toBe(hash);
  });
});
