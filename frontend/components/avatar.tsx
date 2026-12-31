import { Book, Compass, Cpu, Flame, Heart, Home, Leaf, Mountain, Orbit, Star, Wallet, Zap } from "lucide-react";

const ICONS: Record<string, typeof Star> = { orbit: Orbit, chip: Cpu, bolt: Zap, heart: Heart, flame: Flame, mountain: Mountain, home: Home, book: Book, compass: Compass, coins: Wallet, star: Star, leaf: Leaf };

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const Icon = ICONS[name] ?? Star;
  return <span className="grid shrink-0 place-items-center rounded-full border-2 border-violet/50 bg-surface text-primary" style={{ width: size, height: size }} aria-hidden><Icon size={size * 0.45} /></span>;
}
