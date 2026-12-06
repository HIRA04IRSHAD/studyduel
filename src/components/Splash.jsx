import { Swords } from "lucide-react";
import { Spinner } from "./ui";

export default function Splash({ label = "Loading your duel…" }) {
  return (
    <div className="splash">
      <div className="brand-mark" style={{ width: 52, height: 52, borderRadius: 16 }}>
        <Swords style={{ width: 26, height: 26 }} />
      </div>
      <div className="row muted small">
        <Spinner size={14} /> {label}
      </div>
    </div>
  );
}
