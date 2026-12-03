import type {
  CalendarEventSummary,
  YouTubeChannelStats,
  YouTubeCommentItem,
  YouTubeVideoSummary,
} from "./types";

interface GoogleApiErrorBody {
  error?: { message?: string; code?: number };
}

async function googleFetch<T>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });

  if (!res.ok) {
    let message = `Google API error (${res.status})`;
    try {
      const body = (await res.json()) as GoogleApiErrorBody;
      if (body.error?.message) message = body.error.message;
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }

  return (await res.json()) as T;
}

export async function fetchTodayCalendarEvents(
  accessToken: string,
  timeZone = "Asia/Kolkata"
): Promise<CalendarEventSummary[]> {
  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(now);
  endOfDay.setHours(23, 59, 59, 999);

  const params = new URLSearchParams({
    timeMin: startOfDay.toISOString(),
    timeMax: endOfDay.toISOString(),
    singleEvents: "true",
    orderBy: "startTime",
    maxResults: "15",
    timeZone,
  });

  const data = await googleFetch<{
    items?: Array<{
      id: string;
      summary?: string;
      location?: string;
      htmlLink?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }>;
  }>(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?${params.toString()}`,
    accessToken
  );

  return (data.items || []).map((item) => ({
    id: item.id,
    summary: item.summary || "(Untitled event)",
    start: item.start?.dateTime || item.start?.date || "",
    end: item.end?.dateTime || item.end?.date || "",
    location: item.location,
    htmlLink: item.htmlLink,
  }));
}

export async function createCalendarEvent(
  accessToken: string,
  input: {
    summary: string;
    startIso: string;
    endIso: string;
    description?: string;
    timeZone?: string;
  }
): Promise<CalendarEventSummary> {
  const timeZone = input.timeZone || "Asia/Kolkata";
  const created = await googleFetch<{
    id: string;
    summary?: string;
    location?: string;
    htmlLink?: string;
    start?: { dateTime?: string; date?: string };
    end?: { dateTime?: string; date?: string };
  }>("https://www.googleapis.com/calendar/v3/calendars/primary/events", accessToken, {
    method: "POST",
    body: JSON.stringify({
      summary: input.summary,
      description: input.description || "Scheduled by ULTRON",
      start: { dateTime: input.startIso, timeZone },
      end: { dateTime: input.endIso, timeZone },
    }),
  });

  return {
    id: created.id,
    summary: created.summary || input.summary,
    start: created.start?.dateTime || input.startIso,
    end: created.end?.dateTime || input.endIso,
    location: created.location,
    htmlLink: created.htmlLink,
  };
}

export async function fetchYouTubeOverview(accessToken: string): Promise<{
  channel: YouTubeChannelStats | null;
  videos: YouTubeVideoSummary[];
  comments: YouTubeCommentItem[];
}> {
  const channelRes = await googleFetch<{
    items?: Array<{
      id: string;
      snippet?: {
        title?: string;
        description?: string;
        thumbnails?: { default?: { url?: string }; medium?: { url?: string } };
      };
      statistics?: {
        subscriberCount?: string;
        viewCount?: string;
        videoCount?: string;
      };
      contentDetails?: {
        relatedPlaylists?: { uploads?: string };
      };
    }>;
  }>(
    "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics,contentDetails&mine=true",
    accessToken
  );

  const ch = channelRes.items?.[0];
  if (!ch) {
    return { channel: null, videos: [], comments: [] };
  }

  const channel: YouTubeChannelStats = {
    channelId: ch.id,
    title: ch.snippet?.title || "My Channel",
    description: ch.snippet?.description,
    thumbnailUrl:
      ch.snippet?.thumbnails?.medium?.url || ch.snippet?.thumbnails?.default?.url,
    subscriberCount: ch.statistics?.subscriberCount || "0",
    viewCount: ch.statistics?.viewCount || "0",
    videoCount: ch.statistics?.videoCount || "0",
  };

  const uploadsPlaylistId = ch.contentDetails?.relatedPlaylists?.uploads;
  let videos: YouTubeVideoSummary[] = [];
  const comments: YouTubeCommentItem[] = [];

  if (uploadsPlaylistId) {
    const playlistRes = await googleFetch<{
      items?: Array<{ contentDetails?: { videoId?: string } }>;
    }>(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(
        uploadsPlaylistId
      )}&maxResults=5`,
      accessToken
    );

    const videoIds = (playlistRes.items || [])
      .map((i) => i.contentDetails?.videoId)
      .filter((id): id is string => Boolean(id));

    if (videoIds.length > 0) {
      const videosRes = await googleFetch<{
        items?: Array<{
          id: string;
          snippet?: {
            title?: string;
            publishedAt?: string;
            thumbnails?: { medium?: { url?: string } };
          };
          statistics?: {
            viewCount?: string;
            likeCount?: string;
            commentCount?: string;
          };
        }>;
      }>(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${encodeURIComponent(
          videoIds.join(",")
        )}`,
        accessToken
      );

      videos = (videosRes.items || []).map((v) => ({
        id: v.id,
        title: v.snippet?.title || "Untitled Video",
        publishedAt: v.snippet?.publishedAt || "",
        viewCount: v.statistics?.viewCount || "0",
        likeCount: v.statistics?.likeCount || "0",
        commentCount: v.statistics?.commentCount || "0",
        thumbnailUrl: v.snippet?.thumbnails?.medium?.url,
      }));

      // Fetch top comments for up to 3 latest videos
      for (const video of videos.slice(0, 3)) {
        try {
          const threadsRes = await googleFetch<{
            items?: Array<{
              id: string;
              snippet?: {
                topLevelComment?: {
                  id: string;
                  snippet?: {
                    authorDisplayName?: string;
                    textOriginal?: string;
                    textDisplay?: string;
                    likeCount?: number;
                    publishedAt?: string;
                  };
                };
              };
            }>;
          }>(
            `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&videoId=${encodeURIComponent(
              video.id
            )}&order=relevance&maxResults=4`,
            accessToken
          );

          for (const thread of threadsRes.items || []) {
            const top = thread.snippet?.topLevelComment;
            if (!top?.id) continue;
            comments.push({
              commentId: top.id,
              videoId: video.id,
              videoTitle: video.title,
              authorDisplayName: top.snippet?.authorDisplayName || "Viewer",
              textDisplay:
                top.snippet?.textOriginal || top.snippet?.textDisplay || "",
              likeCount: top.snippet?.likeCount || 0,
              publishedAt: top.snippet?.publishedAt || "",
            });
          }
        } catch {
          // Comments may be disabled on a specific video; skip gracefully
        }
      }
    }
  }

  return { channel, videos, comments };
}

export async function postYouTubeCommentReply(
  accessToken: string,
  parentCommentId: string,
  textOriginal: string
): Promise<{ id: string; textOriginal: string }> {
  const res = await googleFetch<{
    id: string;
    snippet?: { textOriginal?: string };
  }>("https://www.googleapis.com/youtube/v3/comments?part=snippet", accessToken, {
    method: "POST",
    body: JSON.stringify({
      snippet: {
        parentId: parentCommentId,
        textOriginal,
      },
    }),
  });

  return {
    id: res.id,
    textOriginal: res.snippet?.textOriginal || textOriginal,
  };
}
