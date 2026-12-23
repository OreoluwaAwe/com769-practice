const { CosmosClient } = require("@azure/cosmos");
const config = require("./config");

// One client for the whole app. It reuses connections, so don't create one per request.
const client = new CosmosClient(config.cosmosConnectionString);
const database = client.database(config.cosmosDatabase);

module.exports = {
  users: database.container("users"), // partition key /id (the email)
  videos: database.container("videos"), // partition key /id
  comments: database.container("comments"), // partition key /videoId
  ratings: database.container("ratings"), // partition key /videoId
  likes: database.container("likes"), // partition key /videoId
  notifications: database.container("notifications"), // partition key /userId
};
