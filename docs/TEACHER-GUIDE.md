# Teacher Guide

For teachers using Academic Analyzer. Your school admin must have assigned you to a class, section and subject first. If your pages are empty, ask them to check **Assign teachers to classes**.

## 1. Signing in

Open the invitation email, set a password of at least 10 characters, and you land on `/teacher`. You only see students in the classes you are assigned to.

## 2. The dashboard (`/teacher`)

Pick a class (and section) at the top. The dashboard shows summary cards, **risk by subject**, who needs attention, the assessment schedule, recent activity and the class trend.

## 3. What the numbers mean

- **Current %:** weighted from published assessments only.
- **Predicted range:** a likely final-exam score range, not a single guess. The final exam itself is never an input.
- **Confidence:** Low, Medium or High, based on how many assessments exist, how much of the paper is covered and how steady the scores are.
- **Risk:** High, Medium or Low, from the predicted range against the school's thresholds.
- **Priority topics:** topics ranked by how far below target they are and how much of the final paper they carry.

Every number lists the assessments behind it, so you can check where it came from.

## 4. Entering marks

1. Go to **Assessments** and create an assessment: name, class, subject and the total marks. Tag topics with the marks each carries; the tagged marks must add up to the assessment total.
2. Open the assessment. The grid lists your students and the tagged topics. Type marks; the sheet autosaves. One invalid mark saves nothing and tells you why.
3. Alternatively download the template, fill it in a spreadsheet, and import it. **Preview** checks every row without saving.
4. **Publish** when the sheet is complete. Publishing locks the sheet, makes the marks count, and recomputes the predictions for the students on it. Results normally appear within minutes; the job status shows when it is done.

A draft counts for nothing. Do not publish until you are sure, because a published sheet is locked.

## 5. Finding students who need help

- **Risk queue:** High risk first, then by the gap between predicted score and target.
- **Topic heatmap:** class average per topic, so you can see weak topics at a glance.
- **Student report** (click any student): subject tabs, predicted range, priority topics, assessment sources, prediction history and the rules version used.

## 6. Practice and reassessment (`/teacher/interventions`)

From a student's priority topics you can assign the recommended practice. A student can have at most 3 active practice topics by default. The cycle is: assign, start, complete, then a reassessment is created. Enter its result and the predictions recompute, showing the before and after.

## 7. What-if simulator

Choose a student, a subject and a scenario (for example "complete practice on these topics" or raise a topic by some marks). It estimates the effect on the predicted range. A what-if is never stored as the official prediction.

## 8. Reports (`/teacher/reports`)

Ten reports per class, each viewable on screen or downloadable as CSV that opens correctly in Excel:

Class performance summary, Subject performance, Risk distribution, Topic weakness, Priority topics per student, Trend report, Coverage report, Practice effectiveness, Practice log, Settings log.

## 9. Student requests

Parents can ask for help with a topic or a short topic test, and you are notified. Open **Student requests** in the sidebar (`/teacher/requests`):

- **Approve and assign practice** puts the topic into the student's practice loop through the usual rules (at most three active topics). It is refused if the topic is already being practised.
- **Decline** needs a reason, which the family sees under previous requests.

Decided requests are kept under a collapsed **Decided** list. Students can't send requests yet; only parents can.

## 10. Notifications

The bell shows marks published, new requests, and high-risk warnings. Click one to mark it read, or use **Mark all read**.

## 11. Keyboard use

Every page has a "skip to content" link as the first Tab stop. Menus and the notification panel close with Escape.
