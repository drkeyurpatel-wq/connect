import { formatDateTimeIST } from './format';

// Plain words for the timeline. These move to the translation table with the Gujarati and Hindi labels.
const LABELS: Record<string, string> = {
  'person.created': 'Record created',
  'person.updated': 'Details changed',
  'person.merged': 'A duplicate record was merged into this one',
  'person.unmerged': 'A merge was undone',
  'person.duplicate.flagged': 'Someone tried to add this person again',
  'household.linked': 'Linked to a family',
  'consent.granted': 'Consent given',
  'consent.withdrawn': 'Consent withdrawn',
  'touch.recorded': 'Enquiry received',
  'lead.created': 'New lead',
  'lead.enquiry.repeated': 'Enquired again',
  'lead.assigned': 'Lead given to a staff member',
  'lead.scored': 'Lead scored',
  'lead.contact.attempted': 'Called, no contact',
  'lead.contacted': 'Spoke to the patient',
  'lead.callback.set': 'Callback time set',
  'lead.closed': 'Lead closed',
  'call.ended': 'Call logged',
  'call.missed': 'Missed call',
  'outcome.recorded': 'Outcome questions answered',
  'call.scored': 'Call scored',
  'call.score.overridden': 'Call score changed',
  'call.recording.attached': 'Call recording added',
  'whatsapp.message.received': 'WhatsApp message from the patient',
  'whatsapp.message.sent': 'WhatsApp message sent',
  'whatsapp.message.failed': 'WhatsApp message not delivered',
  'opd.visit.arrived': 'Arrived at OPD',
  'opd.visit.vitals_done': 'Vitals done',
  'opd.visit.called_in': 'Called in to the doctor',
  'opd.visit.consult_ended': 'Consult over',
  'opd.visit.outcome.recorded': 'Visit outcome recorded',
  'opd.visit.completed': 'OPD visit done',
  'investigation.advised': 'Tests advised',
  'admission.advised': 'Admission advised',
  'counselling.done': 'Counselling done',
  'estimate.shared': 'Estimate shared',
  'estimate.revised': 'New estimate shared',
  'decision.captured': 'Patient\'s position noted',
  'admission.date.booked': 'Admission date booked',
  'admission.case.lost': 'Admission case closed, patient not coming',
  'discount.requested': 'Discount asked for',
  'discount.approved': 'Discount approved',
  'discount.rejected': 'Discount refused',
  'consultant.callback.done': 'Doctor called the patient',
  'checklist.started': 'Pre-admission checklist started',
  'checklist.item.done': 'Pre-admission item done',
  'checklist.item.waived': 'Pre-admission item marked not needed',
  'checklist.item.blocked': 'Pre-admission item stuck',
  'preadmission.cleared': 'Everything is ready for admission',
  'patient.arrived': 'Arrived for admission',
  'bed.reserved': 'Bed held',
  'bed.assigned': 'Given a bed',
  'admission.completed': 'Admitted',
  'ward.handover.accepted': 'Received in the ward',
  'bed.transferred': 'Moved to another bed',
  'bed.blocked': 'Bed taken out of use',
  'bed.unblocked': 'Bed back in use',
  'daily_plan.recorded': 'Plan for the day entered',
  'expected_discharge.changed': 'Expected discharge date changed',
  'flag.raised': 'Flag raised',
  'flag.cleared': 'Flag cleared',
  'ot.slot.booked': 'Theatre slot booked',
  'ot.slot.changed': 'Theatre slot moved',
  'ot.slot.cancelled': 'Theatre case cancelled',
  'ot.case.sent_for': 'Sent for, to theatre',
  'ot.case.in': 'In theatre',
  'ot.case.anaesthesia_started': 'Anaesthesia started',
  'ot.case.started': 'Procedure started',
  'ot.case.ended': 'Procedure over',
  'ot.case.out': 'Out of theatre',
  'ot.case.delayed': 'Theatre case started late',
  'service_request.raised': 'Request raised',
  'service_request.closed': 'Request done',
  'round.recorded': 'Bedside round done',
  'complaint.opened': 'Complaint opened',
  'complaint.closed': 'Complaint closed',
  'order.placed': 'Test ordered',
  'order.sample_taken': 'Sample taken or patient sent for the test',
  'order.done': 'Test done',
  'order.reported': 'Test reported',
  'order.critical': 'Critical test result',
  'discharge.planned': 'Discharge planned',
  'discharge.marked': 'Fit for discharge',
  'discharge.step.started': 'Discharge step started',
  'followup.due': 'Follow-up call due',
  'programme.certificate.issued': 'Event certificate issued',
  'corporate.contract.ending': 'Corporate contract ending: renewal task made',
  'outcome.link.issued': 'Outcome questions sent to the patient\u2019s phone',
  'camp.screened': 'Screened at a health camp',
  'daycare.booked': 'Day-care booked',
  'daycare.arrived': 'Arrived for day-care',
  'daycare.in_chair': 'Day-care started',
  'daycare.done': 'Day-care done',
  'daycare.no_show': 'Did not come for day-care',
  'daycare.cancelled': 'Day-care cancelled',
  'grievance.received': 'Grievance received',
  'grievance.acknowledged': 'Grievance acknowledged',
  'grievance.assigned': 'Grievance given to someone',
  'grievance.investigated': 'Grievance looked into',
  'grievance.resolved': 'Grievance resolved',
  'grievance.closed': 'Grievance reviewed and closed',
  'grievance.reopened': 'Grievance opened again',
  'loyalty.card.issued': 'Loyalty card issued',
  'loyalty.card.renewed': 'Loyalty card renewed',
  'loyalty.card.tier_changed': 'Loyalty card moved to another tier',
  'loyalty.card.cancelled': 'Loyalty card cancelled',
  'loyalty.card.expired': 'Loyalty card ended',
  'loyalty.member.added': 'Added to the family loyalty card',
  'loyalty.member.removed': 'Taken off the family loyalty card',
  'loyalty.bill.recorded': 'Bill on the loyalty card',
  'loyalty.points.adjusted': 'Loyalty points corrected',
  'loyalty.link.issued': 'Loyalty card link made',
  'document.added': 'Document added',
  'document.shared': 'Document shown to the patient',
  'document.unshared': 'Document hidden from the patient',
  'document.removed': 'Document taken off the record',
  'document.viewed': 'Patient opened a document',
  'document.link.issued': 'Patient’s documents link made',
  'document.link.revoked': 'Patient’s documents link stopped',
  'insurance.request.created': 'Insurance request started',
  'insurance.request.sent': 'Insurance request sent',
  'insurance.request.query': 'Insurer asked a question',
  'insurance.request.answered': 'Insurer’s question answered',
  'insurance.request.decided': 'Insurer decided',
  'insurance.request.withdrawn': 'Insurance request withdrawn',
  'referrer.link.issued': 'Referring doctor’s link made',
  'referrer.link.revoked': 'Referring doctor’s link stopped',
  'discharge.step.completed': 'Discharge step done',
  'patient.left': 'Left the hospital',
  'bed.released': 'Bed released',
  'followup.plan.created': 'Follow-up plan set',
  'followup.done': 'Follow-up done',
  'followup.missed': 'Follow-up missed, no answer',
  'followup.red_flag': 'Concern raised at follow-up',
  'feedback.received': 'Feedback score taken',
  'service_recovery.opened': 'Low score: unit head to call',
  'service_recovery.closed': 'Low score: called and closed',
  'review.requested': 'Asked for a Google review',
  'recall.due': 'Due to be called back for a review',
  'readmission.detected': 'Came back within 30 days',
  'programme.registration.created': 'Registered for an event',
  'review.received': 'Public review added',
  'review.replied': 'Reply to a review recorded',
  'referral.received': 'Patient sent by a referring doctor',
  'referrer.visit.logged': 'Visit to a referring doctor logged',
  'cross_consult.requested': 'Opinion asked from another speciality',
  'cross_consult.responded': 'Opinion from another speciality given',
  'landing_page.created': 'Page made',
  'landing_page.published': 'Page put live',
  'landing_page.unpublished': 'Page taken down',
  'programme.registration.status.changed': 'Event registration changed',
  'programme.checkin.recorded': 'Checked in at an event',
  'appointment.booked': 'Appointment booked',
  'appointment.rescheduled': 'Appointment moved',
  'appointment.cancelled': 'Appointment cancelled',
  'appointment.no_show': 'Did not come for the appointment',
  'practice.started': 'Practice journey started by hand',
  'journey.started': 'Journey started',
  'journey.stage.changed': 'Moved to the next stage',
  'journey.stage.overridden': 'Stage changed by hand',
  'journey.ended': 'Journey ended',
  'task.created': 'Task created',
  'task.assigned': 'Task handed over',
  'task.completed': 'Task done',
  'task.cancelled': 'Task cancelled',
  'target.warned': 'A task is due soon',
  'target.missed': 'A task is late',
  'escalation.raised': 'A late task was sent up',
  'escalation.closed': 'Escalation closed',
  'notification.queued': 'Message queued',
};

const ENTRY: Record<string, string> = {
  manual: 'added by staff', 'import:robolapcon': 'from RoboLapCon 2026 registration',
};

export function eventLabel(name: string): string {
  return LABELS[name] ?? name.replace(/[._]/g, ' ');
}

/** A code such as FINAL_BILL as plain words: "final bill". */
function plainCode(code: unknown): string {
  return String(code).toLowerCase().replace(/_/g, ' ');
}

/** A short second line for the timeline, built only from ids and codes in the payload. */
export function eventDetail(name: string, payload: Record<string, unknown>): string | null {
  if (name === 'person.created' && typeof payload.entry_point === 'string') {
    return ENTRY[payload.entry_point] ?? payload.entry_point;
  }
  if (name.startsWith('journey.stage') && payload.to_stage_code) return `to ${plainCode(payload.to_stage_code)}`;
  if (name.startsWith('discharge.step.') && payload.step_code) return plainCode(payload.step_code);
  if (name.startsWith('checklist.item.') && payload.group_code) return plainCode(payload.group_code);
  if (name.startsWith('consent.') && payload.purpose) return `${String(payload.purpose).replace(/_/g, ' ')} by ${String(payload.channel ?? 'any channel')}`;
  if (name === 'call.ended' && payload.disposition_code) return String(payload.disposition_code).replace(/_/g, ' ');
  if (name === 'lead.scored' && payload.score !== undefined) return `score ${String(payload.score)}`;
  if (name === 'outcome.recorded' && payload.score !== undefined) return `day ${String(payload.day_offset ?? '')}: ${String(payload.score)} of 100`;
  if (name === 'lead.closed' && payload.reason_code) return String(payload.reason_code).toLowerCase().replace(/_/g, ' ');
  if ((name === 'touch.recorded' || name === 'lead.created' || name === 'lead.enquiry.repeated') && payload.source_code) {
    return `from ${String(payload.source_code).toLowerCase().replace(/_/g, ' ')}`;
  }
  if (name === 'appointment.booked' && typeof payload.slot_start === 'string') return `for ${formatDateTimeIST(payload.slot_start)}`;
  if (name === 'appointment.rescheduled' && typeof payload.to_slot_start === 'string') return `to ${formatDateTimeIST(payload.to_slot_start)}`;
  if (name === 'appointment.cancelled' && payload.reason_code) return String(payload.reason_code).replace(/^APPT_/, '').toLowerCase().replace(/_/g, ' ');
  if (name === 'opd.visit.arrived' && payload.token_no !== undefined) return `token ${String(payload.token_no)}${payload.walk_in ? ', walk-in' : ''}`;
  if ((name === 'opd.visit.outcome.recorded' || name === 'opd.visit.completed') && payload.outcome_code) return String(payload.outcome_code).toLowerCase().replace(/_/g, ' ');
  if (name === 'task.completed') return payload.in_time === false ? 'after the target time' : 'in time';
  return null;
}
