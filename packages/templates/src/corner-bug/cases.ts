import type { TemplateCase } from '../case-data.ts';

// Edge cases for template 1. The logo is the theme's placeholder.

const LOGO = '/themes/studio-gray/assets/show-logo.svg';
const make = (id: string, data: Record<string, unknown>): TemplateCase => ({
  id,
  template: 'corner-bug',
  data,
});

export const bugCases: TemplateCase[] = [
  make('logo-only', { logo: LOGO }),
  make('logo-and-label', { logo: LOGO, label: 'Weekly roundup' }),
  make('long-label', { logo: LOGO, label: 'Hilltopper season preview' }),
  make('no-logo', { label: 'Sports buzz' }),
  make('no-logo-no-label', {}),
  make('broken-logo', { logo: '/themes/studio-gray/assets/does-not-exist.svg', label: 'Live' }),
];
