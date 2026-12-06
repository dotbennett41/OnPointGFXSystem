// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { CornerBugData } from './data.ts';
import { cornerBug } from './index.ts';

const mount = (data: unknown, logs: string[] = []) => {
  const instance = cornerBug.mount(CornerBugData.parse(data), {
    panel: '#1f2328',
    backdrop: '#16191d',
    log: (_l, m) => logs.push(m),
  });
  document.body.append(instance.element);
  return instance;
};
const slot = (el: HTMLElement, name: string) =>
  el.querySelector<HTMLElement>(`[data-slot="${name}"]`)!;

describe('corner bug', () => {
  it('defaults the show name, and treats a blank label as none', () => {
    const data = CornerBugData.parse({ label: '   ' });
    expect(data.showName).toBe('The Extra Point');
    expect(data.label).toBeNull();
    expect(data.logo).toBeNull();
  });

  it('draws the logo and the label', () => {
    const el = mount({ logo: '/logo.svg', label: 'Weekly roundup' }).element;
    expect(slot(el, 'plate').hidden).toBe(false);
    expect(slot(el, 'name').hidden).toBe(true);
    expect(slot(el, 'logo').getAttribute('src')).toBe('/logo.svg');
    expect(slot(el, 'label').textContent).toBe('Weekly roundup');
    expect(slot(el, 'label').hidden).toBe(false);
  });

  it('prints the show name when there is no logo, and no label bar without a label', () => {
    const el = mount({}).element;
    expect(slot(el, 'plate').hidden).toBe(true);
    expect(slot(el, 'name').hidden).toBe(false);
    expect(slot(el, 'name').textContent).toBe('The Extra Point');
    expect(slot(el, 'label').hidden).toBe(true);
  });

  it('falls back to the show name, and says so, when the logo fails', () => {
    const logs: string[] = [];
    const el = mount({ logo: '/missing.svg' }, logs).element;
    slot(el, 'logo').dispatchEvent(new Event('error'));
    expect(slot(el, 'plate').hidden).toBe(true);
    expect(slot(el, 'name').hidden).toBe(false);
    expect(logs.join('\n')).toContain('did not load');
  });

  it('updates in place, adding and removing the label', () => {
    const instance = mount({ logo: '/logo.svg' });
    instance.update(CornerBugData.parse({ logo: '/logo.svg', label: 'Live' }));
    expect(slot(instance.element, 'label').textContent).toBe('Live');
    instance.update(CornerBugData.parse({ logo: '/logo.svg' }));
    expect(slot(instance.element, 'label').hidden).toBe(true);
  });
});
