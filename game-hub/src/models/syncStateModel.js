import mongoose from "mongoose";
const { Schema, models, model } = mongoose;

// Remembers how far each background sync has got, one document per sync
const syncStateSchema = new Schema({
  key: {
    type: String,
    required: true,
    unique: true,
  },
  lastSyncedAt: {
    type: Date,
    required: true,
  },
});

const SyncState = models.SyncState || model("SyncState", syncStateSchema);

export default SyncState;
