import type { PracticeResult } from '@/components/workspace/practice';

/** The shape of GET /students/{id}/report (see apps/api/app/services/views.py: student_detail). */
export interface Point {
  assessment_id: number;
  title: string;
  type: string;
  date: string;
  weight: number;
  m: number;
  M: number;
  pct: number;
  in_recent: boolean;
}
export interface TopicPoint {
  assessment_id: number;
  title: string;
  date: string;
  type: string;
  weight: number;
  pct: number;
  reassessment: boolean;
}
export interface Topic {
  id: number;
  name: string;
  exam_weight: number;
  assessed: boolean;
  // The fields below are left out entirely (not null) for a topic the student has not been assessed on.
  pct?: number | null;
  band?: string | null;
  trend?: string | null;
  n?: number;
  label?: string | null;
  latest?: number | null;
  priority?: number | null;
  pct_before_reassessment?: number | null;
  reassessed_pct?: number | null;
  points?: TopicPoint[];
}
export interface Domain {
  id: number;
  name: string;
  assessed: boolean;
  pct: number | null;
  band: string | null;
  trend: string | null;
  risk: string | null;
  topics: Topic[];
}
export interface HistoryEvent {
  kind: string;
  assessment_id?: number | null;
  event: string;
  date: string;
  P: number;
  low: number;
  high: number;
  confidence: string;
  risk: string;
  escalated: boolean;
}
export interface Prediction {
  P: number;
  base: number;
  shift: number;
  trend_adjustment: number;
  range_parts: [string, number][];
  low: number;
  high: number;
  confidence: string;
  confidence_reason: string;
  base_risk: string;
  risk: string;
  escalated: boolean;
  escalation: string[];
  factors: string[];
}
export interface SubjectReport {
  id: number;
  name: string;
  final_max_marks: number;
  current: number | null;
  H: number | null;
  R: number | null;
  slope: number | null;
  n: number;
  coverage: number;
  trend: string | null;
  points: Point[];
  prediction: Prediction | null;
  history: HistoryEvent[];
  domains: Domain[];
}
export interface Recommendation {
  topic_id: number;
  topic: string;
  subject_id: number;
  subject: string;
  pct: number;
  priority_score: number;
  rank: number;
  rec_id: number | null;
  rule_id: string;
  action: string;
  load: string;
}
export interface Report {
  student: { id: number; name: string; admission_no: string | null; section: string | null; target: number | null; grade?: number | null; roll_no?: string | null };
  as_of: string | null;
  config_version: number;
  overall: { current: number; P: number; low: number; high: number; confidence: string; risk: string; trend: string } | null;
  subjects: SubjectReport[];
  priorities: { topic_id: number; topic: string; subject_id: number; subject: string; pct: number; exam_weight: number; trend: string; score: number; rank: number }[];
  recommendations: {
    topics: Recommendation[];
    extras: { kind: string; subject_id: number; subject: string; rule_id: string; action: string; load: string; why: string; topics: string[] }[];
    blocked_by_limit: boolean;
  };
  interventions: { id: number; rec_id: number; topic: string | null; subject: string | null; status: string; start: string | null; due: string | null; reassessment_id: number | null; result: PracticeResult | null }[];
}
