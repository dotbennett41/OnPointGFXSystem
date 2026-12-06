// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { teams } from '../case-data.ts';
import { LowerThirdTopicData } from './data.ts';
import { topicFromInput } from './from-schema.ts';
import { lowerThirdTopic } from './index.ts';

const ctx = (logs: string[] = []) => ({
  panel: '#1f2328',
  backdrop: '#16191d',
  log: (_l: string, m: string) => logs.push(m),
});
const mount = (input: Parameters<typeof topicFromInput>[0], logs: string[] = []) => {
  const instance = lowerThirdTopic.mount(
    LowerThirdTopicData.parse(topicFromInput(input)),
    ctx(logs),
  );
  document.body.append(instance.element);
  return instance;
};
const plate = (el: HTMLElement) => el.querySelector<HTMLElement>('[data-slot="plate"]')!;

describe('lower third: topic', () => {
  it('trims the topic and carries the team', () => {
    const data = topicFromInput({ topic: '  Big week  ', team: teams['wku'] });
    expect(data.topic).toBe('Big week');
    expect(data.team?.name).toBe('Western Kentucky');
    expect(topicFromInput({ topic: 'x' }).team).toBeNull();
  });

  it('rejects an empty topic', () => {
    expect(lowerThirdTopic.schema.safeParse({ topic: '   ' }).success).toBe(false);
  });

  it('draws the team color and plate with a team, and a neutral bar without one', () => {
    const withTeam = mount({ topic: 'Hello', team: teams['wku'] }).element;
    expect(plate(withTeam).hidden).toBe(false);
    expect(withTeam.style.getPropertyValue('--team-color')).toBe('#c8102e');
    expect(withTeam.hasAttribute('data-noteam')).toBe(false);
    const alone = mount({ topic: 'Hello' }).element;
    expect(plate(alone).hidden).toBe(true);
    expect(alone.hasAttribute('data-noteam')).toBe(true);
    expect(alone.style.getPropertyValue('--team-color')).toBe('');
  });

  it('drops the team color when the team is cleared by an update', () => {
    const instance = mount({ topic: 'Hello', team: teams['wku'] });
    instance.update(LowerThirdTopicData.parse(topicFromInput({ topic: 'Next' })));
    expect(instance.element.style.getPropertyValue('--team-color')).toBe('');
    expect(plate(instance.element).hidden).toBe(true);
    expect(instance.element.querySelector('[data-slot="topic"]')?.textContent).toBe('Next');
  });

  it('logs a team with no colors', () => {
    const logs: string[] = [];
    mount({ topic: 'Hello', team: teams['plain'] }, logs);
    expect(logs.join('\n')).toContain('no team colors');
  });
});
