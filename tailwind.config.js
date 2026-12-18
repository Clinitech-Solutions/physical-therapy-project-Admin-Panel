module.exports = {
  content: [
    "./src/**/*.{html,ts}"
  ],
  darkMode: ['selector', 'html:not(.light)'],
  theme: {
    extend: {
      colors: {
        'navy-bg': '#061A33',
        'light-bg': '#F2F4F4',
        'teal-accent': 'var(--brand-accent)',
        'teal-light': '#59B2EF',
        brand: { primary: '#005EBE', secondary: '#59B2EF', navy: '#061A33', mist: '#F2F4F4' },
        'alert-amber': '#f59e0b',
      },
      borderRadius: {
        'capsule': '100px',
      }
    },
  },
  plugins: [],
}