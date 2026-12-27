export interface Profile {
  id: string;
  username: string;
  full_name: string | null;
  bio: string | null;
  location: string | null;
  avatar_url: string | null;
  cover_url: string | null;
  website: string | null;
  is_private: boolean;
  created_at: string;
}

export interface Country {
  id: string;
  code: string;
  name_en: string;
  name_ar: string;
  name_fr: string;
}

export interface City {
  id: string;
  country_id: string;
  name_en: string;
  name_ar: string;
  name_fr: string;
}

export interface TourismCategory {
  id: string;
  slug: string;
  name_en: string;
  name_ar: string;
  name_fr: string;
  sort_order: number;
}

export interface Notification {
  id: string;
  recipient_id: string;
  actor_id: string;
  kind: 'like' | 'comment' | 'reply' | 'follow' | 'repost' | 'message' | 'follow_request' | 'follow_accept';
  target_type: 'post' | 'reel' | 'comment' | 'user' | 'conversation' | null;
  target_id: string | null;
  is_read: boolean;
  created_at: string;
  actor?: Profile;
}

export interface ConversationSummary {
  id: string;
  other: Profile;
  last_message: { body: string | null; created_at: string; sender_id: string } | null;
  unread: number;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string | null;
  media_type: 'text' | 'image' | 'video' | 'file';
  storage_path: string | null;
  delivered_at?: string | null;
  reply_to?: string | null;
  edited_at?: string | null;
  deleted_at?: string | null;
  read_at: string | null;
  created_at: string;
}
