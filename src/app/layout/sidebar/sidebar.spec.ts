import '../../../testing/browser-media';
import { vi } from 'vitest';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ComponentFixture, TestBed } from "@angular/core/testing";

import { Sidebar } from "./sidebar";

describe("Sidebar", () => {
  let component: Sidebar;
  let fixture: ComponentFixture<Sidebar>;
  let media: MediaQueryList;
  let hover: MediaQueryList;

  beforeEach(async () => {
    media = { matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as MediaQueryList;
    hover = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as MediaQueryList;
    vi.spyOn(window, 'matchMedia').mockImplementation(query => query.includes('hover: hover') ? hover : media);
    await TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot(), Sidebar],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(Sidebar);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => { fixture.destroy(); vi.restoreAllMocks(); });

  it("should create", () => {
    expect(component).toBeTruthy();
  });

  it('limits the modal drawer to phone layouts in portrait and landscape', () => {
    expect(window.matchMedia).toHaveBeenCalledWith('(max-width: 600px), (max-width: 1000px) and (max-height: 500px)');
    expect(component.isOverlayMode()).toBe(true);
    component.onMouseEnter();
    expect(component.expanded()).toBe(false);
  });

  it('uses the logo button to expand and collapse the touch rail without opening a modal', () => {
    component.isOverlayMode.set(false);
    fixture.detectChanges();
    const logo: HTMLButtonElement = fixture.nativeElement.querySelector('.sidebar-logo-toggle');
    expect(logo.getAttribute('aria-controls')).toBe('sidebar-navigation');
    expect(logo.getAttribute('aria-expanded')).toBe('false');
    logo.click();fixture.detectChanges();
    expect(component.expanded()).toBe(true);
    expect(component.isMobileOpen()).toBe(false);
    expect(logo.getAttribute('aria-expanded')).toBe('true');
    logo.click();fixture.detectChanges();
    expect(component.expanded()).toBe(false);
    expect(fixture.nativeElement.querySelector('.sidebar').inert).toBe(false);
  });

  it('collapses on logo click but allows later hover visits to expand and collapse again', () => {
    component.isOverlayMode.set(false);component.canHover.set(true);
    component.onMouseEnter();expect(component.expanded()).toBe(true);
    component.toggleSidebar();component.hasFocus.set(true);
    expect(component.expanded()).toBe(false);
    component.onMouseLeave();component.onMouseEnter();
    expect(component.expanded()).toBe(true);
    component.onMouseLeave();
    expect(component.expanded()).toBe(false);
  });

  it('keeps a logo-expanded rail open after the pointer leaves', () => {
    component.isOverlayMode.set(false);component.canHover.set(true);
    component.toggleSidebar();component.onMouseEnter();component.onMouseLeave();
    expect(component.expanded()).toBe(true);
  });

  it('shows every existing navigation label when opened and closes on Escape', () => {
    component.toggleDrawer(document.createElement('button'));
    fixture.detectChanges();
    expect(component.isMobileOpen()).toBe(true);
    expect(component.expanded()).toBe(true);
    expect(fixture.nativeElement.querySelectorAll('.sidebar-nav .label').length).toBe(component.navItems().length);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(component.isMobileOpen()).toBe(false);
  });

  it('clears drawer and hover state when leaving overlay mode', () => {
    component.toggleDrawer(document.createElement('button'));
    Object.defineProperty(media, 'matches', { value: false });
    const change = vi.mocked(media.addEventListener).mock.calls.find(call => call[0] === 'change')![1] as () => void;
    change();
    expect(component.isOverlayMode()).toBe(false);
    expect(component.isMobileOpen()).toBe(false);
    expect(component.isHovered()).toBe(false);
  });

  it('closes when changing language so stale open state cannot cross directions', async () => {
    component.toggleDrawer(document.createElement('button'));
    component.langService.currentLang.set(component.langService.currentLang() === 'en' ? 'ar' : 'en');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.isMobileOpen()).toBe(false);
  });

  it('removes the media listener on destruction', () => {
    fixture.destroy();
    expect(media.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
    expect(hover.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  });
});
