import {
  BookOpen, CheckCircle2, Clock, Flag, Globe, GraduationCap, Heart, Lightbulb, Lock, MessageCircle, Rocket, Search, ShieldCheck, Star, Target,
  ThumbsUp, TrendingUp, Trophy, Users, Zap, type LucideIcon,
} from "lucide-react";
import type { IconId } from "@/lib/element-style";

/** The picture for each icon name. The names (and which are allowed) live in lib/element-style.ts. */
export const ICON_COMPONENTS: Record<IconId, LucideIcon> = {
  lightbulb: Lightbulb, search: Search, users: Users, check: CheckCircle2, star: Star, zap: Zap,
  heart: Heart, rocket: Rocket, shield: ShieldCheck, target: Target, book: BookOpen, clock: Clock, message: MessageCircle,
  trophy: Trophy, flag: Flag, globe: Globe, lock: Lock, "thumbs-up": ThumbsUp, "trending-up": TrendingUp, graduation: GraduationCap,
};

/** The icon each badge slot starts with: the template's original six, in order. */
export const DEFAULT_ICONS: IconId[] = ["lightbulb", "search", "users", "check", "star", "zap"];
