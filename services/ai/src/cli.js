const { extractCriteria } = require('./extract');

async function main() {
  const request = process.argv.slice(2).join(' ');
  const result = await extractCriteria(request);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (result.status === 'error') process.exitCode = 1;
}

main().catch(() => {
  process.stderr.write('Unable to process the request.\n');
  process.exitCode = 1;
});
