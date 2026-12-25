/** A task's title for a list that already says whose it is and in which bed: "Discharge: Final bill prepared · bed GW-02" becomes "Final bill prepared". */
export function shortTitle(title: string): string {
  return title.replace(/\s+·\s+bed\s+\S+/i, '').replace(/^(Discharge|Lab|Radiology):\s+/, '').replace(/\s+·\s+/g, ', ');
}
