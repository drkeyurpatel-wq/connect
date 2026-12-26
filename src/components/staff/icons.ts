import {
  Activity, AlertTriangle, Armchair, BarChart3, BedDouble, BookOpenText, BrainCircuit, Building2, CalendarDays, ClipboardCheck, ClipboardList, DoorOpen, FileBarChart, FileHeart, FlaskConical, GraduationCap,
  HeartHandshake, HeartPulse, Home, IdCard, LayoutDashboard, LogIn, Megaphone, MessageCircle, MessageSquareWarning, Phone, PhoneCall, Rocket, ScrollText, Search, Settings, ShieldCheck, Siren, Star,
  Stethoscope, Tag, Tent, TrendingDown, UserRoundCheck, Users, Waypoints, type LucideIcon,
} from 'lucide-react';

/** One picture per screen, used in the menu, on the More page and on tickets. */
export const ICONS: Record<string, LucideIcon> = {
  work: ClipboardList, day: Stethoscope, road: Waypoints, slipping: AlertTriangle, ai: BrainCircuit, leaks: TrendingDown, find: Search, scripts: BookOpenText,
  leads: PhoneCall, appointments: CalendarDays, opd: Stethoscope, checkin: UserRoundCheck, tests: FlaskConical, surgery: FileHeart, insurance: ShieldCheck, packages: Tag, daycare: Armchair, healthchecks: Activity,
  opinions: GraduationCap, inbox: MessageCircle, calls: Phone, arrivals: LogIn, beds: BedDouble, ward: Building2, rounds: ClipboardCheck, theatre: HeartPulse, discharge: DoorOpen, visitors: IdCard,
  complaints: MessageSquareWarning, grievances: ScrollText, followups: HeartHandshake, homecare: Home, surveys: Star, marketing: Megaphone, network: Users, camps: Tent, loyalty: IdCard,
  launches: Rocket, events: GraduationCap, cockpit: LayoutDashboard, huddle: Siren, reports: FileBarChart, scoreboard: BarChart3, board: Waypoints, settings: Settings,
};
