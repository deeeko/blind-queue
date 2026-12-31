const groups = ['administration', 'deposits', 'guardians'] as const;
const factors = ['operator', 'device', 'recovery'] as const;
type Seat = { address: string; confirmed: boolean } & Record<typeof factors[number], number>;

export function rosterTemplate() {
  return groups.flatMap(() => Array.from({length:3}, () => ({
    address:null, confirmed:false, operator:null, device:null, recovery:null,
  })));
}

// Local declarations only. Never serialize the roster into a public deployment report.
export function reviewOperators(plan: Record<typeof groups[number], readonly string[]>, input: unknown) {
  const addresses = groups.flatMap(group => plan[group]);
  if (!Array.isArray(input) || input.length !== 9 || groups.some(g => plan[g].length !== 3))
    throw Error('Preflight stopped: expected nine council seats');
  const seats: Seat[] = [];
  for (let i = 0; i < 9; i++) {
    const row = input[i];
    if (!row || typeof row !== 'object' || Array.isArray(row) ||
        Object.keys(row).length !== 5 || typeof row.address !== 'string' ||
        row.address.toLowerCase() !== addresses[i].toLowerCase() || row.confirmed !== true ||
        factors.some(f => !Number.isSafeInteger(row[f]) || row[f] < 1 || row[f] > 9999))
      throw Error('Preflight stopped: check operator record for seat ' + (i + 1));
    seats.push(row);
  }
  let scenarios = 0;
  const sharedAcrossGroups: string[] = [];
  for (const factor of factors) {
    const ids = new Set(seats.map(s => s[factor]));
    if (ids.size < seats.length) sharedAcrossGroups.push(factor);
    for (const unavailable of ids) {
      scenarios++;
      for (const [index, group] of groups.entries()) {
        const remaining = seats.slice(index * 3, index * 3 + 3)
          .filter(s => s[factor] !== unavailable);
        if (remaining.length < 2)
          throw Error('Preflight stopped: ' + group + ' loses quorum after one ' + factor + ' outage');
      }
    }
  }
  return {basis:'Self-reported dependencies only', scenarios, sharedAcrossGroups,
    independentControlVerified:false, activationEnabled:false};
}
