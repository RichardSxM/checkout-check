import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { loadJourney } from './journey.ts';
import { groupFindings, renderReport } from './report.ts';
import { scan } from './scanner.ts';

const file = process.argv[2];
if (!file) {
  console.error('Usage: pnpm scan <journey.json> [output folder]');
  process.exit(2);
}
try {
  const journey = await loadJourney(file);
  const slug =
    journey.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'scan';
  const out = resolve(
    process.argv[3] ?? join('reports', `${slug}-${new Date().toISOString().slice(0, 19).replace(/:/g, '')}`),
  );
  const result = await scan(journey, out, (line) => console.log(line));
  await writeFile(join(out, 'findings.json'), JSON.stringify(result, null, 2));
  await writeFile(join(out, 'report.html'), renderReport(result));
  const groups = groupFindings(result.findings);
  console.log(
    `\n${groups.filter((g) => g.certainty === 'detected').length} problems, ${groups.filter((g) => g.certainty === 'review').length} to check by hand`,
  );
  console.log(join(out, 'report.html'));
  if (!result.completed) {
    console.error(`Scan stopped early. ${result.error}`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 2;
}
