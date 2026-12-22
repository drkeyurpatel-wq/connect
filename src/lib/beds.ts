/** Plain words and colours for each bed status, shared by the bed board, the bed screen and the wall screen. */
export const BED_STATUS: Record<string, { label: string; box: string; dot: string }> = {
  ready: { label: 'Ready', box: 'border-emerald-300 bg-emerald-50', dot: 'bg-emerald-500' },
  reserved: { label: 'Held', box: 'border-sky-300 bg-sky-50', dot: 'bg-sky-500' },
  occupied: { label: 'Patient in bed', box: 'border-slate-300 bg-white', dot: 'bg-slate-600' },
  cleaning: { label: 'Being cleaned', box: 'border-amber-300 bg-amber-50', dot: 'bg-amber-500' },
  blocked: { label: 'Blocked', box: 'border-red-300 bg-red-50', dot: 'bg-red-500' },
  maintenance: { label: 'Under repair', box: 'border-red-300 bg-red-50', dot: 'bg-red-500' },
};
export const BED_STATUS_ORDER = ['ready', 'reserved', 'occupied', 'cleaning', 'blocked', 'maintenance'];

export const PAYER_LABEL: Record<string, string> = {
  cash: 'Self-pay', insurance: 'Insurance', corporate: 'Corporate', pmjay: 'PMJAY', other_scheme: 'Other scheme',
};

export const ADMISSION_TYPE: Record<string, string> = { planned: 'Planned', emergency: 'Emergency', direct: 'Direct', day_care: 'Day care' };
