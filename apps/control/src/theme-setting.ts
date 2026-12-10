// The theme this page was opened with (?theme=), the same setting the output page reads, so the
// previews and the show logo match what goes to air. This file is the control app's copy of the
// default because the control app does not load the stage; theme-setting.test.ts checks they agree.

export const CONTROL_DEFAULT_THEME = 'extra-point';

export function themeFromSearch(search: string): string {
  const name = new URLSearchParams(search).get('theme') ?? CONTROL_DEFAULT_THEME;
  return /^[a-z0-9-]+$/.test(name) ? name : CONTROL_DEFAULT_THEME;
}
