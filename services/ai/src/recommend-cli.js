const { recommend } = require('./recommend');

async function main() {
  const request = process.argv.slice(2).join(' ');
  const result = await recommend(request);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (result.status === 'error') process.exitCode = 1;
}

main().catch(() => {
  process.stderr.write('Unable to process the recommendation request.\n');
  process.exitCode = 1;
});
