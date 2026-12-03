const { seedDemo } = require('../src/demo/seedDemo');

seedDemo(process.argv).catch((error) => {
  console.error(error.stack || error.message);
  process.exit(1);
});
