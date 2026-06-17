import { NextResponse } from "next/server";
import { getUserFromRequest } from "@/lib/auth";
import { getCollection } from "@/lib/db";

export async function GET(req) {
  const user = getUserFromRequest(req);
  if (!user) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  const messagesCol = await getCollection("messages");
  if (!messagesCol) return NextResponse.json({ days: [] });

  const days = await messagesCol
    .aggregate([
      { $match: { userId: user.userId } },
      { $group: { _id: "$day", count: { $sum: 1 } } },
      { $sort: { _id: -1 } },
      { $limit: 60 },
    ])
    .toArray();

  return NextResponse.json({ days: days.map((d) => ({ day: d._id, count: d.count })) });
}
