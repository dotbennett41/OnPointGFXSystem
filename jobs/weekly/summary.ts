import type { Report, RunStatus } from '@extra-point/schema';

// The plain-text body of the email, and of the run summary on GitHub.
export function summarize(status: RunStatus, report: Report | null): string {
  const lines = [
    `The Extra Point weekly pull: ${status.ok ? 'finished' : 'FAILED'}`,
    status.message,
    '',
    `Week: ${status.week ?? 'unknown'}`,
    `Errors: ${status.errors}, warnings: ${status.warnings}`,
  ];
  if (!status.ok) {
    lines.push(
      '',
      'The app keeps showing the previous week until this is fixed.',
      'Open the failed run on GitHub for the log, fix the cause, then run the Weekly pull workflow again.',
    );
  }
  if (report) {
    const show = (severity: 'error' | 'warning') => {
      const items = report.issues.filter((i) => i.severity === severity);
      if (items.length === 0) return;
      lines.push('', severity === 'error' ? 'Errors (fix before air):' : 'Warnings:');
      for (const item of items.slice(0, 20)) lines.push(`- ${item.message}`);
      if (items.length > 20) lines.push(`- and ${items.length - 20} more in the report`);
    };
    show('error');
    show('warning');
    if (report.notes.length > 0) lines.push('', 'Notes:', ...report.notes.map((n) => `- ${n}`));
  }
  return `${lines.join('\n')}\n`;
}

/** Email only when something needs a person: a failure or errors. Warnings wait in the app. */
export const needsAttention = (status: RunStatus): boolean => !status.ok || status.errors > 0;
