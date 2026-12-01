import { NextResponse } from 'next/server';
import { connectToMongoDB } from '../../../lib/mongodb';
import { connectOrFallback, getStoreStatus } from '../../../lib/db';

export async function GET() {
  const mongo = await connectToMongoDB();
  await connectOrFallback();
  const status = getStoreStatus();

  if (mongo.connected) {
    console.info(
      `[Health] MongoDB Atlas LIVE — db="${mongo.dbName}" host="${mongo.host}"`,
    );
  } else {
    console.warn(
      `[Health] MongoDB Atlas OFFLINE (${mongo.error}) — using local-json-fallback`,
    );
  }

  return NextResponse.json(
    {
      ok: true,
      database: mongo.connected ? 'mongodb' : 'local-json-fallback',
      mongoConnected: mongo.connected,
      dbName: mongo.dbName,
      host: mongo.host,
      error: mongo.error,
      userCount: status.userCount,
      expenseCount: status.expenseCount,
    },
    { status: 200 },
  );
}
