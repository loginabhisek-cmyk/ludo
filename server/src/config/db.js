import mongoose from 'mongoose';

let dbConnected = false;

export function isDbConnected() {
  return dbConnected && mongoose.connection.readyState === 1;
}

export async function connectDB() {
  const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/ludo_arena';
  mongoose.set('strictQuery', true);

  mongoose.connection.on('connected', () => {
    dbConnected = true;
  });

  mongoose.connection.on('disconnected', () => {
    dbConnected = false;
  });

  mongoose.connection.on('error', () => {
    dbConnected = false;
  });

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 3000,
    });
    dbConnected = true;
    console.log(`[DB] Connected to MongoDB (${mongoose.connection.name})`);
    return true;
  } catch (err) {
    dbConnected = false;
    console.warn(`[DB] MongoDB unavailable (${err.message}). Running with in-memory store fallback.`);
    return false;
  }
}
