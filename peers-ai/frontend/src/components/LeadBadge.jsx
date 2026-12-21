import { Badge } from './ui'
import { resultInfo } from '../lib/leads'

export default function LeadBadge({ status, className }) {
  if (!status) return <span className="text-xs text-slate-400">—</span>
  const i = resultInfo(status)
  return <Badge color={i.color} className={className}>{i.label}</Badge>
}
