const { randomUUID } = require("crypto");
const db = require("../src/db");

const samples = ["Morning in Birmingham", "Five-minute pasta", "Street football skills"];

async function main() {
  const { resources } = await db.videos.items.query("SELECT VALUE COUNT(1) FROM c").fetchAll();
  if (resources[0] > 0) {
    console.log(`Skipped: ${resources[0]} videos already exist`);
    return;
  }
  for (const [i, title] of samples.entries()) {
    await db.videos.items.create({
      id: randomUUID(),
      title,
      description: "Sample video",
      creatorId: "sample",
      creatorName: "Sample Creator",
      status: "ready",
      views: 0,
      createdAt: new Date(Date.now() - (i + 1) * 60_000).toISOString(),
    });
  }
  console.log(`Added ${samples.length} sample videos`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});