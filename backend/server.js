const config = require("./src/config");
const app = require("./src/app");

app.listen(config.port, () => console.log(`API running on port ${config.port}`));