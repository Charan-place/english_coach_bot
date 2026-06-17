import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { getCollection } from "@/lib/db";

export async function GET(req) {
  const user = getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const sessionId = searchParams.get("sessionId");

  const messagesCol = await getCollection("messages");
  if (!messagesCol) return NextResponse.json({ sessionUsd: 0, totalUsd: 0 });

  const [sessionAgg, totalAgg] = await Promise.all([
    sessionId
      ? messagesCol
          .aggregate([
            { $match: { userId: user.userId, sessionId } },
            { $group: { _id: null, total: { $sum: "$costUsd" } } },
          ])
          .toArray()
      : Promise.resolve([]),
    messagesCol
      .aggregate([
        { $match: { userId: user.userId } },
        { $group: { _id: null, total: { $sum: "$costUsd" } } },
      ])
      .toArray(),
  ]);

  return NextResponse.json({
    sessionUsd: sessionAgg[0]?.total || 0,
    totalUsd: totalAgg[0]?.total || 0,
  });
}
