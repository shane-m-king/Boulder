// Imports only the games IGDB has added or changed since the last sync, then
// updates every game's popularity scores.
// Usage: npm run games:sync
import mongoose from "mongoose";
import * as dotenv from "dotenv";
import connect from "../dbConfig/dbConfig";
import { getLastSync, getTrending, importGames, refreshScores, saveLastSync } from "../helpers/igdb";

dotenv.config({ path: ".env.local", quiet: true });

// Re-check a little before the last sync, in case IGDB publishes changes late
const OVERLAP_MS = 60 * 60 * 1000;

const syncGames = async () => {
  try {
    await connect();

    const lastSync = await getLastSync();
    if (!lastSync) {
      throw new Error("No previous sync found. Run `npm run games:seed` first.");
    }

    const startedAt = new Date();
    const trending = await getTrending();
    console.log(`Syncing games changed since ${lastSync.toISOString()}`);

    const { processed, added } = await importGames({
      trending,
      updatedSince: new Date(lastSync.getTime() - OVERLAP_MS),
      onPage: ({ processed, total }) => console.log(`${processed}/${total} games processed`),
    });

    // Saved only on success, so a failed run is covered by the next one
    await saveLastSync(startedAt);
    console.log(`Sync complete: ${processed} games processed, ${added} new`);
    console.log(`${await refreshScores(trending)} popularity scores updated`);
  } catch (error) {
    console.error("Error syncing games:", error);
    process.exitCode = 1;
  } finally {
    await mongoose.connection.close();
  }
};

syncGames();
