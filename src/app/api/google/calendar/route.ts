import { NextRequest, NextResponse } from "next/server";
import {
  buildGoogleConnectionStatus,
  getValidGoogleAccessToken,
} from "@/lib/google-auth";
import {
  createCalendarEvent,
  fetchTodayCalendarEvents,
} from "@/lib/google-apis";

export async function GET(request: NextRequest) {
  const session = await getValidGoogleAccessToken(true);
  const status = buildGoogleConnectionStatus(session);

  if (!session || !status.connected) {
    return NextResponse.json(
      { error: "Google account is not connected.", notConnected: true },
      { status: 401 }
    );
  }
  if (!status.hasCalendarRead) {
    return NextResponse.json(
      { error: "Calendar read scope not granted.", needsUpgrade: "readonly" },
      { status: 403 }
    );
  }

  const timeZone =
    request.nextUrl.searchParams.get("timeZone") || "Asia/Kolkata";

  try {
    const events = await fetchTodayCalendarEvents(session.accessToken, timeZone);
    return NextResponse.json({ events });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to fetch Google Calendar events.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const session = await getValidGoogleAccessToken(true);
  const status = buildGoogleConnectionStatus(session);

  if (!session || !status.connected) {
    return NextResponse.json(
      { error: "Google account is not connected.", notConnected: true },
      { status: 401 }
    );
  }

  if (!status.hasCalendarWrite) {
    return NextResponse.json(
      {
        error:
          "Calendar write permission is required to create events. Grant access first.",
        needsUpgrade: "calendar_write",
      },
      { status: 403 }
    );
  }

  let body: {
    summary?: string;
    startIso?: string;
    endIso?: string;
    description?: string;
    timeZone?: string;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (!body.summary?.trim() || !body.startIso || !body.endIso) {
    return NextResponse.json(
      { error: "summary, startIso, and endIso are required." },
      { status: 400 }
    );
  }

  try {
    const event = await createCalendarEvent(session.accessToken, {
      summary: body.summary.trim(),
      startIso: body.startIso,
      endIso: body.endIso,
      description: body.description,
      timeZone: body.timeZone,
    });
    return NextResponse.json({ event });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to create Google Calendar event.",
      },
      { status: 500 }
    );
  }
}
