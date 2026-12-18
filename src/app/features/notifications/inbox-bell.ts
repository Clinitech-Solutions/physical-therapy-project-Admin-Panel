import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, ElementRef, HostListener, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth';
import { NotificationInbox } from '../../core/services/notification-inbox';
import { ActionButtonDirective } from '../../shared/action-ui/action-button';
import { InboxFeed } from './inbox-feed';

@Component({
  selector: 'app-inbox-bell',
  imports: [ActionButtonDirective, InboxFeed, RouterLink, TranslateModule],
  templateUrl: './inbox-bell.html',
  styleUrl: './inbox-bell.css',
})
export class InboxBell {
  readonly inbox = inject(NotificationInbox);
  readonly open = signal(false);
  readonly modal = signal(false);
  readonly feed = viewChild(InboxFeed);
  private readonly document = inject(DOCUMENT);
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('bell');
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('panel');
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('heading');

  constructor() {
    const destroy = inject(DestroyRef);
    inject(AuthService).sessionChanges.pipe(takeUntilDestroyed(destroy)).subscribe(() => {
      if (this.open()) this.close(false);
    });
  }

  toggle() {
    if (this.open()) this.close();
    else {
      if (this.inbox.badgeFailed()) this.inbox.refreshBadge();
      this.open.set(true);
      this.position();
      this.title().nativeElement.focus({ preventScroll: true });
    }
  }

  close(restore = true) {
    this.open.set(false);
    this.hide(this.dialog().nativeElement);
    if (restore) this.button().nativeElement.focus({ preventScroll: true });
  }

  @HostListener('window:resize')
  position() {
    if (!this.open()) return;
    const viewport = this.document.defaultView!;
    const panel = this.dialog().nativeElement;
    const mobile = viewport.matchMedia('(max-width: 620px), (max-height: 500px)').matches;
    const visible = panel.open || (typeof panel.showPopover === 'function' && panel.matches(':popover-open'));
    if (!visible || mobile !== this.modal()) {
      this.hide(panel);
      this.modal.set(mobile);
      if (mobile) panel.showModal();
      else if (typeof panel.showPopover === 'function') {
        panel.setAttribute('popover', 'manual');
        panel.showPopover();
      } else panel.show();
    }
    if (mobile) return;
    const bell = this.button().nativeElement.getBoundingClientRect();
    const width = Math.min(420, viewport.innerWidth - 24);
    const left = this.document.documentElement.dir === 'rtl' ? bell.left : bell.right - width;
    panel.style.setProperty('--inbox-x', Math.max(12, Math.min(left, viewport.innerWidth - width - 12)) + 'px');
    panel.style.setProperty('--inbox-y', bell.bottom + 10 + 'px');
  }

  private hide(panel: HTMLDialogElement) {
    if (panel.hasAttribute('popover')) {
      panel.hidePopover();
      panel.removeAttribute('popover');
    }
    if (panel.open) panel.close();
  }

  @HostListener('document:pointerdown', ['$event'])
  outside(event: PointerEvent) {
    if (!this.open() || this.modal() || !(event.target instanceof Node)) return;
    if (!this.dialog().nativeElement.contains(event.target) && !this.button().nativeElement.contains(event.target))
      this.close();
  }

  @HostListener('document:keydown.escape', ['$event'])
  escape(event: Event) {
    if (this.open() && !this.modal()) { event.preventDefault(); this.close(); }
  }

  cancel(event: Event) { event.preventDefault(); this.close(); }
  backdrop(event: MouseEvent) {
    if (!this.modal() || event.target !== this.dialog().nativeElement) return;
    const r = this.dialog().nativeElement.getBoundingClientRect();
    if (event.clientY < r.top || event.clientX < r.left || event.clientX > r.right) this.close();
  }
}
