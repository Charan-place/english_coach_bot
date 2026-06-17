import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { getCollection } from "@/lib/db";

export async function GET(req) {
  const user = getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const day = searchParams.get("day");

  const messagesCol = await getCollection("messages");
  if (!messagesCol) return NextResponse.json({ todayUsd: 0, totalUsd: 0 });

  const [todayAgg, totalAgg] = await Promise.all([
    day
      ? messagesCol
          .aggregate([
            { $match: { userId: user.userId, day } },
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
    todayUsd: todayAgg[0]?.total || 0,
    totalUsd: totalAgg[0]?.total || 0,
  });
}
