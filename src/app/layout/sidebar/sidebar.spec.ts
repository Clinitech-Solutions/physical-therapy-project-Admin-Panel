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

  beforeEach(async () => {
    media = { matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() } as unknown as MediaQueryList;
    vi.spyOn(window, 'matchMedia').mockReturnValue(media);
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

  it('uses both viewport width and touch capability to enable the drawer', () => {
    expect(window.matchMedia).toHaveBeenCalledWith('(max-width: 1100px), (any-pointer: coarse), (hover: none)');
    expect(component.isOverlayMode()).toBe(true);
    component.onMouseEnter();
    expect(component.expanded()).toBe(false);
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
  });
});
import '../../../testing/browser-media';
import { vi } from 'vitest';
