export type MemoryCategory =
  | "profile"
  | "goal"
  | "preference"
  | "person"
  | "task"
  | "meeting";

export interface MemoryItem {
  id: string;
  category: MemoryCategory;
  fact: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  source?: "auto" | "manual" | "meeting";
}

export interface CalendarEventSummary {
  id: string;
  summary: string;
  start: string;
  end: string;
  location?: string;
  htmlLink?: string;
}

export interface YouTubeChannelStats {
  channelId: string;
  title: string;
  description?: string;
  thumbnailUrl?: string;
  subscriberCount: string;
  viewCount: string;
  videoCount: string;
}

export interface YouTubeVideoSummary {
  id: string;
  title: string;
  publishedAt: string;
  viewCount: string;
  likeCount: string;
  commentCount: string;
  thumbnailUrl?: string;
}

export interface YouTubeCommentItem {
  commentId: string;
  videoId: string;
  videoTitle: string;
  authorDisplayName: string;
  textDisplay: string;
  likeCount: number;
  publishedAt: string;
}

export interface DraftCommentReply {
  commentId: string;
  videoId: string;
  videoTitle: string;
  authorDisplayName: string;
  originalComment: string;
  suggestedReply: string;
  posted?: boolean;
}

export interface YouTubeIdeasPayload {
  ideas: {
    title: string;
    hook: string;
    angle: string;
  }[];
  draftReplies: DraftCommentReply[];
}

export interface MorningBriefData {
  generatedAt: string;
  disclaimer: string;
  spokenSummary: string;
  calendarEvents: CalendarEventSummary[];
  calendarNote?: string;
  youtubeStats: YouTubeChannelStats | null;
  youtubeNote?: string;
  watchlist: string[];
  marketBriefMarkdown: string;
  sources: { title: string; uri: string }[];
}

export interface ChatActionPayload {
  type:
    | "calendar_created"
    | "calendar_list"
    | "calendar_upgrade_required"
    | "youtube_overview"
    | "youtube_ideas"
    | "youtube_draft_reply"
    | "morning_brief"
    | "meeting_summary";
  calendarEvent?: CalendarEventSummary;
  calendarEvents?: CalendarEventSummary[];
  pendingCalendarDraft?: {
    summary: string;
    startIso: string;
    endIso: string;
    description?: string;
  };
  youtubeStats?: YouTubeChannelStats | null;
  youtubeVideos?: YouTubeVideoSummary[];
  youtubeIdeas?: YouTubeIdeasPayload;
  draftReply?: DraftCommentReply;
  morningBrief?: MorningBriefData;
  meetingSummary?: {
    title: string;
    summary: string;
    decisions: string[];
    actionItems: string[];
  };
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  savedMemories?: MemoryItem[];
  action?: ChatActionPayload;
}

export interface GoogleConnectionStatus {
  configured: boolean;
  connected: boolean;
  email?: string;
  name?: string;
  picture?: string;
  scopes: string[];
  hasCalendarRead: boolean;
  hasCalendarWrite: boolean;
  hasYouTubeRead: boolean;
  hasYouTubeWrite: boolean;
}

export interface HealthStatus {
  geminiConfigured: boolean;
  elevenLabsConfigured: boolean;
  elevenLabsVoiceConfigured: boolean;
  googleOAuthConfigured: boolean;
}
