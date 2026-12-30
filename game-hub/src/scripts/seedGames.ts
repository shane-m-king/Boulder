// Full import of every dated game on IGDB. Safe to re-run: existing games are
// updated in place, and an interrupted run resumes from seedProgress.json. Games
// no longer on IGDB are removed, unless someone has saved or reviewed them.
// Usage: npm run games:seed
import mongoose from "mongoose";
import * as dotenv from "dotenv";
import * as fs from "fs";
import connect from "../dbConfig/dbConfig";
import { getTrending, importGames, refreshScores, removeDelistedGames, saveLastSync } from "../helpers/igdb";

dotenv.config({ path: ".env.local", quiet: true });

const PROGRESS_FILE = "./seedProgress.json";

const seedGames = async () => {
  try {
    const saved = fs.existsSync(PROGRESS_FILE)
      ? JSON.parse(fs.readFileSync(PROGRESS_FILE, "utf-8"))
      : {};
    const afterId: number = saved.lastId ?? 0;
    const startedAt = new Date(saved.startedAt ?? Date.now());
    if (afterId) console.log(`Resuming after IGDB id ${afterId}`);

    await connect();
    const trending = await getTrending();

    const { processed, added } = await importGames({
      trending,
      afterId,
      onPage: ({ lastId, processed, total }) => {
        fs.writeFileSync(PROGRESS_FILE, JSON.stringify({ lastId, startedAt }));
        console.log(`${processed}/${total} games processed`);
      },
    });

    // The incremental sync continues from when this seed began
    await saveLastSync(startedAt);
    fs.rmSync(PROGRESS_FILE, { force: true });
    console.log("Updating popularity scores...");
    console.log(`${await refreshScores(trending)} scores updated`);
    console.log(`Seed complete: ${processed} games processed, ${added} new`);

    const { removed, kept } = await removeDelistedGames(startedAt);
    console.log(`${removed} games no longer on IGDB removed, ${kept} kept because they're in use`);
  } catch (error) {
    console.error("Error seeding games:", error);
    process.exitCode = 1;
  } finally {
    await mongoose.connection.close();
  }
};

seedGames();
