const { CosmosClient } = require("@azure/cosmos");
const config = require("./config");

// One client for the whole app. It reuses connections, so don't create one per request.
const client = new CosmosClient(config.cosmosConnectionString);
const database = client.database(config.cosmosDatabase);

module.exports = {
  users: database.container("users"),
  videos: database.container("videos"),
  comments: database.container("comments"),
  ratings: database.container("ratings"),
};