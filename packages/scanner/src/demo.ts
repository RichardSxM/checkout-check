import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { demoJourney, startDemoShop } from './demo-shop.ts';
import { parseJourney } from './journey.ts';
import { renderReport } from './report.ts';
import { scan } from './scanner.ts';

const shop = await startDemoShop();
try {
  const out = resolve('reports/demo');
  const result = await scan(parseJourney(demoJourney(shop.url, 'bad')), out, (line) => console.log(line));
  await writeFile(join(out, 'findings.json'), JSON.stringify(result, null, 2));
  await writeFile(join(out, 'report.html'), renderReport(result));
  console.log(join(out, 'report.html'));
  if (!result.completed) {
    console.error(result.error);
    process.exitCode = 1;
  }
} finally {
  await shop.close();
}
