process.env.DATA_DIR =
  process.env.DATA_DIR || "/tmp/amerigam-cap-wallet";

const { app, seed } = require("../server/index");

let initialized = false;

module.exports = async (req, res) => {
  if (!initialized) {
    await seed();
    initialized = true;
  }

  return app(req, res);
};
