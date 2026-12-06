// Asks a data folder whether it meets Phase 2's "done when":  node jobs/weekly/check-data.ts [--data data]
// Exit code 1 when anything fails. Reads files only; makes no requests.
import path from 'node:path';
import { loadScope } from '../shared/config.ts';
import { checkData, failures, formatChecks } from './acceptance.ts';

const i = process.argv.indexOf('--data');
const dataDir = path.resolve(i >= 0 ? (process.argv[i + 1] ?? 'data') : 'data');
const checks = await checkData(dataDir, await loadScope());
console.log(formatChecks(checks));
process.exitCode = failures(checks).length === 0 ? 0 : 1;
