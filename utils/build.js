// Do this as the first thing so that any code reading it knows the right env.
process.env.BABEL_ENV = 'production';
process.env.NODE_ENV = 'production';
process.env.ASSET_PATH = '/';

const webpack = require('webpack');
const config = require('../webpack.config');

delete config.chromeExtensionBoilerplate;

config.mode = 'production';

webpack(config, function (err, stats) {
  if (err || !stats || stats.hasErrors()) {
    console.error(
      err || stats.toString({ all: false, errors: true, errorDetails: true })
    );
    process.exit(1);
  }
});
