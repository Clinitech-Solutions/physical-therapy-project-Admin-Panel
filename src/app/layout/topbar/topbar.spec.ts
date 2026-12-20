import '../../../testing/browser-media';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { vi } from 'vitest';

import { Topbar } from "./topbar";

describe("Topbar", () => {
  let component: Topbar;
  let fixture: ComponentFixture<Topbar>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-18T21:59:59Z'));
    await TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot(), Topbar],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(Topbar);
    component = fixture.componentInstance;
    component.langService.currentLang.set('en');
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
  });

  it("should create", () => {
    expect(component).toBeTruthy();
  });

  it('connects the drawer toggle state and returns its focus-restoration target', () => {
    fixture.componentRef.setInput('overlayNavigation', true);
    fixture.componentRef.setInput('menuOpen', true);
    fixture.detectChanges();
    const listener = vi.fn();
    component.menuToggle.subscribe(listener);
    const toggle: HTMLButtonElement = fixture.nativeElement.querySelector('.mobile-menu-toggle');
    expect(toggle.getAttribute('aria-controls')).toBe('main-navigation');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    expect(listener).toHaveBeenCalledWith(toggle);
  });

  it('shows Cairo time and rolls the date forward at midnight', () => {
    expect(component.clock().time).toContain('11:59:59');
    expect(component.clock().date).toContain('18 Dec 2026');

    vi.advanceTimersByTime(1000);

    expect(component.clock().time).toContain('12:00:00');
    expect(component.clock().date).toContain('19 Dec 2026');
  });

  it('follows the selected language', () => {
    component.langService.currentLang.set('ar');

    expect(component.clock().zone).toBe('القاهرة');
    expect(component.clock().date).toContain('ديسمبر');
    expect(component.clock().time).toContain('١١:٥٩:٥٩');
  });

  it('stops updating when the top bar is destroyed', () => {
    const last = component.clock().iso;
    fixture.destroy();
    vi.advanceTimersByTime(5000);

    expect(component.clock().iso).toBe(last);
  });
});
