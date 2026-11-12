/** The words the workspace uses, explained once. Shown in the help drawer. */
export const HELP: { term: string; text: string }[] = [
  { term: 'Predicted range', text: 'An estimate of the final exam score, always shown as a range (for example 62–70), never a single number. It is a forecast from the marks so far, not a promise.' },
  { term: 'Risk: High, Medium, Low', text: 'How worried to be about the predicted range. High means the range is low or falls below the pass mark or the student’s own target; Low means it is comfortably above. Risk never goes down because of a good guess, only because of better marks.' },
  { term: 'Confidence', text: 'How much evidence stands behind a prediction. More assessments, more topics covered and steadier results mean higher confidence and a narrower range.' },
  { term: 'Gap to target', text: 'How many points the predicted score is below the target (the school’s target, or a student’s own target if one was set). Bigger gap, more attention.' },
  { term: 'Bands: Strong, Average, Needs improvement, Weak', text: 'A topic or subject percentage is placed in a band using the thresholds your school set. Weak is below the “needs improvement” line.' },
  { term: 'Provisional', text: 'A result built on very few assessments. It is shown, but marked, because it can change a lot with the next test.' },
  { term: 'Priority topics', text: 'Each student’s weakest, most valuable topics to work on next, ranked by how much improving them would raise the final score (low marks × exam weight × trend).' },
  { term: 'Practice cycle', text: 'Recommended → assigned → started → completed → reassessed. After the practice, a short one-topic reassessment is marked and the prediction is recalculated. A student works on at most three topics at once.' },
  { term: 'Draft and published marks', text: 'Marks you type are drafts and change nothing. When a sheet is published it locks, the marks become scores, and predictions are recalculated within seconds.' },
  { term: 'Sections', text: 'You only see the classes and sections you are assigned to. If a class or student is missing, ask your school administrator to check your assignments.' },
];
