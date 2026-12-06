import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import { Button, EmptyState } from "../components/ui";

export default function NotFound() {
  return (
    <div className="page">
      <div className="card roomy" style={{ maxWidth: 520, margin: "60px auto" }}>
        <EmptyState
          icon={Compass}
          title="This page wandered off"
          text="The page you're looking for doesn't exist. Let's get you back to the duel."
          action={
            <Link to="/">
              <Button variant="primary">Back to dashboard</Button>
            </Link>
          }
        />
      </div>
    </div>
  );
}
