import {
  AlertTriangle,
  Eye,
  Gauge,
  Power,
  RefreshCw,
  Sparkles,
  Wrench,
} from "lucide-react";
import type { StepIconKind } from "../types";

interface StepIconProps {
  kind: StepIconKind | string;
  className?: string;
}

export function StepIcon({ kind, className = "w-5 h-5" }: StepIconProps) {
  switch (kind) {
    case "power":
      return <Power className={className} aria-hidden="true" />;
    case "eye":
      return <Eye className={className} aria-hidden="true" />;
    case "clean":
      return <Sparkles className={className} aria-hidden="true" />;
    case "measure":
      return <Gauge className={className} aria-hidden="true" />;
    case "warning":
      return <AlertTriangle className={className} aria-hidden="true" />;
    case "replace":
      return <RefreshCw className={className} aria-hidden="true" />;
    case "wrench":
    default:
      return <Wrench className={className} aria-hidden="true" />;
  }
}
