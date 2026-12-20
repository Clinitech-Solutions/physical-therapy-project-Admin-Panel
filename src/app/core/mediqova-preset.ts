import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

// PrimeNG overlays are mounted on body and share the shell's adaptive CSS tokens.
export const MediQovaPreset = definePreset(Aura, {
  semantic: {
    typography: { fontFamily: 'var(--font-body)' },
    primary: {
      50: '#EDF6FD', 100: '#D9EDFC', 200: '#B8DFFC', 300: '#8DCBF6',
      400: '#59B2EF', 500: '#2186D6', 600: '#005EBE', 700: '#004E9E',
      800: '#003F7F', 900: '#09335F', 950: '#061A33',
      color: 'var(--brand-action-bg)',
      contrastColor: 'var(--brand-action-text)',
      hoverColor: 'var(--brand-action-hover)',
      activeColor: '#003F7F'
    },
    focusRing: { color: 'var(--brand-accent)', width: '2px' },
    text: {
      color: 'var(--text-primary)', hoverColor: 'var(--text-primary)',
      mutedColor: 'var(--text-secondary)', hoverMutedColor: 'var(--text-primary)'
    },
    content: {
      background: 'var(--bg-card)', hoverBackground: 'var(--bg-elevated)',
      borderColor: 'var(--border-color)', color: 'var(--text-primary)'
    },
    formField: {
      background: 'var(--bg-card)', color: 'var(--text-primary)',
      borderColor: 'var(--border-color-strong)', hoverBorderColor: 'var(--brand-accent)',
      focusBorderColor: 'var(--brand-accent)', placeholderColor: 'var(--text-muted)',
      floatLabelColor: 'var(--text-secondary)', floatLabelFocusColor: 'var(--brand-accent)',
      iconColor: 'var(--text-secondary)', disabledBackground: 'var(--bg-elevated)',
      disabledColor: 'var(--text-muted)'
    },
    highlight: {
      background: 'var(--brand-tint)', focusBackground: 'var(--brand-tint)',
      color: 'var(--brand-accent)', focusColor: 'var(--brand-accent)'
    },
    list: { option: { focusBackground: 'var(--bg-elevated)' } },
    overlay: {
      select: { background: 'var(--bg-card)', color: 'var(--text-primary)', borderColor: 'var(--border-color)' },
      popover: { background: 'var(--bg-card)', color: 'var(--text-primary)', borderColor: 'var(--border-color)' },
      modal: { background: 'var(--bg-card)', color: 'var(--text-primary)', borderColor: 'var(--border-color)' }
    }
  },
  components: {
    // PrimeNG reserves a logical end slot for both its arrow and clear control.
    // Match the shared native-select inset without changing control height.
    select: {
      dropdown: { width: 'calc(2 * var(--ui-select-arrow-inset) + var(--p-icon-size, 1rem))' }
    },
    multiselect: {
      dropdown: { width: 'calc(2 * var(--ui-select-arrow-inset) + var(--p-icon-size, 1rem))' }
    },
    button: {
      outlined: { primary: { color: 'var(--brand-accent)', borderColor: 'var(--brand-accent)', hoverBackground: 'var(--brand-tint)' } },
      text: { primary: { color: 'var(--brand-accent)', hoverBackground: 'var(--brand-tint)' } },
      link: { color: 'var(--brand-accent)', hoverColor: 'var(--brand-accent)', activeColor: 'var(--brand-accent)' }
    }
  }
});
