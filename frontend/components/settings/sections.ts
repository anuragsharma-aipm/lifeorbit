import { Bell, Bot, CircleHelp, Cpu, Database, HardDrive, Languages, LayoutGrid, Lock, type LucideIcon, Palette, Plug, ShieldCheck, User, Users } from "lucide-react";
import type { ComponentType } from "react";
import type { Profile } from "@/lib/types";
import { Admin } from "./admin";
import { AiProviders } from "./ai-providers";
import { Backups, DataManagement } from "./data";
import { Appearance, Dashboards, Help, LanguageSection, Notifications, PersonalProfile } from "./general";
import { Integrations } from "./integrations";
import { AgentPermissions, PrivacyCentre } from "./privacy";
import { Security } from "./security";

export type SectionProps = { profile: Profile };
export const SECTIONS = [
  { key: "profile", icon: User, body: PersonalProfile }, { key: "language", icon: Languages, body: LanguageSection }, { key: "appearance", icon: Palette, body: Appearance },
  { key: "dashboard", icon: LayoutGrid, body: Dashboards }, { key: "ai", icon: Cpu, body: AiProviders }, { key: "permissions", icon: Bot, body: AgentPermissions },
  { key: "integrations", icon: Plug, body: Integrations }, { key: "notifications", icon: Bell, body: Notifications }, { key: "privacy", icon: ShieldCheck, body: PrivacyCentre },
  { key: "security", icon: Lock, body: Security }, { key: "data", icon: Database, body: DataManagement }, { key: "backups", icon: HardDrive, body: Backups },
  { key: "help", icon: CircleHelp, body: Help }, { key: "admin", icon: Users, body: Admin },
] as const satisfies readonly { key: string; icon: LucideIcon; body: ComponentType<SectionProps> }[];
