const { checkAll } = require('../src/services/doctor');
(async () => {
  const report = await checkAll();
  for (const c of report.checks) {
    console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name.padEnd(10)} ${c.detail}`);
  }
  console.log(report.ok ? 'All checks passed.' : 'Some checks failed — see above.');
  process.exit(report.ok ? 0 : 1);
})();
