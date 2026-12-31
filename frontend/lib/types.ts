export interface Profile {
  preferred_name: string; locale: string; timezone: string; country: string; currency: string; theme: "system" | "light" | "dark";
  text_size: "normal" | "large"; reduced_motion: boolean; detail_level: "calm" | "full"; coaching_style: string; weekly_hours: number | null;
  water_goal_ml: number; about: Record<string, string | string[]> | null; balance_note: string | null; notify: Record<string, boolean>;
  reviews: Record<string, boolean>; retention: Record<string, number>; backup: Record<string, boolean | number>;
  location: { name: string } | null; onboarded: boolean; today: string;
  user: { id: string; email: string; role: string; is_demo: boolean; totp_enabled: boolean };
}
export interface Dimension { id: string; key: string | null; name: string; description: string; position: number; weight: number; rating: number | null; desired: number | null; archived: boolean }
export interface Orbit {
  dimensions: Dimension[]; index: number | null; gap: number | null; last_assessed: string | null;
  compare: Record<string, { date: string; ratings: Record<string, number>; index: number | null }>;
}
export interface Progress { percent: number | null; raw: number | null; method: string; inputs: Record<string, number | string | null> }
export interface Goal {
  id: string; parent_id: string | null; dimension_id: string | null; level: string; title: string; motivation: string; kind: string;
  baseline: number | null; current: number | null; target: number | null; unit: string; maintain: string; measurement: string;
  start_date: string | null; target_date: string | null; resources: string; weekly_hours: number | null; dependencies: string[]; obstacles: string;
  minimum_action: string; review_frequency: string; recovery_plan: string; status: string; source: string; progress: Progress;
}
export interface Milestone { id: string; goal_id: string; title: string; due: string | null; done_on: string | null }
export interface GoalDetail extends Goal {
  updates: { id: string; date: string; value: number | null; note: string }[]; milestones: Milestone[];
  tasks: { id: string; title: string; date: string; done: boolean }[]; habits: { id: string; title: string }[]; projected_finish: string | null;
}
export interface Habit {
  id: string; title: string; dimension_id: string | null; goal_id: string | null; cue: string; minimum: string; schedule: string; days: number[]; times_per_week: number;
  start_date: string; paused_until: string | null; consistency: number | null; completed: number; eligible: number; unknown: number; rest: number;
  days_log: { date: string; status: string }[]; done_this_week: number; due_today: boolean; paused: boolean; today: string | null;
}
export interface Task { id: string; title: string; date: string; scope: string; top: boolean; done_at: string | null; goal_id: string | null; dimension_id: string | null; minutes: number | null; times_moved: number }
export interface Checkin {
  date: string; mood: number | null; energy: number | null; sleep_hours: number | null; water_ml: number | null; intention: string | null;
  evening: Record<string, string> | null; started_at: string | null; closed_at: string | null; support?: boolean;
}
export interface CalEvent { id: string; title: string; starts_at: string; ends_at: string | null; all_day: boolean; category: string; outdoor: boolean; countdown: boolean; location: string; subscription_id: string | null; dimension_id: string | null }
export interface Suggestion { key: string; signature: string; basis: string; params: Record<string, unknown>; evidence: Record<string, unknown>; href: string; apply: { type: string; title: string } | null; dimension_id: string | null }
export interface Weather {
  state: "off" | "stale" | "ok"; place?: string; fetched_at?: string; now?: { temperature: number; code: number };
  days?: { date: string; high: number; low: number; rain: number | null; code: number }[];
}
export interface Money { spent: number; income: number; by_category: Record<string, number>; currency: string; budgets: { category: string; limit: number; spent: number }[] }
export interface Today {
  date: string; hour: number; checkin: Checkin | null; checkins: Checkin[]; tasks: Task[]; week_tasks: Task[]; habits: Habit[]; goals: Goal[]; events: CalEvent[];
  milestones: { id: string; title: string; due: string; goal_id: string; goal: string }[]; countdowns: CalEvent[];
  activity: { date: string; kind: string; minutes: number }[]; suggestions: Suggestion[];
  next: { key: string; params: Record<string, string>; href: string; task_id?: string; habit_id?: string };
  news: { title: string; url: string; source: string; published_at: string | null }[]; has_feeds: boolean;
  agent_runs: { id: string; agent_id: string; agent: string; avatar: string; output: string; at: string }[];
  journal: { date: string; title: string | null; excerpt: string } | null; gratitude: { date: string; body: string }[];
  reading: { id: string; title: string; author: string; kind: string; progress: number; total: number | null }[]; books_this_year: number; money: Money; weather: Weather;
}
export interface WidgetSpec { type: string; size: number; hidden: boolean }
export interface Dashboard { id: string; name: string; template: string; widgets: WidgetSpec[]; active: boolean }
export interface Dashboards { dashboards: Dashboard[]; widgets: Record<string, number>; templates: Record<string, WidgetSpec[]> }
export interface Schedule { type: string; time: string; days: number[]; day: number }
export interface AgentConfig {
  name: string; avatar: string; template: string | null; purpose: string; personality: string; instructions: string; knowledge: string | null; provider_id: string | null; model: string;
  use_ai: boolean; scopes: string[]; feed_ids: string[]; keywords: string[]; schedule: Schedule; timezone: string; output_format: string; max_words: number;
  notify_app: boolean; notify_email: boolean; memory: boolean; may_propose: boolean; monthly_cost_limit: number | null;
}
export interface Engine { provider: string; model: string; local: boolean }
export interface Agent extends AgentConfig {
  id: string; status: string; tested_at: string | null; next_run_at: string | null; engine: Engine | null; cost_this_month: number; restricted: string[];
  last_run: { at: string | null; status: string; trigger: string; output: string } | null;
}
export interface Run {
  id: string; agent_id: string; trigger: string; status: string; engine: string | null; scopes: string[]; output: string | null;
  sources: { n: number; title: string; url: string; source: string; published_at: string | null }[]; proposals: { type: string; title: string; date: string; state: string }[] | null;
  tokens_in: number; tokens_out: number; cost: number | null; error: string | null; error_detail: string | null; finished_at: string | null; created_at: string;
}
export interface AgentDetail extends Agent { runs: Run[]; memories: { id: string; content: string; created_at: string }[] }
export interface Agents { agents: Agent[]; templates: AgentConfig[]; scopes: string[]; avatars: string[] }
export interface Provider {
  id: string; type: string; name: string; base_url: string; model: string; temperature: number | null; max_output_tokens: number; price_in: number | null; price_out: number | null;
  capabilities: Record<string, boolean | number | null>; last_test: { ok: boolean; at: string; code?: string; detail?: string; model?: string } | null; has_key: boolean; local: boolean;
}
export interface ProviderType { type: string; label: string; base_url: string; needs_key: boolean; url_editable: boolean; url_hint: string; example_model: string; local: boolean; key_url: string }
export interface AiSettings {
  default_provider: string | null; fallback_provider: string | null; routes: Record<string, { provider_id: string; model: string }>; local_only: boolean; journal_external: boolean;
  daily_limit: number | null; monthly_limit: number | null; purposes: string[]; configured: boolean;
  usage: { today: number; month: number; providers: { provider: string; calls: number; tokens_in: number; tokens_out: number; cost: number; unpriced: number }[] };
}
export interface Subscription { id: string; kind: string; name: string; category: string; last_ok_at: string | null; last_error: string | null }
export interface Report { id: string; kind: string; start: string; end: string; content: { sections: { key: string; lines: string[] }[]; suggested_priorities: string[]; ai_summary: string | null; ai_engine: string | null }; notes: Record<string, string> }
export interface PeriodSummary {
  start: string; end: string; habits: { percent: number | null; completed: number; eligible: number; rest: number; unknown: number; each: { id: string; title: string; percent: number | null; completed: number; eligible: number }[] };
  recovery: { percent: number | null; recovered: number; missed: number }; commitments: { done: number; total: number }; tasks: { done: number; total: number };
  milestones: { reached: number; due: number; due_done: number }; mood: number | null; energy: number | null; sleep: number | null; checkins: number;
  minutes: { total: number; by_kind: Record<string, number>; by_dimension: { id: string | null; key: string | null; name: string; minutes: number }[] }; index: number | null; gap: number | null;
}
export interface Status { version: string; edition: string; needs_setup: boolean; setup_code: boolean; registration_open: boolean; demo_enabled: boolean; default_locale: string; worker: boolean; email: boolean }
