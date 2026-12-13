import { MongoClient } from "mongodb";

type GlobalMongo = typeof globalThis & { mongoPromise?: Promise<MongoClient>; indexPromise?: Promise<string> };

export async function schedulesCollection() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not configured");

  const state = globalThis as GlobalMongo;
  state.mongoPromise ??= new MongoClient(uri, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
  }).connect();
  let client: MongoClient;
  try {
    client = await state.mongoPromise;
  } catch (error) {
    state.mongoPromise = undefined;
    throw error;
  }
  const collection = client.db(process.env.MONGODB_DATABASE || "f1clock").collection<SeasonDocument>("seasons");
  state.indexPromise ??= collection.createIndex({ season: 1 }, { unique: true });
  try {
    await state.indexPromise;
  } catch (error) {
    state.indexPromise = undefined;
    throw error;
  }
  return collection;
}

export async function testAlarmsCollection() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not configured");

  const state = globalThis as GlobalMongo;
  state.mongoPromise ??= new MongoClient(uri, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
  }).connect();
  let client: MongoClient;
  try {
    client = await state.mongoPromise;
  } catch (error) {
    state.mongoPromise = undefined;
    throw error;
  }
  return client.db(process.env.MONGODB_DATABASE || "f1clock").collection<TestAlarmDocument>("test_alarms");
}

export type TestAlarmDocument = {
  _id: string;
  season: number;
  event_id: string;
  session_id: string;
  event_name: string;
  session_type: "RACE";
  country: string;
  circuit: string;
  timezone: string;
  weekend_type: "standard";
  status: "CONFIRMED";
  created_at_utc: string;
  start_time_utc: string;
  expires_at_utc: string;
  pre_alert_seconds: number[];
};

export type SeasonDocument = {
  season: number;
  version: number;
  last_updated: string;
  calendar: Calendar;
  audit: AuditEntry[];
  operations: Operation[];
};

export type Calendar = {
  season: number;
  version: number;
  last_updated: string;
  source: string;
  verification_status: string;
  events: Event[];
};

export type Event = {
  event_id: string;
  round: number;
  name: string;
  country: string;
  circuit: string | null;
  weekend_type: string;
  weekend_start_date: string | null;
  weekend_end_date: string | null;
  timezone: string;
  sessions: Session[];
};

export type Session = {
  session_id: string;
  type: string;
  start_time_utc: string | null;
  status: string;
};

export type AuditEntry = {
  publication_id: string;
  season: number;
  previous_version: number;
  new_version: number;
  published_at: string;
  administrator_identity: string;
  operation_result: "published" | "unchanged";
  idempotency_key_hash: string;
};

export type Operation = {
  key_hash: string;
  body_hash: string;
  result: { season: number; version: number; changed: boolean };
};
