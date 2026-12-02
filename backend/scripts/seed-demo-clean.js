const { main } = require('../src/demo/cleanDemo');

if (require.main === module) {
  main(process.argv).catch((error) => {
    console.error(error.stack || error.message);
    process.exit(1);
  });
}
