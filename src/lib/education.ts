/** Patient-library words shown to staff. */
export const EDU_STAGE: Record<string, string> = {
  before_visit: 'Before the OPD visit', before_surgery: 'Before an operation', after_surgery: 'After an operation', after_discharge: 'After going home', general: 'Any time',
};
export const EDU_KIND: Record<string, string> = { leaflet: 'Leaflet', video: 'Video', link: 'Web page' };
export const STAGE_ORDER = ['before_visit', 'before_surgery', 'after_surgery', 'after_discharge', 'general'];
